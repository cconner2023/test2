import { describe, expect, it } from 'vitest'
import { locateSymbols } from '../symbolLocate'

const W = 640
const H = 640
const WIDTH = 320
const HEIGHT = 80
const PITCH = 6

function bars(degrees: number): Uint8ClampedArray {
  const a = (degrees * Math.PI) / 180
  const lum = new Uint8ClampedArray(W * H).fill(230)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let dark = 0
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const dx = x + ox - W / 2
        const dy = y + oy - H / 2
        const u = dx * Math.cos(a) + dy * Math.sin(a)
        const v = dy * Math.cos(a) - dx * Math.sin(a)
        if (Math.abs(u) < WIDTH / 2 && Math.abs(v) < HEIGHT / 2 && Math.floor((u + WIDTH) / (PITCH / 2)) % 2) dark++
      }
      lum[y * W + x] = 230 - dark * 50
    }
  }
  return lum
}

describe('locateSymbols', () => {
  it.each([0, 8, 23, 45, 60, 90, 110, 135, 160])('finds the angle of a symbol at %i degrees', (degrees) => {
    const [region] = locateSymbols(bars(degrees), W, H)
    const found = (region.angle * 180) / Math.PI
    const error = ((((found - degrees) % 180) + 270) % 180) - 90
    expect(Math.abs(error)).toBeLessThan(3)
    expect(Math.abs(region.cx - W / 2)).toBeLessThan(20)
    expect(Math.abs(region.cy - H / 2)).toBeLessThan(20)
    expect(region.w).toBeGreaterThan(WIDTH * 0.85)
  })

  it('finds nothing on a flat image', () => {
    expect(locateSymbols(new Uint8ClampedArray(W * H).fill(200), W, H)).toEqual([])
  })
})
