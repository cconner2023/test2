
export const RESERVED_BAND_Y_START = 0.78

export interface CanvasRect {
  x: number
  y: number
  width: number
  height: number
}

export function computeReservedBandTile(bandIndex: number): CanvasRect {
  const col = bandIndex % 4
  const row = Math.floor(bandIndex / 4)
  return {
    x: 0.05 + col * 0.23,
    y: RESERVED_BAND_Y_START + row * 0.18,
    width: 0.2,
    height: 0.14,
  }
}

export function rectIntersectsReservedBand(rect: { y: number; height: number }): boolean {
  return rect.y + rect.height > RESERVED_BAND_Y_START
}

export function bumpRectAboveReservedBand<T extends CanvasRect>(rect: T): T {
  if (!rectIntersectsReservedBand(rect)) return rect
  return { ...rect, y: Math.max(0, RESERVED_BAND_Y_START - rect.height) }
}
