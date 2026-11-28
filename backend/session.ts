import { CATALOG, CATALOG_VERSION, effectiveItem, isFurnitureSize } from './catalog.ts'
import { doorZone, inspectLayout, updateBedAccess } from './geometry.ts'
import type { FurnitureDimensions, PlacedItem, Wall } from './types.ts'
import { generateLayout, previewReplacement, restorePlan, updateLayoutRoom } from './planner.ts'
import type { Plan, Replacement } from './planner.ts'
import { createProjectStore, SCHEMA_VERSION } from './storage.ts'
import type { StoragePort } from './storage.ts'

// All state exposed to the UI consists of plain JSON data. Views can be edited
// or retained by a screen without giving it a reference into the live session.
function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function createRoomVision(storage: StoragePort, now = () => new Date().toISOString()) {
  const store = createProjectStore(storage, project => restorePlan(project) !== undefined)
  let confirmed: Plan | null = null
  let preview: Extract<Replacement, {status: 'preview'}> | null = null

  return {
    beginPlacement() {
      const original = confirmed
      if (!original || preview) return null
      const room = original.room
      const draft = snapshot(original.layout)
      const sides: Wall[] = ['north', 'east', 'south', 'west']
      let closed = false
      const inspect = () => inspectLayout(room, draft, CATALOG)
      function find(slotId: string) {
        return draft.find(item => item.slotId === slotId)
      }
      function footprint(item: PlacedItem) {
        const { widthMm, depthMm } = effectiveItem(item)
        return item.rotationDeg % 180 ? { width: depthMm, depth: widthMm } : { width: widthMm, depth: depthMm }
      }
      function contain(item: PlacedItem) {
        const { width, depth } = footprint(item)
        if (width > room.widthMm || depth > room.depthMm || effectiveItem(item).heightMm > room.heightMm) return false
        item.xMm = Math.min(room.widthMm - width, Math.max(0, item.xMm))
        item.zMm = Math.min(room.depthMm - depth, Math.max(0, item.zMm))
        return true
      }
      function addOptional(id: 'chair'|'tv', dimensions?: FurnitureDimensions) {
        if (closed || (id !== 'chair' && id !== 'tv') || find(id) || draft.some(p => effectiveItem(p).category === id)) return false
        if (dimensions !== undefined && !isFurnitureSize(dimensions)) return false
        const item: PlacedItem = { slotId: id, catalogItemId: id, xMm: 0, zMm: 0, rotationDeg: 0 }
        if (dimensions) item.dimensions = { ...dimensions }
        // Candidate edges include walls, door clearance, furniture and the minimum bed aisle.
        // Testing both orientations handles spaces narrower than the default width of a TV.
        const xs = new Set([0, room.widthMm]), zs = new Set([0, room.depthMm])
        const clearances = inspect().clearances
        for (const slot of draft) {
          const { width, depth } = footprint(slot)
          xs.add(slot.xMm).add(slot.xMm + width)
          zs.add(slot.zMm).add(slot.zMm + depth)
          const aisle = clearances.find(c => c.slotId === slot.slotId)?.minimumMm ?? 0
          if (slot.accessSide === 'east') xs.add(slot.xMm + width + aisle)
          if (slot.accessSide === 'west') xs.add(slot.xMm - aisle)
          if (slot.accessSide === 'south') zs.add(slot.zMm + depth + aisle)
          if (slot.accessSide === 'north') zs.add(slot.zMm - aisle)
        }
        const { left, right, top, bottom } = doorZone(room)
        xs.add(left).add(right)
        zs.add(top).add(bottom)
        function anchors(edges: Set<number>, size: number, limit: number) {
          const candidates = [...edges].flatMap(p => [p, p - size])
          return [...new Set(candidates)].filter(p => p >= 0 && p + size <= limit).sort((a,b) => a - b)
        }
        for (const rotation of [0, 90] as const) {
          item.rotationDeg = rotation
          const { width, depth } = footprint(item)
          const xPositions = anchors(xs, width, room.widthMm)
          for (const z of anchors(zs, depth, room.depthMm)) for (const x of xPositions) {
            item.xMm = x
            item.zMm = z
            if (!inspectLayout(room, [...draft, item], CATALOG).violations.length) {
              draft.push(item)
              return true
            }
          }
        }
        return false
      }
      return {
        state: () => ({ layout: snapshot(draft), ...inspect() }),
        move(slotId: string, xMm: number, zMm: number) {
          const item = find(slotId)
          if (closed || !item || !Number.isSafeInteger(xMm) || !Number.isSafeInteger(zMm)) return false
          const next = { ...item, xMm, zMm }
          if (!contain(next)) return false
          Object.assign(item, next)
          return true
        },
        rotate(slotId: string) {
          const item = find(slotId)
          if (closed || !item) return false
          const next = { ...item, rotationDeg: ((item.rotationDeg + 90) % 360) as PlacedItem['rotationDeg'] }
          if (!contain(next)) return false
          if (next.accessSide) next.accessSide = sides[(sides.indexOf(next.accessSide) + 1) % 4]
          Object.assign(item, next)
          return true
        },
        resize(slotId: string, dimensions: FurnitureDimensions) {
          const item = find(slotId)
          if (closed || !item || !isFurnitureSize(dimensions)) return false
          const next = { ...item, dimensions: { ...dimensions } }
          if (!contain(next)) return false
          Object.assign(item, next)
          updateBedAccess(room, draft, item, CATALOG)
          return true
        },
        add: addOptional,
        remove(slotId: string) {
          const item = find(slotId)
          if (closed || !item) return false
          const category = effectiveItem(item).category
          if (category !== 'chair' && category !== 'tv') return false
          draft.splice(draft.indexOf(item), 1)
          return true
        },
        apply() {
          if (closed || confirmed !== original || preview) return false
          const result = updateLayoutRoom(original.room, snapshot(draft))
          if (result.status !== 'ready') return false
          confirmed = result.plan
          closed = true
          return true
        },
        cancel() { closed = true },
      }
    },
    getState() {
      return snapshot({ confirmed, preview })
    },
    generate(input: unknown) {
      const result = generateLayout(input)
      preview = null
      if (result.status === 'ready') confirmed = snapshot(result.plan)
      return result
    },
    updateRoom(input: unknown) {
      const result = confirmed ? updateLayoutRoom(input, confirmed.layout) : generateLayout(input)
      if (result.status === 'ready') {
        confirmed = snapshot(result.plan)
        preview = null
      }
      return result
    },
    previewReplacement(slotId: string, catalogItemId: string): Replacement {
      preview = null
      if (!confirmed) return { status: 'invalid_selection', reason: 'Сначала создайте планировку.' }
      const result = previewReplacement(confirmed, slotId, catalogItemId)
      if (result.status === 'preview') preview = snapshot(result)
      return result
    },
    applyReplacement() {
      if (!preview?.canApply) return false
      confirmed = preview.plan
      preview = null
      return true
    },
    cancelReplacement() {
      preview = null
    },
    saveProject() {
      if (!confirmed) return { status: 'no_project' } as const
      return store.saveProject({
        schemaVersion: SCHEMA_VERSION, catalogVersion: CATALOG_VERSION,
        room: confirmed.room, layout: confirmed.layout, updatedAt: now(),
      })
    },
    loadProject() {
      const result = store.loadProject()
      if (result.status === 'loaded') {
        const plan = restorePlan(result.project)
        if (!plan) return { status: 'unavailable', reason: 'invalid_project' } as const
        confirmed = snapshot(plan)
        preview = null
      }
      return result
    },
  }
}
