import type { CatalogItem, Clearance, PlacedItem, RoomInput, Violation, Wall } from "./types.ts";
import { effectiveItem, isFurnitureSize } from './catalog.ts';

const MIN_BED_ACCESS_MM = 600;
const DOOR_ZONE_DEPTH_MM = 800;

type Rect = { left: number; right: number; top: number; bottom: number };
type Body = { placed: PlacedItem; item: CatalogItem; rect: Rect };

export function isWall(value: unknown): value is Wall {
  return value === "north" || value === "east" || value === "south" || value === "west";
}

export function overlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

function intersects(a: Rect, b: Rect): boolean {
  return overlap(a.left, a.right, b.left, b.right) && overlap(a.top, a.bottom, b.top, b.bottom);
}

function finiteSize(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function getRect(item: CatalogItem, placed: PlacedItem): Rect {
  const sideways = placed.rotationDeg === 90 || placed.rotationDeg === 270;
  return { left: placed.xMm, top: placed.zMm,
    right: placed.xMm + (sideways ? item.depthMm : item.widthMm),
    bottom: placed.zMm + (sideways ? item.widthMm : item.depthMm) };
}

export function doorZone(room: RoomInput): Rect {
  const { wall, offsetMm: start, widthMm } = room.door;
  const end = start + widthMm;
  switch (wall) {
    case "north": return { left: start, right: end, top: 0, bottom: DOOR_ZONE_DEPTH_MM };
    case "south": return { left: start, right: end, top: room.depthMm - DOOR_ZONE_DEPTH_MM, bottom: room.depthMm };
    case "west": return { left: 0, right: DOOR_ZONE_DEPTH_MM, top: start, bottom: end };
    case "east": return { left: room.widthMm - DOOR_ZONE_DEPTH_MM, right: room.widthMm, top: start, bottom: end };
  }
}

// Project onto the side and its outward normal. Increasing normal always means farther from the bed.
function project(r: Rect, side: Wall) {
  switch (side) {
    case "east": return { along0: r.top, along1: r.bottom, near: r.left, far: r.right };
    case "west": return { along0: r.top, along1: r.bottom, near: -r.right, far: -r.left };
    case "south": return { along0: r.left, along1: r.right, near: r.top, far: r.bottom };
    case "north": return { along0: r.left, along1: r.right, near: -r.bottom, far: -r.top };
  }
}

function blocksWindow(body: Body, roomBounds: Rect, room: RoomInput): boolean {
  if (body.item.category !== "wardrobe" || body.item.heightMm <= room.window.sillHeightMm) return false;
  const window = room.window;
  const furniture = project(body.rect, window.wall);
  return furniture.far === project(roomBounds, window.wall).far &&
    overlap(furniture.along0, furniture.along1, window.offsetMm, window.offsetMm + window.widthMm);
}

function bedClearance(body: Body, bodies: readonly Body[], bounds: Rect, side: Wall): number {
  const bed = project(body.rect, side);
  let distance = project(bounds, side).far - bed.far;
  for (const other of bodies) {
    if (other === body) continue;
    const obstacle = project(other.rect, side);
    if (obstacle.far > bed.far && overlap(bed.along0, bed.along1, obstacle.along0, obstacle.along1)) {
      distance = Math.min(distance, obstacle.near - bed.far);
    }
  }
  return Math.max(0, distance);
}

function isLongSide(rect: Rect, side: Wall): boolean {
  const width = rect.right - rect.left;
  const depth = rect.bottom - rect.top;
  return side === "east" || side === "west" ? depth >= width : width >= depth;
}

/** Resizing a bed may switch its long axis. Prefer the new long side with more clear floor. */
export function updateBedAccess(room: RoomInput, layout: PlacedItem[], slot: PlacedItem, catalog: readonly CatalogItem[]) {
  if (!slot.accessSide) return;
  const rect = getRect(effectiveItem(slot, catalog), slot);
  if (isLongSide(rect, slot.accessSide)) return;
  const choices: Wall[] = isLongSide(rect, 'north') ? ['north', 'south'] : ['west', 'east'];
  const clearances = choices.map(side => {
    slot.accessSide = side;
    return inspectLayout(room, layout, catalog).clearances.find(c => c.slotId === slot.slotId)?.actualMm ?? 0;
  });
  slot.accessSide = choices[clearances[1] > clearances[0] ? 1 : 0];
}

export function inspectLayout(room: RoomInput, layout: readonly PlacedItem[], catalog: readonly CatalogItem[])
  : { violations: Violation[]; clearances: Clearance[] } {
  const violations: Violation[] = [];
  const clearances: Clearance[] = [];
  const ids = new Set(catalog.map(item => item.id));
  const slots = new Set<string>();
  const bodies: Body[] = [];
  const bounds = { left: 0, right: room.widthMm, top: 0, bottom: room.depthMm };
  const door = doorZone(room);
  for (const placed of layout) {
    if (!placed || typeof placed.slotId !== "string" || placed.slotId.length === 0 || slots.has(placed.slotId)) {
      violations.push({ code: "invalid_placement", message: "У каждого предмета должно быть своё место в плане." });
      continue;
    }
    const { slotId } = placed;
    slots.add(slotId);
    if (!ids.has(placed.catalogItemId)) {
      violations.push({ code: "unknown_catalog_item", slotId, message: "Этого предмета больше нет в каталоге." });
      continue;
    }
    if (placed.dimensions !== undefined && !isFurnitureSize(placed.dimensions)) {
      violations.push({ code: "invalid_placement", slotId, message: "Проверьте размеры предмета." });
      continue;
    }
    const item = effectiveItem(placed,catalog);
    if (![0, 90, 180, 270].includes(placed.rotationDeg) || !Number.isSafeInteger(placed.xMm) ||
        !Number.isSafeInteger(placed.zMm) || ![item.widthMm, item.depthMm, item.heightMm].every(finiteSize)) {
      violations.push({ code: "invalid_placement", slotId, message: "Проверьте размеры, координаты и поворот предмета." });
      continue;
    }
    const rect = getRect(item, placed);
    const body = { placed, item, rect };
    if (rect.left < 0 || rect.top < 0 || rect.right > room.widthMm || rect.bottom > room.depthMm) {
      violations.push({ code: "outside_room", slotId, message: item.name + " выходит за границы комнаты." });
    }
    if (item.heightMm > room.heightMm) {
      violations.push({ code: "too_tall", slotId, message: item.name + " выше потолка." });
    }
    if (intersects(rect, door)) {
      violations.push({ code: "door_zone", slotId, message: item.name + " перекрывает место перед дверью." });
    }
    if (blocksWindow(body, bounds, room)) {
      violations.push({ code: "window_blocked", slotId, message: "Шкаф перекрывает окно." });
    }
    for (const other of bodies) {
      if (intersects(rect, other.rect)) {
        violations.push({ code: "furniture_overlap", slotId, message: "Предметы пересекаются: " + other.item.name + ", " + item.name + "." });
      }
    }
    bodies.push(body);
  }
  for (const body of bodies) {
    if (body.item.category !== "bed") continue;
    const { slotId, accessSide } = body.placed;
    if (!isWall(accessSide) || !isLongSide(body.rect, accessSide)) {
      violations.push({ code: "invalid_placement", slotId, message: "Выберите проход вдоль длинной стороны кровати." });
      continue;
    }
    const actualMm = bedClearance(body, bodies, bounds, accessSide);
    clearances.push({ slotId, actualMm, minimumMm: MIN_BED_ACCESS_MM });
    if (actualMm < MIN_BED_ACCESS_MM) {
      violations.push({ code: "bed_clearance", slotId,
        message: "Проход у кровати " + actualMm + " мм. Нужно минимум " + MIN_BED_ACCESS_MM + " мм." });
    }
  }
  return { violations, clearances };
}
