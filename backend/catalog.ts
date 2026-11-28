import type { CatalogItem, Estimate, FurnitureDimensions, PlacedItem } from './types.ts';

export const CATALOG_VERSION = 'bedroom-v1';

export const CATALOG: readonly CatalogItem[] = [
  {
    id: 'bed-140', category: 'bed', name: 'Кровать 140 × 200',
    widthMm: 1400, depthMm: 2000, heightMm: 900,
    priceKopecks: 2_490_000, assetId: 'bed-140',
  },
  {
    id: 'bed-160', category: 'bed', name: 'Кровать 160 × 200',
    widthMm: 1600, depthMm: 2000, heightMm: 900,
    priceKopecks: 2_890_000, assetId: 'bed-160',
  },
  {
    id: 'wardrobe-120', category: 'wardrobe', name: 'Шкаф 120 × 60',
    widthMm: 1200, depthMm: 600, heightMm: 2100,
    priceKopecks: 3_290_000, assetId: 'wardrobe-120',
  },
  {
    id: 'desk-55', category: 'desk', name: 'Стол 55 × 100',
    widthMm: 550, depthMm: 1000, heightMm: 750,
    priceKopecks: 1_190_000, assetId: 'desk-55',
  },
  {
    id: 'chair', category: 'chair', name: 'Стул',
    widthMm: 450, depthMm: 480, heightMm: 850,
    priceKopecks: 499_000, assetId: 'chair',
  },
  {
    id: 'tv', category: 'tv', name: 'Телевизор',
    widthMm: 1000, depthMm: 250, heightMm: 620,
    priceKopecks: 2_999_000, assetId: 'tv',
  },
];

export function isFurnitureSize(value: unknown): value is FurnitureDimensions {
  if (!value || typeof value !== 'object') return false;
  const { widthMm, depthMm, heightMm } = value as Partial<FurnitureDimensions>;
  return [widthMm, depthMm, heightMm].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0);
}

export function effectiveItem(slot: PlacedItem, catalog: readonly CatalogItem[] = CATALOG): CatalogItem {
  const base = catalog.find(item => item.id === slot.catalogItemId);
  if (!base) throw new CatalogError('Позиция отсутствует в каталоге: ' + slot.catalogItemId);
  if (!slot.dimensions) return base;
  const { widthMm, depthMm, heightMm } = slot.dimensions;
  const name = base.name.replace(/\s+[\d.,]+\s*×\s*[\d.,]+$/, '') + ' ' + widthMm / 10 + ' × ' + depthMm / 10;
  return { ...base, widthMm, depthMm, heightMm, name };
}

export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

export function calculateEstimate(
  layout: readonly PlacedItem[],
  catalog: readonly CatalogItem[],
  budgetKopecks: number,
): Estimate {
  if (!Number.isSafeInteger(budgetKopecks) || budgetKopecks < 0) {
    throw new RangeError('Укажите бюджет целым числом копеек от нуля.');
  }

  const byId = new Map<string, CatalogItem>();
  for (const item of catalog) {
    if (byId.has(item.id)) throw new CatalogError('Повторяется артикул: ' + item.id);
    if (!Number.isSafeInteger(item.priceKopecks) || item.priceKopecks < 0) {
      throw new CatalogError('Некорректная цена позиции: ' + item.id);
    }
    byId.set(item.id, item);
  }

  let totalKopecks = 0;
  const lines = layout.map(slot => {
    const { slotId, catalogItemId } = slot;
    const item = byId.get(catalogItemId);
    if (!item) throw new CatalogError('Позиция отсутствует в каталоге: ' + catalogItemId);
    totalKopecks += item.priceKopecks;
    if (!Number.isSafeInteger(totalKopecks)) {
      throw new RangeError('Сумма сметы слишком велика для точного расчёта.');
    }
    return { slotId, catalogItemId, name: effectiveItem(slot,catalog).name, priceKopecks: item.priceKopecks };
  });

  return {
    catalogVersion: CATALOG_VERSION,
    lines,
    totalKopecks,
    budgetKopecks,
    remainingKopecks: budgetKopecks - totalKopecks,
  };
}
