import assert from "node:assert/strict";
import test from "node:test";
import { CATALOG } from "../backend/catalog.ts";
import { exampleBedroom } from "../backend/example.ts";
import { inspectLayout, layoutCandidates, validateRoom } from "../backend/layout.ts";
import type { PlacedItem, Wall } from "../backend/types.ts";

const room = exampleBedroom();
const bed: PlacedItem = { slotId: "bed", catalogItemId: "bed-140", xMm: 1100, zMm: 400, rotationDeg: 0, accessSide: "east" };
const wardrobe: PlacedItem = { slotId: "wardrobe", catalogItemId: "wardrobe-120", xMm: 2000, zMm: 3200, rotationDeg: 0 };
const desk: PlacedItem = { slotId: "desk", catalogItemId: "desk-55", xMm: 0, zMm: 600, rotationDeg: 0 };

test("нормализует ввод и указывает конкретные поля с ошибками", () => {
  assert.deepEqual(validateRoom({ ...room, ignored: 1 }), { ok: true, room });
  for (const [key, bad] of Object.entries({ widthMm: "3200", depthMm: 1999, heightMm: 2000.1, budgetKopecks: NaN })) {
    const result = validateRoom({ ...room, [key]: bad });
    assert.ok(!result.ok && result.errors.some(error => error.field === key));
  }
  for (const raw of [undefined, null, [], { ...room, window: null }, { ...room, budgetKopecks: -1 }]) {
    assert.equal(validateRoom(raw).ok, false);
  }
  assert.equal(validateRoom({ ...room, budgetKopecks: 0 }).ok, true);
});

test("соседние проёмы могут касаться. Для боковых стен учитывается глубина", () => {
  const door = { wall: "west", offsetMm: 3000, widthMm: 800 };
  const window = { ...room.window, wall: "west", offsetMm: 1600 };
  assert.equal(validateRoom({ ...room, door, window }).ok, true);
  assert.equal(validateRoom({ ...room, door, window: { ...window, offsetMm: 1601 } }).ok, false);
  assert.equal(validateRoom({ ...room, door: { ...door, offsetMm: 3001 } }).ok, false);
  assert.equal(validateRoom({ ...room, window: { ...window, heightMm: 1701 } }).ok, false);
  assert.equal(validateRoom({ ...room, window: { ...window, heightMm: 1700 } }).ok, true);
});

test("первый шаблон и порядок следующих расстановок воспроизводимы", () => {
  const layouts = [...layoutCandidates(room, CATALOG)];
  assert.deepEqual(layouts[0], [bed, wardrobe, desk]);
  assert.deepEqual(layouts, [...layoutCandidates(room, [...CATALOG].reverse())]);
  assert.deepEqual(inspectLayout(room, layouts[0]!, CATALOG), {
    violations: [], clearances: [{ slotId: "bed", actualMm: 700, minimumMm: 600 }],
  });
  assert.deepEqual(inspectLayout(room, [{ ...bed, catalogItemId: "bed-160" }, wardrobe, desk], CATALOG)
    .clearances[0]?.actualMm, 500);
});

test("проход ровно 600 мм допустим; учитывается препятствие даже у самого дальнего края кровати", () => {
  const widerRoom = { ...room, widthMm: 5000 };
  const nearEnd = { ...desk, xMm: 3100, zMm: 2399 };
  const check = (other: PlacedItem) => inspectLayout(widerRoom, [bed, other], CATALOG);
  assert.deepEqual(check(nearEnd).violations, []);
  assert.equal(check(nearEnd).clearances[0]?.actualMm, 600);
  const narrow = check({ ...nearEnd, xMm: 3099 });
  assert.equal(narrow.clearances[0]?.actualMm, 599);
  assert.deepEqual(narrow.violations.map(v => v.code), ["bed_clearance"]);
  assert.equal(check({ ...nearEnd, zMm: 2400 }).clearances[0]?.actualMm, 2500);
  assert.equal(check({ ...nearEnd, xMm: 2500 }).clearances[0]?.actualMm, 0);
});

test("после поворота 90° и 270° длинная сторона и размеры меняются местами", () => {
  for (const rotationDeg of [90, 270] as const) {
    const placed = { ...bed, xMm: 1200, zMm: 1000, rotationDeg, accessSide: "north" as Wall };
    assert.deepEqual(inspectLayout(room, [placed], CATALOG), {
      violations: [], clearances: [{ slotId: "bed", actualMm: 1000, minimumMm: 600 }],
    });
    assert.ok(inspectLayout(room, [{ ...placed, accessSide: "west" }], CATALOG).violations.some(v => v.code === "invalid_placement"));
    assert.ok(inspectLayout(room, [{ ...placed, xMm: 1201 }], CATALOG).violations.some(v => v.code === "outside_room"));
  }
});

test("дверная зона у каждой стены имеет глубину 800 мм, касание допустимо", () => {
  const cases = [
    ["north", 0, 800, 0, 799], ["west", 800, 0, 799, 0],
    ["south", 0, 2000, 0, 2001], ["east", 1850, 0, 1851, 0],
  ] as const;
  for (const [wall, touchX, touchZ, blockedX, blockedZ] of cases) {
    const changed = { ...room, door: { wall, offsetMm: 0, widthMm: 800 } };
    const blocks = (xMm: number, zMm: number) => inspectLayout(changed, [{ ...desk, xMm, zMm }], CATALOG)
      .violations.some(v => v.code === "door_zone");
    assert.equal(blocks(touchX, touchZ), false, wall);
    assert.equal(blocks(blockedX, blockedZ), true, wall);
  }
});

test("проверяет прилегание шкафа, интервал окна и высоту подоконника", () => {
  const placed = { ...wardrobe, xMm: 1000, zMm: 0 };
  const blocks = (xMm: number, zMm: number, sillHeightMm: number) =>
    inspectLayout({ ...room, window: { ...room.window, heightMm: 300, sillHeightMm } },
      [{ ...placed, xMm, zMm }], CATALOG).violations.some(v => v.code === "window_blocked");
  assert.equal(blocks(1000, 0, 900), true);
  assert.equal(blocks(1000, 1, 900), false);
  assert.equal(blocks(2400, 0, 900), false);
  assert.equal(blocks(1000, 0, 2100), false);
});

test("касание мебели, пересечение на миллиметр и превышение высоты", () => {
  const nearDesk = { ...wardrobe, xMm: 550, zMm: 600 };
  const collisions = (xMm: number) => inspectLayout(room, [desk, { ...nearDesk, xMm }], CATALOG)
    .violations.filter(v => v.code === "furniture_overlap");
  assert.equal(collisions(550).length, 0);
  assert.equal(collisions(549).length, 1);
  assert.ok(inspectLayout({ ...room, heightMm: 2099 }, [wardrobe], CATALOG).violations.some(v => v.code === "too_tall"));
});
