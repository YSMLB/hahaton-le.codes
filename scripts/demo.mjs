import assert from 'node:assert/strict'
import { createRoomVision, exampleBedroom } from '../dist/backend/index.js'

const data = new Map()
const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
const app = createRoomVision(storage)
const result = app.generate(exampleBedroom())
assert.equal(result.status, 'ready')
const bed = result.plan.layout.find(item => item.catalogItemId === 'bed-140')
const replacement = app.previewReplacement(bed.slotId, 'bed-160')
assert.equal(replacement.status, 'preview')
assert.equal(app.applyReplacement(), false)
app.cancelReplacement()
assert.equal(app.saveProject().status, 'saved')
const reopened = createRoomVision(storage)
assert.equal(reopened.loadProject().status, 'loaded')

const values = plan => ({
  'Смета, ₽': plan.estimate.totalKopecks / 100,
  'Остаток, ₽': plan.estimate.remainingKopecks / 100,
  'Проход, см': plan.clearances[0].actualMm / 10,
})
console.table({
  'Исходная спальня': values(result.plan),
  'Примерка 160 см': values(replacement.plan),
  'После отмены и открытия': values(reopened.getState().confirmed),
})
