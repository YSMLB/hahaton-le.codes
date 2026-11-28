import assert from 'node:assert/strict'
import test from 'node:test'
import { createRoomVision, effectiveItem, exampleBedroom, PROJECT_KEY } from '../backend/index.ts'

test('editing room parameters preserves valid manual positions and rejects incompatible dimensions', () => {
  const values = new Map<string, string>();
  const app = createRoomVision({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  });
  app.generate(exampleBedroom());
  const edit = app.beginPlacement()!;
  assert.equal(edit.move('desk', 0, 700), true);
  assert.equal(edit.apply(), true);
  const before = app.getState().confirmed!;
  const budgetChange = app.updateRoom({ ...before.room, budgetKopecks: 8_000_000 });
  assert.equal(budgetChange.status, 'ready');
  assert.deepEqual(app.getState().confirmed?.layout, before.layout);
  assert.equal(app.getState().confirmed?.estimate.remainingKopecks, 1_030_000);
  const confirmed = app.getState().confirmed;
  const shrinking = app.updateRoom({ ...before.room, widthMm: 2600 });
  assert.equal(shrinking.status, 'layout_conflict');
  assert.deepEqual(app.getState().confirmed, confirmed);
});

function fixture() {
  let saved: string | null = null
  const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value } }
  const app = createRoomVision(storage)
  app.generate(exampleBedroom())
  return { app, storage }
}

test('manual drag updates the draft, checks bed clearance and persists only after apply', () => {
  const { app, storage } = fixture()
  const draft = app.beginPlacement()!
  draft.move('bed', 1300, 400)
  assert.equal(draft.state().clearances[0].actualMm, 500)
  assert.equal(draft.apply(), false)
  assert.equal(app.getState().confirmed!.layout[0].xMm, 1100)
  draft.move('bed', 900, 400)
  draft.move('desk', 0, 700)
  assert.equal(draft.apply(), true)
  assert.equal(app.getState().confirmed!.clearances[0].actualMm, 900)
  assert.equal(app.saveProject().status, 'saved')
  const reopened = createRoomVision(storage)
  assert.equal(reopened.loadProject().status, 'loaded')
  assert.deepEqual(reopened.getState(), app.getState())
})

test('rotation turns bed access side and rejects collisions; cancelling discards all moves', () => {
  const { app } = fixture()
  const original = app.getState()
  const draft = app.beginPlacement()!
  draft.rotate('bed')
  assert.equal(draft.state().layout[0].accessSide,'south')
  assert.equal(draft.state().layout[0].rotationDeg,90)
  draft.move('wardrobe',1100,400)
  assert.ok(draft.state().violations.some(v=>v.code==='furniture_overlap'))
  draft.cancel()
  assert.equal(draft.apply(),false)
  assert.deepEqual(original,app.getState())
})

test('stale manual edits cannot overwrite a regenerated project', () => {
  const { app } = fixture()
  const draft = app.beginPlacement()!
  app.generate({ ...exampleBedroom(), budgetKopecks: 1 })
  assert.equal(draft.apply(),false)
  assert.equal(app.getState().confirmed!.room.budgetKopecks,1)
})

test('rotating and resizing at a room edge keeps the entire footprint inside', () => {
  const { app } = fixture()
  const draft = app.beginPlacement()!
  draft.move('bed', 50000, 50000)
  assert(draft.rotate('bed'))
  let bed = draft.state().layout.find(p => p.slotId === 'bed')!
  assert.equal(bed.xMm + effectiveItem(bed).depthMm, 3200)
  assert(draft.resize('bed', { widthMm: 2100, depthMm: 2300, heightMm: 570 }))
  bed = draft.state().layout.find(p => p.slotId === 'bed')!
  assert.equal(bed.xMm + effectiveItem(bed).depthMm, 3200)
  assert.equal(bed.zMm + effectiveItem(bed).widthMm, 3800)
  assert(!draft.state().violations.some(v => v.code === 'outside_room'))
  assert(!draft.resize('bed', { widthMm: 2100, depthMm: 3300, heightMm: 570 }))
  assert.deepEqual(bed, draft.state().layout.find(p => p.slotId === 'bed'))
  assert(draft.resize('bed', {widthMm: 3500, depthMm: 2100, heightMm: 600}))
  const before = draft.state()
  assert(!draft.rotate('bed'))
  assert.deepEqual(draft.state(), before)
})

test('custom sizes and optional furniture round-trip with the correct estimate', () => {
  const { app, storage } = fixture()
  const draft = app.beginPlacement()!
  assert(draft.resize('bed', { widthMm: 1350, depthMm: 1950, heightMm: 520 }))
  assert(draft.resize('desk', { widthMm: 500, depthMm: 950, heightMm: 700 }))
  assert(draft.resize('wardrobe', { widthMm: 1150, depthMm: 580, heightMm: 1980 }))
  assert(draft.add('chair', { widthMm: 410, depthMm: 430, heightMm: 780 }))
  assert(draft.add('tv', { widthMm: 890, depthMm: 160, heightMm: 550 }))
  assert(!draft.add('chair'))
  assert(!draft.remove('bed'))
  assert(draft.apply())
  const plan = app.getState().confirmed!
  assert.equal(plan.layout.length, 5)
  assert.equal(plan.estimate.totalKopecks, 10_468_000)
  assert.equal(plan.status, 'over_budget')
  assert.equal(plan.estimate.lines[0].name, 'Кровать 135 × 195')
  assert.equal(app.saveProject().status, 'saved')
  const opened = createRoomVision(storage)
  assert.equal(opened.loadProject().status, 'loaded')
  assert.deepEqual(opened.getState().confirmed, plan)
  const replacement = opened.previewReplacement('bed', 'bed-160')
  assert(replacement.status === 'preview')
  assert.equal(effectiveItem(replacement.plan.layout[0]).widthMm, 1600)
  opened.cancelReplacement()
  assert.equal(effectiveItem(opened.getState().confirmed!.layout[0]).widthMm, 1350)
  const edit = opened.beginPlacement()!
  assert(edit.remove('tv'))
  assert(edit.remove('chair'))
  assert(edit.apply())
  assert.equal(opened.getState().confirmed!.estimate.totalKopecks, 6_970_000)
})

test('bad dimensions and collisions cannot enter a saved plan', () => {
  const { app,storage } = fixture()
  const draft = app.beginPlacement()!
  assert(!draft.resize('desk', {widthMm: 99.5,depthMm: 900,heightMm: 700}))
  assert(!draft.add('tv',{widthMm: 500,depthMm: 100,heightMm: 3000}))
  assert(draft.add('chair'))
  draft.move('chair', 1100, 400)
  assert(!draft.apply())
  assert(draft.state().violations.some(v=>v.code==='furniture_overlap'))
  assert.equal(app.saveProject().status, 'saved')
  const data=JSON.parse(storage.getItem()!)
  data.layout[0].dimensions={widthMm: 1400,depthMm: 1800}
  storage.setItem(PROJECT_KEY,JSON.stringify(data))
  assert.equal(createRoomVision(storage).loadProject().status,'unavailable')
})
