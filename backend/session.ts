import { CATALOG, CATALOG_VERSION } from './catalog.ts'
import { inspectLayout } from './geometry.ts'
import type { PlacedItem, Wall } from './types.ts'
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
      const draft = snapshot(original.layout)
      const sides: Wall[] = ['north', 'east', 'south', 'west']
      let closed = false
      const inspect = () => inspectLayout(original.room, draft, CATALOG)
      function find(slotId: string) {
        return draft.find(item => item.slotId === slotId)
      }
      return {
        state: () => ({ layout: snapshot(draft), ...inspect() }),
        move(slotId: string, xMm: number, zMm: number) {
          const item = find(slotId)
          if (closed || !item || !Number.isSafeInteger(xMm) || !Number.isSafeInteger(zMm)) return false
          item.xMm = xMm
          item.zMm = zMm
          return true
        },
        rotate(slotId: string) {
          const item = find(slotId)
          if (closed || !item) return false
          item.rotationDeg = ((item.rotationDeg + 90) % 360) as PlacedItem['rotationDeg']
          if (item.accessSide) item.accessSide = sides[(sides.indexOf(item.accessSide) + 1) % 4]
          return true
        },
        apply() {
          const { violations, clearances } = inspect()
          if (closed || confirmed !== original || preview || violations.length) return false
          confirmed = { ...original, layout: snapshot(draft), clearances }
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
