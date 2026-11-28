import { CATALOG, calculateEstimate } from './catalog.ts'
import { inspectLayout, layoutCandidates, validateRoom } from './layout.ts'
import { updateBedAccess } from './geometry.ts'
import type { CatalogItem, Clearance, Estimate, FieldError, PlacedItem, RoomInput, SavedProject, Violation } from './types.ts'

export interface Plan {
  room: RoomInput
  layout: PlacedItem[]
  estimate: Estimate
  clearances: Clearance[]
  status: 'in_budget' | 'over_budget'
}
export type Generation =
  | { status: 'ready'; plan: Plan }
  | { status: 'invalid_input'; errors: FieldError[] }
  | { status: 'no_layout'; reason: string }

export type RoomUpdate = Generation | { status: 'layout_conflict'; violations: Violation[] }

function planWithEstimate(room: RoomInput, layout: PlacedItem[], catalog: readonly CatalogItem[], clearances: Clearance[]): Plan {
  const estimate = calculateEstimate(layout, catalog, room.budgetKopecks)
  return { room, layout, estimate, clearances, status: estimate.remainingKopecks < 0 ? 'over_budget' : 'in_budget' }
}

export function updateLayoutRoom(input: unknown, layout: PlacedItem[]): RoomUpdate {
  const parsed = validateRoom(input)
  if (!parsed.ok) return { status: 'invalid_input', errors: parsed.errors }
  const inspection = inspectLayout(parsed.room, layout, CATALOG)
  if (inspection.violations.length) return { status: 'layout_conflict', violations: inspection.violations }
  return { status: 'ready', plan: planWithEstimate(parsed.room, layout, CATALOG, inspection.clearances) }
}

export function generateLayout(input: unknown, catalog: readonly CatalogItem[] = CATALOG): Generation {
  const parsed = validateRoom(input)
  if (!parsed.ok) return { status: 'invalid_input', errors: parsed.errors }
  const room = parsed.room
  let cheapest: Plan | undefined
  for (const layout of layoutCandidates(room, catalog)) {
    const inspection = inspectLayout(room, layout, catalog)
    if (inspection.violations.length) continue
    const plan = planWithEstimate(room, layout, catalog, inspection.clearances)
    if (plan.status === 'in_budget') return { status: 'ready', plan }
    if (!cheapest || plan.estimate.totalKopecks < cheapest.estimate.totalKopecks) cheapest = plan
  }
  return cheapest
    ? { status: 'ready', plan: cheapest }
    : { status: 'no_layout', reason: 'Среди доступных расстановок нет подходящей. Проверьте размеры комнаты и расположение проёмов.' }
}

export type Replacement =
  | { status: 'preview'; plan: Plan; violations: Violation[]; canApply: boolean }
  | { status: 'invalid_selection'; reason: string }

export function previewReplacement(project: Pick<SavedProject, 'room' | 'layout'>, slotId: string, catalogItemId: string, catalog: readonly CatalogItem[] = CATALOG): Replacement {
  const slot = project.layout.find(item => item.slotId === slotId)
  const current = catalog.find(item => item.id === slot?.catalogItemId)
  const replacement = catalog.find(item => item.id === catalogItemId)
  if (!slot || !current || !replacement || replacement.category !== current.category) {
    return { status: 'invalid_selection', reason: 'Выберите предмет той же категории из каталога.' }
  }
  const layout: PlacedItem[] = project.layout.map(item => {
    if (item.slotId !== slotId) return { ...item, ...(item.dimensions && {dimensions:{...item.dimensions}}) }
    const { dimensions: _dimensions, ...placement } = item
    return { ...placement, catalogItemId }
  })
  if (replacement.category === 'bed') updateBedAccess(project.room, layout, layout.find(item => item.slotId === slotId)!, catalog)
  const { clearances, violations } = inspectLayout(project.room, layout, catalog)
  const room = { ...project.room, door: { ...project.room.door }, window: { ...project.room.window } }
  return { status: 'preview', plan: planWithEstimate(room, layout, catalog, clearances), violations, canApply: violations.length === 0 }
}

export function restorePlan(project: SavedProject): Plan | undefined {
  const parsed = validateRoom(project.room)
  if (!parsed.ok || !Array.isArray(project.layout) || project.layout.length < 3 || project.layout.length > 5) return
  const categories = new Set(project.layout.map(placed => CATALOG.find(item => item.id === placed.catalogItemId)?.category))
  if (categories.size !== project.layout.length || !categories.has('bed') || !categories.has('desk') || !categories.has('wardrobe')) return
  const inspection = inspectLayout(parsed.room, project.layout, CATALOG)
  if (inspection.violations.length) return
  return planWithEstimate(parsed.room, project.layout, CATALOG, inspection.clearances)
}
