import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CATALOG, createRoomVision, exampleBedroom, generateLayout, PROJECT_KEY,
} from '../backend/index.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

test('control bedroom: preview, blocked apply, cancel and reopening through the public session', () => {
  const storage = memoryStorage()
  const app = createRoomVision(storage)
  assert.equal(app.loadProject().status, 'empty')
  assert.equal(app.saveProject().status, 'no_project')
  const base = app.generate(exampleBedroom())
  assert.equal(base.status, 'ready')
  assert.equal(base.plan.status, 'in_budget')
  assert.equal(base.plan.estimate.totalKopecks, 6_970_000)
  assert.equal(base.plan.estimate.remainingKopecks, 230_000)
  assert.deepEqual(base.plan.clearances, [{ slotId: 'bed', actualMm: 700, minimumMm: 600 }])
  assert.deepEqual(base.plan.layout.map(p => [p.catalogItemId, p.xMm, p.zMm, p.rotationDeg]), [
    ['bed-140', 1100, 400, 0], ['wardrobe-120', 2000, 3200, 0], ['desk-55', 0, 600, 0],
  ])
  const trial = app.previewReplacement('bed', 'bed-160')
  assert.equal(trial.status, 'preview')
  assert.equal(trial.canApply, false)
  assert.ok(trial.violations.some(issue => issue.code === 'bed_clearance'))
  assert.deepEqual(trial.plan.layout[0], { ...base.plan.layout[0], catalogItemId: 'bed-160' })
  assert.deepEqual(trial.plan.clearances, [{ slotId: 'bed', actualMm: 500, minimumMm: 600 }])
  assert.equal(trial.plan.estimate.totalKopecks, 7_370_000)
  assert.equal(trial.plan.estimate.remainingKopecks, -170_000)
  assert.equal(trial.plan.status, 'over_budget')
  assert.equal(app.applyReplacement(), false)
  assert.equal(app.saveProject().status, 'saved')
  app.cancelReplacement()
  assert.deepEqual(app.getState(), { confirmed: base.plan, preview: null })
  const fresh = createRoomVision(storage)
  assert.equal(fresh.loadProject().status, 'loaded')
  assert.deepEqual(fresh.getState(), app.getState())
})

test('a wide bed exactly at the clearance minimum can be committed and saved over budget', () => {
  const storage = memoryStorage()
  const app = createRoomVision(storage)
  const original = app.generate({ ...exampleBedroom(), widthMm: 3300 })
  assert.equal(original.status, 'ready')
  const trial = app.previewReplacement('bed', 'bed-160')
  assert.equal(trial.status, 'preview')
  assert.deepEqual(trial.plan.clearances, [{ slotId: 'bed', actualMm: 600, minimumMm: 600 }])
  assert.equal(trial.canApply, true)
  assert.equal(trial.plan.status, 'over_budget')
  assert.equal(app.applyReplacement(), true)
  assert.equal(app.saveProject().status, 'saved')
  const fresh = createRoomVision(storage)
  assert.equal(fresh.loadProject().status, 'loaded')
  assert.deepEqual(fresh.getState(), { confirmed: trial.plan, preview: null })
})

test('preview data returned to a screen is isolated from its confirmed room and working preview', () => {
  const app = createRoomVision(memoryStorage())
  const base = app.generate(exampleBedroom())
  assert.equal(base.status, 'ready')
  const trial = app.previewReplacement('bed', 'bed-160')
  assert.equal(trial.status, 'preview')
  trial.plan.room.widthMm = 8000
  trial.plan.room.window.offsetMm = 0
  trial.plan.layout[0].xMm = 3000
  assert.deepEqual(app.getState().preview?.plan.room, exampleBedroom())
  app.cancelReplacement()
  assert.deepEqual(app.getState().confirmed, base.plan)
})

test('invalid selection clears a pending valid preview', () => {
  const app = createRoomVision(memoryStorage())
  app.generate({ ...exampleBedroom(), widthMm: 3300 })
  assert.equal(app.previewReplacement('bed', 'bed-160').status, 'preview')
  assert.equal(app.previewReplacement('bed', 'wardrobe-120').status, 'invalid_selection')
  assert.equal(app.applyReplacement(), false)
  assert.equal(app.getState().confirmed?.layout[0].catalogItemId, 'bed-140')
})

test('impossible plans, invalid room fields and an insufficient budget have separate outcomes', () => {
  const sample = exampleBedroom()
  const invalid = generateLayout({ ...sample, widthMm: 1999, budgetKopecks: -1 })
  assert.equal(invalid.status, 'invalid_input')
  assert.ok(invalid.errors.some(issue => issue.field === 'widthMm'))
  assert.ok(invalid.errors.some(issue => issue.field === 'budgetKopecks'))
  const impossible = generateLayout({ ...sample, widthMm: 2000, depthMm: 2000, window: { ...sample.window, offsetMm: 0 } })
  assert.equal(impossible.status, 'no_layout')
  assert.ok(impossible.reason.length > 0)
  const noBudget = { ...sample, budgetKopecks: 0 }
  const candidate = generateLayout(noBudget)
  assert.equal(candidate.status, 'ready')
  assert.equal(candidate.plan.status, 'over_budget')
  assert.equal(candidate.plan.estimate.remainingKopecks, -6_970_000)
  assert.deepEqual(generateLayout(noBudget, [...CATALOG].reverse()), candidate)
})

test('unreadable geometry or a storage failure preserves the working session', () => {
  const storage = memoryStorage()
  const app = createRoomVision(storage)
  const base = app.generate(exampleBedroom())
  assert.equal(base.status, 'ready')
  assert.equal(app.saveProject().status, 'saved')
  const saved = app.loadProject()
  assert.equal(saved.status, 'loaded')
  saved.project.layout[0].catalogItemId = 'bed-160'
  storage.setItem(PROJECT_KEY, JSON.stringify(saved.project))
  assert.deepEqual(app.loadProject(), { status: 'unavailable', reason: 'invalid_project' })
  assert.deepEqual(app.getState().confirmed, base.plan)
  const broken = createRoomVision({ ...storage, setItem() { throw new Error('storage is full') } })
  broken.generate(exampleBedroom())
  assert.deepEqual(broken.saveProject(), { status: 'unavailable', reason: 'storage' })
  assert.deepEqual(broken.getState().confirmed, base.plan)
})
