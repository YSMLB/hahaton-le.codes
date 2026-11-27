import type { CatalogItem, Clearance, PlacedItem, RoomInput, Wall } from '../src/types.ts'

type Triple = [number, number, number]
type Box = (name: string, centerMm: Triple, sizeMm: Triple, color: string, slot?: string) => Mesh
const walls: Wall[] = ['north', 'east', 'south', 'west']

function drawShell(box: Box, room: RoomInput) {
  const { widthMm: w, depthMm: d, heightMm: h, window, door } = room
  const panels: { wall: Wall; mesh: Mesh }[] = []
  box('Пол', [w / 2, -40, d / 2], [w, 80, d], '#D6BA96')
  for (const wall of walls) {
    const alongX = wall === 'north' || wall === 'south'
    const length = alongX ? w : d
    const fixed = wall === 'north' || wall === 'west' ? -30 : (alongX ? d : w) + 30
    function panel(start: number, end: number, bottom: number, top: number, fixedWidth = 60, color = '#DED8CA', cutaway = true) {
      if (end <= start || top <= bottom) return
      const mid = (start + end) / 2, y = (bottom + top) / 2
      const center: Triple = alongX ? [mid, y, fixed] : [fixed, y, mid]
      const size: Triple = alongX ? [end - start, top - bottom, fixedWidth] : [fixedWidth, top - bottom, end - start]
      const mesh = box(wall, center, size, color)
      if (cutaway) panels.push({ wall, mesh })
    }
    // Break the wall into full-height solids and separate lintel/sill pieces.
    const openings = [
      { ...door, bottom: 0, top: Math.min(h, 2050), color: '#976A47' },
      { ...window, bottom: window.sillHeightMm, top: window.sillHeightMm + window.heightMm, color: '#699B9A' },
    ].filter(opening => opening.wall === wall).sort((a, b) => a.offsetMm - b.offsetMm)
    let cursor = 0
    for (const opening of openings) {
      const end = opening.offsetMm + opening.widthMm
      panel(cursor, opening.offsetMm, 0, h)
      panel(opening.offsetMm, end, 0, opening.bottom)
      panel(opening.offsetMm, end, opening.top, h)
      panel(opening.offsetMm, end, opening.bottom, Math.min(opening.top, opening.bottom + 24), 86, opening.color)
      // A floor-level marker remains visible when this wall is cut away.
      panel(opening.offsetMm, end, 0, 10, 100, opening.color, false)
      cursor = end
    }
    panel(cursor, length, 0, h)
  }
  return panels
}

// Each part is a box in catalogue coordinates (fractions of W,H,D).
// Rotate its centre around the item centre, then use the rotated footprint's NW anchor.
function drawFurniture(box: Box, slot: PlacedItem, item: CatalogItem) {
  const quarter = slot.rotationDeg / 90
  const cos = [1, 0, -1, 0][quarter], sin = [0, 1, 0, -1][quarter]
  const swapped = quarter % 2 !== 0
  const w = item.widthMm, d = item.depthMm, h = item.heightMm
  const width = swapped ? d : w, depth = swapped ? w : d
  function part(label: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string) {
    const dx = (x - 0.5) * w, dz = (z - 0.5) * d
    box(label, [slot.xMm + width / 2 + cos * dx - sin * dz, y * h, slot.zMm + depth / 2 + sin * dx + cos * dz],
      [swapped ? sz * d : sx * w, sy * h, swapped ? sx * w : sz * d], color, slot.slotId)
  }
  if (item.category === 'bed') {
    part('Каркас', .5, .18, .5, 1, .36, 1, '#946C50')
    part('Матрас', .5, .42, .52, .97, .2, .95, '#EFE6D7')
    part('Изголовье', .5, .5, .02, 1, 1, .04, '#AD8B6F')
    part('Покрывало', .5, .535, .675, .97, .03, .63, '#7E9D8F')
    for (const x of [.26, .74]) part('Подушка', x, .56, .19, .40, .08, .2, '#FAF4EA')
  } else if (item.category === 'wardrobe') {
    part('Шкаф', .5, .5, .5, 1, 1, 1, '#977554')
    for (const x of [.25, .75]) part('Фасад', x, .5, .015, .48, .97, .03, '#C3A581')
  } else {
    part('Столешница', .5, .975, .5, 1, .05, 1, '#BA946B')
    for (const x of [.07, .93]) {
      for (const z of [.05, .95]) part('Ножка', x, .475, z, .08, .95, .05, '#555A53')
    }
  }
  return { width, depth }
}

