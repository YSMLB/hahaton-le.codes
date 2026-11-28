import { effectiveItem } from '../../backend/index.ts'
import type { CatalogItem, Clearance, PlacedItem, RoomInput, Wall } from '../../backend/types.ts'
import { cushion, oakFloor } from './surfaces.ts'

type Triple = [number, number, number]
type Box = (name: string, centerMm: Triple, sizeMm: Triple, color: string, slot?: string) => Mesh
const walls: Wall[] = ['north', 'east', 'south', 'west']

function drawShell(box: Box, room: RoomInput) {
  const { widthMm: w, depthMm: d, heightMm: h, window, door } = room
  const panels: { wall: Wall; mesh: Mesh; paint:string; solid: Material }[] = []
  box('Основание', [w / 2, -95, d / 2], [w + 90, 110, d + 90], '#A08A72')
  box('Пол', [w / 2, -20, d / 2], [w, 40, d], '#D6BA96')
  for (const wall of walls) {
    const alongX = wall === 'north' || wall === 'south'
    const length = alongX ? w : d
    const fixed = wall === 'north' || wall === 'west' ? -30 : (alongX ? d : w) + 30
    function panel(start: number, end: number, bottom: number, top: number, fixedWidth = 60, color = room.wallColor ?? '#EDDFC4', cutaway = true) {
      if (end <= start || top <= bottom) return
      const mid = (start + end) / 2, y = (bottom + top) / 2
      const center: Triple = alongX ? [mid, y, fixed] : [fixed, y, mid]
      const size: Triple = alongX ? [end - start, top - bottom, fixedWidth] : [fixedWidth, top - bottom, end - start]
      const mesh = box(wall, center, size, color)
      if (cutaway) panels.push({ wall, mesh, paint:color, solid:mesh.material })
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
      panel(cursor, opening.offsetMm, 0, 65, 82, '#F6EFE1')
      panel(opening.offsetMm, end, 0, opening.bottom)
      panel(opening.offsetMm, end, opening.top, h)
      panel(opening.offsetMm, end, opening.bottom, Math.min(opening.top, opening.bottom + 24), 86, opening.color)
      const isWindow = opening.wall === window.wall && opening.offsetMm === window.offsetMm
      const trim = Math.min(40, opening.widthMm / 7)
      const paint = isWindow ? '#F7F5EB' : '#B99974'
      panel(opening.offsetMm, opening.offsetMm + trim, opening.bottom, opening.top, 92, paint)
      panel(end - trim, end, opening.bottom, opening.top, 92, paint)
      panel(opening.offsetMm, end, Math.max(opening.bottom, opening.top - trim), opening.top, 92, paint)
      if (isWindow) {
        panel(opening.offsetMm, end, opening.bottom, opening.top, 12, '#B5D2D6')
        const middle = (opening.offsetMm + end) / 2
        panel(middle - trim / 2, middle + trim / 2, opening.bottom, opening.top, 72, paint)
        panel(opening.offsetMm, end, opening.bottom, Math.min(opening.top, opening.bottom + trim), 160, paint)
      }
      // A floor-level marker remains visible when this wall is cut away.
      panel(opening.offsetMm, end, 0, 10, 100, opening.color, false)
      cursor = end
    }
    panel(cursor, length, 0, h)
    panel(cursor, length, 0, 65, 82, '#F6EFE1')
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
    part('Цоколь кровати', .5, .10, .51, .85, .20, .85, '#725646')
    part('Каркас', .5, .26, .50, .98, .19, .98, '#B28B65')
    part('Матрас', .5, .43, .51, .965, .22, .96, '#F8F3E6')
    part('Изголовье', .5, .53, .035, 1, .94, .07, '#997B67')
    for (const x of [.26, .74]) part('Мягкая спинка', x, .72, .072, .465, .51, .055, '#C1A58D')
    part('Одеяло', .5, .50, .685, 1, .21, .615, '#799B89')
    part('Отворот', .5, .581, .412, .975, .095, .09, '#A9BCAD')
    part('Льняная дорожка', .5, .60, .815, .977, .047, .18, '#BA8D71')
    for (const x of [.26, .74]) part('Подушка', x, .62, .18, .43, .20, .215, '#FCF4E2')
  } else if (item.category === 'chair') {
    for (const x of [.09,.91]) for (const z of [.09,.91]) part('Ножка стула',x,.24,z,.075,.48,.075,'#8D6F50')
    part('Сиденье',.5,.50,.50,.98,.10,.96,'#91AC98')
    part('Спинка стула',.5,.75,.055,.96,.50,.09,'#758F7A')
  } else if (item.category === 'tv') {
    part('Подставка ТВ',.5,.02,.50,.54,.04,.75,'#333D42')
    part('Стойка ТВ',.5,.11,.50,.06,.15,.18,'#434B4E')
    part('Телевизор',.5,.585,.5,1,.83,.16,'#253038')
    part('Экран',.5,.585,.587,.95,.77,.012,'#476270')
  } else if (item.category === 'wardrobe') {
    part('Шкаф', .5, .5, .5, 1, 1, 1, '#977554')
    for (const x of [.25, .75]) part('Фасад', x, .5, .015, .48, .97, .03, '#C3A581')
    for (const x of [.46, .54]) part('Ручка', x, .48, .01, .012, .14, .02, '#4C463C')
    // The back of the wardrobe is visible in the cutaway view.
    for (const x of [.25, .75]) part('Задняя панель', x, .5, .99, .48, .96, .02, '#AB8968')
  } else {
    part('Столешница', .5, .975, .5, 1, .05, 1, '#BA946B')
    for (const x of [.07, .93]) {
      for (const z of [.05, .95]) part('Ножка', x, .475, z, .08, .95, .05, '#555A53')
    }
    part('Выдвижной ящик', .5, .85, .70, .79, .15, .34, '#9C7451')
    part('Ручка ящика', .5, .86, .875, .29, .025, .02, '#51483F')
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
  const scene = new Scene({
    skybox: '#EFEAE0', environmentIntensity: 25000,
    postProcessing: { ambientOcclusion: { radius: .20, intensity: .9, quality: 'low' } },
  })
  const sun = Light.sun({ direction: [.44, -1, -.35], intensity: 58000, shadowsQuality: 2 })
  scene.add(sun)
  const materials = new Map<string, Material>()
  const parquet = oakFloor()
  const textile = cushion(.32), pillow = cushion(.57)
  const softParts = new Set(['Подушка', 'Матрас', 'Мягкая спинка', 'Одеяло', 'Отворот', 'Льняная дорожка'])
  const geometry: Mesh[] = []
  let shellCount = 0, shellKey = '', placementKey = ''
  let panels: ReturnType<typeof drawShell> = []
  let current: RoomInput | undefined
  let yaw = -.70, pitch = .80
  let orbitDragged = false, planView=false
  let magnification = .95
  const insets={top:120,bottom:280}

  const box: Box = (name, center, size, color, slot) => {
    let material = materials.get(color)
    if (!material) {
      material = Material.lit({ color, roughness: .88 })
      materials.set(color, material)
    }
    const dimensions: Triple = [size[0] / 1000, size[1] / 1000, size[2] / 1000]
    const options = { name, material,
      position: [center[0] / 1000, center[1] / 1000, center[2] / 1000] as Triple,
      castShadows: true, receiveShadows: true }
    let mesh: Mesh
    if (name === 'Пол') {
      const floor = Geometry.box(dimensions).scaleUV(dimensions[0] / 2.4, dimensions[2] / 1.6)
      mesh = Mesh.from(floor, { ...options, material: parquet })
    } else if (softParts.has(name)) {
      mesh = Mesh.from(name === 'Подушка' ? pillow : textile, { ...options, scale: dimensions })
    } else {
      mesh = Mesh.box({ ...options, size: dimensions })
    }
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
    const target: Triple = [w / 2, h * .5, d / 2]
    const [viewW, viewH] = scene.camera.displaySize
    const aspect = viewW > 0 && viewH > 0 ? viewW / viewH : 390 / 844
    const height=viewH||device.height||844
    const available=Math.max(60,height-insets.top-insets.bottom)
    const halfFov = Math.atan(Math.tan(scene.camera.fov * Math.PI / 360) * Math.min(aspect, available/height))
    const radius = Math.hypot(w, d, h * 1.10) / (2 * Math.sin(halfFov) * magnification)
    const cameraPitch=planView?Math.PI/2-.001:pitch, cameraYaw=planView?0:yaw
    const dx = Math.sin(cameraYaw), dz = Math.cos(cameraYaw)
    // Reserve the lower part of a portrait view for the editing tray. Translate
    // along camera-up so the perspective, orbit angles and picking ray stay coherent.
    if (aspect < 1) {
      const portraitOffset=(insets.bottom-insets.top)/(2*height)
      const shift = 2 * radius * Math.tan(scene.camera.fov * Math.PI / 360) * portraitOffset
      target[0] += shift * Math.sin(cameraPitch) * dx
      target[1] -= shift * Math.cos(cameraPitch)
      target[2] += shift * Math.sin(cameraPitch) * dz
    }
    scene.camera.position = [target[0] + radius * Math.cos(cameraPitch) * dx,
      target[1] + radius * Math.sin(cameraPitch), target[2] + radius * Math.cos(cameraPitch) * dz]
    scene.camera.lookAt(target)
    for (const { wall, mesh, paint, solid } of panels) {
      const far = wall === 'west' ? dx >= 0 : wall === 'east' ? dx < 0 : wall === 'north' ? dz >= 0 : dz < 0
      const key=paint+'30'
      let glass=materials.get(key)
      if(!glass){glass=Material.unlit({color:key,transparent:true});materials.set(key,glass)}
      const material=far?solid:glass
      if(mesh.material!==material)mesh.material=material
    }
  }
  scene.onOpen(positionCamera)
  scene.addEventListener('touchstart', ev => {
    if(planView){orbitDragged=false;return}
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

  function clearGeometry(from: number) {
    const removed = geometry.splice(from)
    scene.remove(...removed)
    for (const mesh of removed) mesh.destroy()
  }
  function render(room: RoomInput, layout: readonly PlacedItem[], catalog: readonly CatalogItem[], clearance?: Clearance | null) {
    const entries = layout.map(slot => {
      const item = effectiveItem(slot,catalog)
      if (!item) throw new Error('Позиция отсутствует в каталоге: ' + slot.catalogItemId)
      return { slot, item }
    })
    const nextShell = JSON.stringify([room.widthMm, room.heightMm, room.depthMm, room.door, room.window, room.wallColor])
    const nextPlacement = JSON.stringify([entries, clearance])
    if (shellKey === nextShell && placementKey === nextPlacement) return
    current = room
    if (shellKey !== nextShell) {
      clearGeometry(0)
      panels = drawShell(box, room)
      shellKey = nextShell
      shellCount = geometry.length
    } else {
      clearGeometry(shellCount)
    }
    placementKey = nextPlacement
    for (const { slot, item } of entries) {
      const { width, depth } = drawFurniture(box, slot, item)
      if (clearance?.slotId === slot.slotId && item.category === 'bed') drawClearance(box, slot, width, depth, clearance)
    }
    positionCamera()
  }
  function destroy() {
    clearGeometry(0)
    scene.remove(sun)
    sun.destroy()
    scene.destroy()
  }
  function setInset(edge:'top'|'bottom',value:number) {
    if(value>0&&insets[edge]!==value){insets[edge]=value;positionCamera()}
  }
  function setPlanView(value:boolean) {
    if(planView!==value){planView=value;positionCamera()}
  }
  function setDark(dark: boolean) {
    scene.skybox = dark ? '#020403' : '#030907'
    scene.environmentIntensity = dark ? 18000 : 25000
  }
  function zoom(factor: number) {
    magnification = Math.max(.65, Math.min(1.75, magnification * factor))
    positionCamera()
  }
  return { scene, render, setDark, setInset, setPlanView, zoom, open: () => scene.open(), destroy }
}
