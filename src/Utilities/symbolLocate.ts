export interface SymbolRegion {
  cx: number
  cy: number
  w: number
  h: number
  angle: number
}

const BLOCK = 12
const MIN_COHERENCE = 0.35
const MIN_BLOCKS = 6
const MERGE_COS = Math.cos((30 * Math.PI) / 180)

export function locateSymbols(lum: Uint8Array | Uint8ClampedArray, W: number, H: number, max = 3): SymbolRegion[] {
  const bw = Math.floor((W - 2) / BLOCK)
  const bh = Math.floor((H - 2) / BLOCK)
  if (bw < 2 || bh < 2) return []
  const n = bw * bh
  const energy = new Float32Array(n)
  const vx = new Float32Array(n)
  const vy = new Float32Array(n)

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let xx = 0
      let yy = 0
      let xy = 0
      for (let y = 1 + by * BLOCK, y1 = y + BLOCK; y < y1; y++) {
        for (let i = y * W + 1 + bx * BLOCK, i1 = i + BLOCK; i < i1; i++) {
          const nw = lum[i - W - 1]
          const ne = lum[i - W + 1]
          const sw = lum[i + W - 1]
          const se = lum[i + W + 1]
          const gx = (3 * (ne + se - nw - sw) + 10 * (lum[i + 1] - lum[i - 1])) / 16
          const gy = (3 * (sw + se - nw - ne) + 10 * (lum[i + W] - lum[i - W])) / 16
          xx += gx * gx
          yy += gy * gy
          xy += gx * gy
        }
      }
      const b = by * bw + bx
      energy[b] = xx + yy
      vx[b] = xx - yy
      vy[b] = 2 * xy
    }
  }

  const ranked = Float32Array.from(energy).sort()
  const floor = Math.max(BLOCK * BLOCK * 200, ranked[Math.floor(n * 0.98)] * 0.15)
  const strong = (b: number) => energy[b] >= floor && Math.hypot(vx[b], vy[b]) >= energy[b] * MIN_COHERENCE

  const seen = new Uint8Array(n)
  const found: { score: number; region: SymbolRegion }[] = []
  for (let s = 0; s < n; s++) {
    if (seen[s] || !strong(s)) continue
    seen[s] = 1
    const blocks = [s]
    let sx = 0
    let sy = 0
    for (let q = 0; q < blocks.length; q++) {
      const b = blocks[q]
      sx += vx[b]
      sy += vy[b]
      const norm = Math.hypot(sx, sy)
      const x = b % bw
      const y = (b - x) / bw
      for (let ny = Math.max(0, y - 1); ny <= Math.min(bh - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(bw - 1, x + 1); nx++) {
          const c = ny * bw + nx
          if (seen[c] || !strong(c)) continue
          if (vx[c] * sx + vy[c] * sy < MERGE_COS * norm * Math.hypot(vx[c], vy[c])) continue
          seen[c] = 1
          blocks.push(c)
        }
      }
    }
    if (blocks.length < MIN_BLOCKS) continue

    const angle = Math.atan2(sy, sx) / 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    let u0 = Infinity
    let u1 = -Infinity
    let v0 = Infinity
    let v1 = -Infinity
    for (const b of blocks) {
      const x = 1 + ((b % bw) + 0.5) * BLOCK
      const y = 1 + (Math.floor(b / bw) + 0.5) * BLOCK
      const u = x * cos + y * sin
      const v = y * cos - x * sin
      u0 = Math.min(u0, u)
      u1 = Math.max(u1, u)
      v0 = Math.min(v0, v)
      v1 = Math.max(v1, v)
    }
    const u = (u0 + u1) / 2
    const v = (v0 + v1) / 2
    found.push({
      score: Math.hypot(sx, sy),
      region: { cx: u * cos - v * sin, cy: u * sin + v * cos, w: u1 - u0 + BLOCK, h: v1 - v0 + BLOCK, angle },
    })
  }

  return found.sort((a, b) => b.score - a.score).slice(0, max).map(f => f.region)
}
