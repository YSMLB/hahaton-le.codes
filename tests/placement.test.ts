import assert from 'node:assert/strict'
import test from 'node:test'
import { createRoomVision, exampleBedroom } from '../backend/index.ts'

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
