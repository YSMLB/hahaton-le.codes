import type { CatalogItem, FieldError, Opening, PlacedItem, RoomInput, Wall } from "./types.ts";
import { isWall, overlap } from "./geometry.ts";

export { inspectLayout } from "./geometry.ts";

export const WALL_PAINTS = [
  { name: "Лён", color: "#EDDFC4" },
  { name: "Шалфей", color: "#ADC3AC" },
  { name: "Терракота", color: "#D6A38D" },
  { name: "Туман", color: "#AEBDCA" },
] as const;

type RecordValue = Record<string, unknown>;
type RoomResult = { ok: true; room: RoomInput } | { ok: false; errors: FieldError[] };

function asRecord(value: unknown): RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as RecordValue
    : {};
}

function readInteger(
  value: unknown, field: string, min: number, max: number, message: string, errors: FieldError[],
): number | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max) return value;
  errors.push({ field, message });
}

function readOpening(
  value: RecordValue, field: "door" | "window",
  roomWidth: number | undefined, roomDepth: number | undefined, errors: FieldError[],
): Opening | undefined {
  const wall = value.wall;
  if (!isWall(wall)) errors.push({ field: field + ".wall", message: "Выберите стену." });
  const offsetMm = readInteger(value.offsetMm, field + ".offsetMm", 0, 8000,
    "Введите целый отступ от 0 до 8000 мм.", errors);
  const widthMm = readInteger(value.widthMm, field + ".widthMm", 1, 8000,
    "Введите целую ширину проёма от 1 до 8000 мм.", errors);
  if (!isWall(wall) || offsetMm === undefined || widthMm === undefined) return;
  const wallLength = wall === "north" || wall === "south" ? roomWidth : roomDepth;
  if (wallLength !== undefined && offsetMm + widthMm > wallLength) {
    errors.push({ field: field + ".offsetMm", message: "Проём выходит за край выбранной стены." });
  }
  return { wall, offsetMm, widthMm };
}

export function validateRoom(input: unknown): RoomResult {
  const raw = asRecord(input);
  const errors: FieldError[] = [];
  const wallColor = raw.wallColor;
  if (wallColor !== undefined && (typeof wallColor !== "string" || !/^#[0-9a-f]{6}$/i.test(wallColor))) {
    errors.push({ field: "wallColor", message: "Выберите цвет стен." });
  }
  const widthMm = readInteger(raw.widthMm, "widthMm", 2000, 8000, "Введите целую ширину от 2000 до 8000 мм.", errors);
  const depthMm = readInteger(raw.depthMm, "depthMm", 2000, 8000, "Введите целую длину от 2000 до 8000 мм.", errors);
  const heightMm = readInteger(raw.heightMm, "heightMm", 2000, 4000, "Введите целую высоту от 2000 до 4000 мм.", errors);
  const budgetKopecks = readInteger(raw.budgetKopecks, "budgetKopecks", 0, Number.MAX_SAFE_INTEGER,
    "Введите неотрицательный бюджет в целых копейках.", errors);
  const door = readOpening(asRecord(raw.door), "door", widthMm, depthMm, errors);
  const rawWindow = asRecord(raw.window);
  const window = readOpening(rawWindow, "window", widthMm, depthMm, errors);
  const sillHeightMm = readInteger(rawWindow.sillHeightMm, "window.sillHeightMm", 0, 4000,
    "Введите целую высоту подоконника от 0 до 4000 мм.", errors);
  const windowHeight = readInteger(rawWindow.heightMm, "window.heightMm", 1, 4000,
    "Введите целую высоту окна от 1 до 4000 мм.", errors);
  if (heightMm !== undefined && sillHeightMm !== undefined && windowHeight !== undefined &&
      sillHeightMm + windowHeight > heightMm) {
    errors.push({ field: "window.heightMm", message: "Верх окна выходит за потолок." });
  }
  if (door && window && door.wall === window.wall &&
      overlap(door.offsetMm, door.offsetMm + door.widthMm, window.offsetMm, window.offsetMm + window.widthMm)) {
    errors.push({ field: "window.offsetMm", message: "Окно пересекается с дверью на этой стене." });
  }
  if (errors.length || widthMm === undefined || depthMm === undefined || heightMm === undefined ||
      budgetKopecks === undefined || !door || !window || sillHeightMm === undefined || windowHeight === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, room: { widthMm, depthMm, heightMm, budgetKopecks, door,
    ...(typeof wallColor === "string" ? { wallColor } : {}),
    window: { ...window, sillHeightMm, heightMm: windowHeight } } };
}

type Rotation = PlacedItem["rotationDeg"];
const rotations = [0, 90, 180, 270] as const;
const walls: readonly Wall[] = ["north", "east", "south", "west"];

// Transform the whole wall-anchored template, including the access side in world axes.
function transform(
  item: CatalogItem, x: number, z: number, room: RoomInput, rotation: Rotation,
  mirror: boolean, side?: Wall,
): PlacedItem {
  const canonicalWidth = rotation === 90 || rotation === 270 ? room.depthMm : room.widthMm;
  if (mirror) x = canonicalWidth - x - item.widthMm;
  let xMm = x;
  let zMm = z;
  switch (rotation) {
    case 90:  xMm = room.widthMm - z - item.depthMm; zMm = x; break;
    case 180: xMm = room.widthMm - x - item.widthMm; zMm = room.depthMm - z - item.depthMm; break;
    case 270: xMm = z; zMm = room.depthMm - x - item.widthMm; break;
  }
  const placement: PlacedItem = { slotId: item.category, catalogItemId: item.id, rotationDeg: rotation, xMm, zMm };
  if (side) {
    const mirroredSide = mirror && (side === "west" || side === "east") ? (side === "west" ? "east" : "west") : side;
    placement.accessSide = walls[(walls.indexOf(mirroredSide) + rotation / 90) % 4]!;
  }
  return placement;
}

export function* layoutCandidates(room: RoomInput, catalog: readonly CatalogItem[]): Generator<PlacedItem[]> {
  const ordered = [...catalog].sort((a, b) => a.priceKopecks - b.priceKopecks ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const beds = ordered.filter(item => item.category === "bed");
  const wardrobes = ordered.filter(item => item.category === "wardrobe");
  const desks = ordered.filter(item => item.category === "desk");
  for (const bed of beds) for (const wardrobe of wardrobes) for (const desk of desks) {
    for (const template of ["inset", "wall", "corner"] as const) {
      for (const rotation of rotations) {
        const width = rotation === 90 || rotation === 270 ? room.depthMm : room.widthMm;
        const depth = rotation === 90 || rotation === 270 ? room.widthMm : room.depthMm;
        const inset = template === "inset";
        const deskX = inset ? 0 : width - desk.widthMm;
        const deskZ = inset ? 600 : template === "wall" ? 0 : depth - desk.depthMm;
        const wardrobeX = template === "corner" ? 0 : width - wardrobe.widthMm;
        const side: Wall = bed.depthMm >= bed.widthMm ? "east" : "south";
        for (const mirror of [false, true]) {
          yield [
            transform(bed, inset ? 1100 : 0, inset ? 400 : 0, room, rotation, mirror, side),
            transform(wardrobe, wardrobeX, depth - wardrobe.depthMm, room, rotation, mirror),
            transform(desk, deskX, deskZ, room, rotation, mirror),
          ];
        }
      }
    }
  }
}
