export type Wall = 'north' | 'east' | 'south' | 'west'
export type Category = 'bed' | 'wardrobe' | 'desk'

export interface Opening {
  wall: Wall
  offsetMm: number
  widthMm: number
}
export interface WindowOpening extends Opening {
  sillHeightMm: number
  heightMm: number
}
export interface RoomInput {
  wallColor?: string
  widthMm: number
  depthMm: number
  heightMm: number
  door: Opening
  window: WindowOpening
  budgetKopecks: number
}
export interface CatalogItem {
  id: string
  category: Category
  name: string
  widthMm: number
  depthMm: number
  heightMm: number
  priceKopecks: number
  assetId: string
}
export interface PlacedItem {
  slotId: string
  catalogItemId: string
  xMm: number
  zMm: number
  rotationDeg: 0 | 90 | 180 | 270
  accessSide?: Wall
}
export interface EstimateLine {
  slotId: string
  catalogItemId: string
  name: string
  priceKopecks: number
}
export interface Estimate {
  lines: EstimateLine[]
  totalKopecks: number
  budgetKopecks: number
  remainingKopecks: number
  catalogVersion: string
}
export interface SavedProject {
  schemaVersion: number
  catalogVersion: string
  room: RoomInput
  layout: PlacedItem[]
  updatedAt: string
}
export interface Violation { code: string; slotId?: string; message: string }
export interface Clearance { slotId: string; actualMm: number; minimumMm: number }
export interface FieldError { field: string; message: string }
