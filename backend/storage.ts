import { CATALOG_VERSION, isFurnitureSize } from './catalog.ts';
import { validateRoom } from './layout.ts';
import type { PlacedItem, SavedProject } from './types.ts';

export const SCHEMA_VERSION = 1;
export const PROJECT_KEY = 'roomvision.project';

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Unavailable = {
  status: 'unavailable';
  reason: 'storage' | 'invalid_data' | 'schema_version' | 'catalog_version' | 'invalid_project';
};
type Loaded = { status: 'loaded'; project: SavedProject };
export type LoadResult = { status: 'empty' } | Loaded | Unavailable;
export type SaveResult = { status: 'saved' } | Unavailable;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlacedItem(value: unknown): value is PlacedItem {
  if (!isRecord(value)) return false;
  const { slotId, catalogItemId, xMm, zMm, rotationDeg, accessSide } = value;
  return typeof slotId === 'string' && slotId.length > 0
    && (value.dimensions === undefined || isFurnitureSize(value.dimensions))
    && typeof catalogItemId === 'string' && catalogItemId.length > 0
    && Number.isSafeInteger(xMm) && Number.isSafeInteger(zMm)
    && (rotationDeg === 0 || rotationDeg === 90 || rotationDeg === 180 || rotationDeg === 270)
    && (accessSide === undefined || accessSide === 'north' || accessSide === 'east'
      || accessSide === 'south' || accessSide === 'west');
}

export function createProjectStore(storage: StoragePort, validate: (project: SavedProject) => boolean) {
  function readSnapshot(value: unknown): Loaded | Unavailable {
    if (!isRecord(value)) return { status: 'unavailable', reason: 'invalid_data' };
    const { schemaVersion, catalogVersion, room, layout, updatedAt } = value;
    if (schemaVersion !== SCHEMA_VERSION) return { status: 'unavailable', reason: 'schema_version' };
    if (catalogVersion !== CATALOG_VERSION) return { status: 'unavailable', reason: 'catalog_version' };
    if (!Array.isArray(layout) || !layout.every(isPlacedItem)
      || typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) {
      return { status: 'unavailable', reason: 'invalid_data' };
    }
    const checkedRoom = validateRoom(room);
    if (!checkedRoom.ok) return { status: 'unavailable', reason: 'invalid_project' };

    const project: SavedProject = { schemaVersion, catalogVersion, room: checkedRoom.room, layout, updatedAt };
    // The caller checks slot composition, current catalog references and geometry together.
    if (!validate(project)) return { status: 'unavailable', reason: 'invalid_project' };
    return { status: 'loaded', project };
  }

  return {
    loadProject(): LoadResult {
      let raw: string | null;
      try {
        raw = storage.getItem(PROJECT_KEY);
      } catch {
        return { status: 'unavailable', reason: 'storage' };
      }
      if (raw === null) return { status: 'empty' };
      try {
        return readSnapshot(JSON.parse(raw));
      } catch {
        return { status: 'unavailable', reason: 'invalid_data' };
      }
    },

    saveProject(project: SavedProject): SaveResult {
      let encoded: string;
      try {
        const result = readSnapshot(project);
        if (result.status === 'unavailable') return result;
        encoded = JSON.stringify(result.project);
      } catch {
        return { status: 'unavailable', reason: 'invalid_data' };
      }
      try {
        storage.setItem(PROJECT_KEY, encoded);
        return { status: 'saved' };
      } catch {
        return { status: 'unavailable', reason: 'storage' };
      }
    },
  };
}