function drawClearance(box: Box, bed: PlacedItem, width: number, depth: number, clearance: Clearance) {
  const side = bed.accessSide
  if (!side || clearance.actualMm <= 0) return
  const alongX = side === 'west' || side === 'east', gap = clearance.actualMm
  const x = side === 'west' ? bed.xMm - gap / 2 : side === 'east' ? bed.xMm + width + gap / 2 : bed.xMm + width / 2
  const z = side === 'north' ? bed.zMm - gap / 2 : side === 'south' ? bed.zMm + depth + gap / 2 : bed.zMm + depth / 2
  const color = gap < clearance.minimumMm ? '#CB815D' : '#8FB5A4'
  box('Проход', [x, 3, z], [alongX ? gap : width, 6, alongX ? depth : gap], color)
  box('Ширина прохода', [x, 8, z], [alongX ? gap : 12, 4, alongX ? 12 : gap], '#3C4A43')
}

/** The caller supplies either the confirmed or preview layout and the matching clearance. */
export function createRoomScene(onPick: (slotId: string) => void) {
  const scene = new Scene({ skybox: '#EEECE6' })
  const sun = Light.sun({ direction: [-.6, -1, -.4], intensity: 85000, shadowsQuality: 2 })
  scene.add(sun)
  const materials = new Map<string, Material>()
  const geometry: Mesh[] = []
  let panels: ReturnType<typeof drawShell> = []
  let current: RoomInput | undefined
  let yaw = .65, pitch = .82
  let orbitDragged = false

  const box: Box = (name, center, size, color, slot) => {
    let material = materials.get(color)
    if (!material) {
      material = Material.lit({ color, roughness: .88 })
      materials.set(color, material)
    }
    const mesh = Mesh.box({ name, material,
      size: [size[0] / 1000, size[1] / 1000, size[2] / 1000],
      position: [center[0] / 1000, center[1] / 1000, center[2] / 1000],
      castShadows: true, receiveShadows: true })
    if (slot !== undefined) {
      mesh.aspect(Shape, {})
      mesh.addEventListener('click', () => {
        if (!orbitDragged) onPick(slot)
      })
    }
    geometry.push(mesh)
    scene.add(mesh)
    return mesh
  }

  function positionCamera() {
    if (!current) return
    const w = current.widthMm / 1000, d = current.depthMm / 1000, h = current.heightMm / 1000
    const target: Triple = [w / 2, h * .32, d / 2]
    const [viewW, viewH] = scene.camera.displaySize
    const aspect = viewW > 0 && viewH > 0 ? viewW / viewH : 390 / 844
    const halfFov = Math.atan(Math.tan(scene.camera.fov * Math.PI / 360) * Math.min(aspect, 1))
    const radius = Math.hypot(w, d, h * 1.36) / (2 * Math.sin(halfFov))
    const dx = Math.sin(yaw), dz = Math.cos(yaw)
    scene.camera.position = [target[0] + radius * Math.cos(pitch) * dx,
      target[1] + radius * Math.sin(pitch), target[2] + radius * Math.cos(pitch) * dz]
    scene.camera.lookAt(target)
    for (const { wall, mesh } of panels) {
      mesh.visible = wall === 'west' ? dx >= 0 : wall === 'east' ? dx < 0 : wall === 'north' ? dz >= 0 : dz < 0
    }
  }
  scene.onOpen(positionCamera)
  scene.addEventListener('touchstart', ev => {
    const yaw0 = yaw, pitch0 = pitch, x0 = ev.clientX, y0 = ev.clientY
    orbitDragged = false
    ev.track({ onMove: pointer => {
      const dx = pointer.clientX - x0, dy = pointer.clientY - y0
      if (!orbitDragged && dx * dx + dy * dy < 36) return
      orbitDragged = true
      yaw = yaw0 - dx * .009
      pitch = Math.max(.30, Math.min(1.38, pitch0 + dy * .009))
      positionCamera()
    } })
  })

  function clearGeometry() {
    scene.remove(...geometry)
    for (const mesh of geometry) mesh.destroy()
    geometry.length = 0
    panels = []
  }
  function render(room: RoomInput, layout: readonly PlacedItem[], catalog: readonly CatalogItem[], clearance?: Clearance | null) {
    const entries = layout.map(slot => {
      const item = catalog.find(entry => entry.id === slot.catalogItemId)
      if (!item) throw new Error('Позиция отсутствует в каталоге: ' + slot.catalogItemId)
      return { slot, item }
    })
    clearGeometry()
    current = room
    panels = drawShell(box, room)
    for (const { slot, item } of entries) {
      const { width, depth } = drawFurniture(box, slot, item)
      if (clearance?.slotId === slot.slotId && item.category === 'bed') drawClearance(box, slot, width, depth, clearance)
    }
    positionCamera()
  }
  function destroy() {
    clearGeometry()
    scene.remove(sun)
    sun.destroy()
    scene.destroy()
  }
  return { scene, render, open: () => scene.open(), destroy }
}
