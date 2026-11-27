import type { RoomInput } from './types.ts'

export function exampleBedroom(): RoomInput {
  return {
    widthMm: 3200, depthMm: 3800, heightMm: 2600, budgetKopecks: 7_200_000,
    door: { wall: 'south', offsetMm: 200, widthMm: 800 },
    window: { wall: 'north', offsetMm: 1000, widthMm: 1400, heightMm: 1200, sillHeightMm: 900 },
  }
}
