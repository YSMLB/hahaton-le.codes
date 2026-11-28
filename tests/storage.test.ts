import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, CATALOG_VERSION, CatalogError, calculateEstimate } from '../backend/catalog.ts';
import { exampleBedroom } from '../backend/example.ts';
import { PROJECT_KEY, SCHEMA_VERSION, createProjectStore } from '../backend/storage.ts';
import type { SavedProject } from '../backend/types.ts';

function sample(): SavedProject {
  return {
    schemaVersion: SCHEMA_VERSION, catalogVersion: CATALOG_VERSION, room: exampleBedroom(),
    updatedAt: '2026-11-28T12:00:00.000Z',
    layout: [
      { slotId: 'bed', catalogItemId: 'bed-140', xMm: 1100, zMm: 400, rotationDeg: 0, accessSide: 'east' },
      { slotId: 'wardrobe', catalogItemId: 'wardrobe-120', xMm: 2000, zMm: 3200, rotationDeg: 0 },
      { slotId: 'desk', catalogItemId: 'desk-55', xMm: 0, zMm: 600, rotationDeg: 0 },
    ],
  };
}

function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
  };
}

const knownItems = (project: SavedProject) =>
  project.layout.every(item => CATALOG.some(entry => entry.id === item.catalogItemId));

test('exact estimate totals and catalog input errors', () => {
  const { layout, room } = sample();
  const basic = calculateEstimate(layout, CATALOG, room.budgetKopecks);
  assert.equal(basic.totalKopecks, 6_970_000);
  assert.equal(basic.remainingKopecks, 230_000);
  assert.deepEqual(basic.lines.map(line => line.priceKopecks), [2_490_000, 3_290_000, 1_190_000]);
  layout[0].catalogItemId = 'bed-160';
  const wide = calculateEstimate(layout, CATALOG, room.budgetKopecks);
  assert.equal(wide.totalKopecks, 7_370_000);
  assert.equal(wide.remainingKopecks, -170_000);
  assert.throws(() => calculateEstimate(layout, CATALOG, 0.5), RangeError);
  assert.throws(() => calculateEstimate(layout, [...CATALOG, CATALOG[0]], 0), CatalogError);
  layout[0].catalogItemId = 'retired';
  assert.throws(() => calculateEstimate(layout, CATALOG, 0), CatalogError);
});

test('a fresh store restores the last valid snapshot', () => {
  const storage = memoryStorage();
  const first = createProjectStore(storage, knownItems);
  assert.deepEqual(first.loadProject(), { status: 'empty' });
  const project = sample();
  assert.deepEqual(first.saveProject(project), { status: 'saved' });
  const invalid = sample();
  invalid.layout[0].catalogItemId = 'retired';
  assert.deepEqual(first.saveProject(invalid), { status: 'unavailable', reason: 'invalid_project' });
  assert.deepEqual(createProjectStore(storage, knownItems).loadProject(), { status: 'loaded', project });
});

test('wall paint survives reopening and older projects keep their default finish', () => {
  const storage = memoryStorage();
  const store = createProjectStore(storage, knownItems);
  const project = sample();
  assert.deepEqual(store.saveProject(project), { status: 'saved' });
  assert.deepEqual(store.loadProject(), { status: 'loaded', project });
  project.room.wallColor = '#ADC3AC';
  assert.deepEqual(store.saveProject(project), { status: 'saved' });
  assert.deepEqual(createProjectStore(storage, knownItems).loadProject(), { status: 'loaded', project });
  const invalid = { ...project, room: { ...project.room, wallColor: 'invalid' } };
  assert.deepEqual(store.saveProject(invalid), { status: 'unavailable', reason: 'invalid_project' });
  assert.deepEqual(store.loadProject(), { status: 'loaded', project });
});

test('corrupt, obsolete or rejected snapshots remain available for diagnosis', () => {
  const storage = memoryStorage();
  const store = createProjectStore(storage, knownItems);
  const project = sample();
  const cases = [
    ['{', 'invalid_data'],
    ['', 'invalid_data'],
    [JSON.stringify({ ...project, schemaVersion: 2 }), 'schema_version'],
    [JSON.stringify({ ...project, catalogVersion: 'old' }), 'catalog_version'],
    [JSON.stringify({ ...project, updatedAt: 'broken' }), 'invalid_data'],
    [JSON.stringify({ ...project, room: { ...project.room, budgetKopecks: -1 } }), 'invalid_project'],
    [JSON.stringify({ ...project, layout: [null] }), 'invalid_data'],
    [JSON.stringify({ ...project, layout: [{ ...project.layout[0], catalogItemId: 'retired' }] }), 'invalid_project'],
  ];
  for (const [raw, reason] of cases) {
    storage.setItem(PROJECT_KEY, raw);
    assert.deepEqual(store.loadProject(), { status: 'unavailable', reason });
    assert.equal(storage.getItem(PROJECT_KEY), raw);
  }
});

test('read and write failures are explicit and leave the project in memory', () => {
  const fail = () => { throw new Error('storage unavailable'); };
  const store = createProjectStore({ getItem: fail, setItem: fail }, knownItems);
  const project = sample();
  assert.deepEqual(store.loadProject(), { status: 'unavailable', reason: 'storage' });
  assert.deepEqual(store.saveProject(project), { status: 'unavailable', reason: 'storage' });
  assert.deepEqual(project, sample());
});
