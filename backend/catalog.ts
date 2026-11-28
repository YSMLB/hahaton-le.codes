import type { CatalogItem, Estimate, PlacedItem } from './types.ts';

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
];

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
  const lines = layout.map(({ slotId, catalogItemId }) => {
    const item = byId.get(catalogItemId);
    if (!item) throw new CatalogError('Позиция отсутствует в каталоге: ' + catalogItemId);
    totalKopecks += item.priceKopecks;
    if (!Number.isSafeInteger(totalKopecks)) {
      throw new RangeError('Сумма сметы слишком велика для точного расчёта.');
    }
    return { slotId, catalogItemId, name: item.name, priceKopecks: item.priceKopecks };
  });

  return {
    catalogVersion: CATALOG_VERSION,
    lines,
    totalKopecks,
    budgetKopecks,
    remainingKopecks: budgetKopecks - totalKopecks,
  };
}
