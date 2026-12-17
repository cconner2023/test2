export type Pt = [number, number]
export type Project = (x: number, y: number, z: number) => Pt

interface Sample { u: number; v: number; nu: number; nv: number }
export type Ring = Sample[]

export interface Camera { s: number; ox: number; oy: number }

const COS = Math.SQRT1_2
const PITCH = 0.5
const RISE = Math.sqrt(1 - PITCH * PITCH)
const r2 = (n: number) => Math.round(n * 100) / 100
const at = (p: Pt) => `${r2(p[0])} ${r2(p[1])}`

export const open = (pts: Pt[]) => (pts.length < 2 ? '' : 'M' + pts.map(at).join('L'))
export const poly = (pts: Pt[]) => open(pts) + 'Z'

export const project = (c: Camera): Project => (x, y, z) => [
  c.ox + c.s * (x - y) * COS,
  c.oy + c.s * ((x + y) * COS * PITCH - z * RISE),
]

export function groundAt(c: Camera, sx: number, sy: number, z: number): Pt {
  const a = (sx - c.ox) / c.s
  const b = ((sy - c.oy) / c.s + z * RISE) / PITCH
  return [(a + b) * COS, (b - a) * COS]
}

export function fitCamera(s: number, pts: [number, number, number][], cx: number, cy: number): Camera {
  const flat = pts.map(p => project({ s, ox: 0, oy: 0 })(...p))
  const mid = (k: 0 | 1) => (Math.min(...flat.map(p => p[k])) + Math.max(...flat.map(p => p[k]))) / 2
  return { s, ox: cx - mid(0), oy: cy - mid(1) }
}

export function roundRect(u0: number, v0: number, u1: number, v1: number, radius: number, n = 4): Ring {
  const r = Math.max(0, Math.min(radius, (u1 - u0) / 2, (v1 - v0) / 2))
  const corners = [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 90], [u0 + r, v0 + r, 180], [u1 - r, v0 + r, 270]]
  return corners.flatMap(([cu, cv, a0]) => Array.from({ length: n + 1 }, (_, k) => {
    const a = ((a0 + (90 * k) / n) * Math.PI) / 180
    return { u: cu + r * Math.cos(a), v: cv + r * Math.sin(a), nu: Math.cos(a), nv: Math.sin(a) }
  }))
}

export const footprint = (x0: number, y0: number, x1: number, y1: number, r: number, b: number): [Ring, Ring] => [
  roundRect(x0, y0, x1, y1, r),
  roundRect(x0 + b, y0 + b, x1 - b, y1 - b, Math.max(0.3, r - b)),
]

export const ringAt = (P: Project, ring: Ring, z: number) => ring.map(q => P(q.u, q.v, z))

function frontRun(ring: Ring): Ring {
  const n = ring.length
  const seen = (q: Sample) => q.nu + q.nv >= -1e-6
  const start = ring.findIndex((q, i) => seen(q) && !seen(ring[(i + n - 1) % n]))
  if (start < 0) return ring
  const out: Ring = []
  for (let k = 0; k < n && seen(ring[(start + k) % n]); k++) out.push(ring[(start + k) % n])
  return out
}

export function hull(input: Pt[]): Pt[] {
  const pts = input.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Pt[]) => {
    const out: Pt[] = []
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(pts), ...half(pts.reverse())]
}

export function inside(h: Pt[], x: number, y: number): boolean {
  let side = 0
  for (let i = 0; i < h.length; i++) {
    const a = h[i]
    const b = h[(i + 1) % h.length]
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
    if (Math.abs(c) < 1e-9) continue
    if (side && Math.sign(c) !== side) return false
    side = Math.sign(c)
  }
  return true
}

export function fillet(pts: Pt[], radii: number[], n = 4): Pt[] {
  return pts.flatMap((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length]
    const b = pts[(i + 1) % pts.length]
    const la = Math.hypot(a[0] - p[0], a[1] - p[1])
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const t = Math.min(radii[i], la / 2, lb / 2)
    const p1: Pt = [p[0] + ((a[0] - p[0]) / la) * t, p[1] + ((a[1] - p[1]) / la) * t]
    const p2: Pt = [p[0] + ((b[0] - p[0]) / lb) * t, p[1] + ((b[1] - p[1]) / lb) * t]
    return Array.from({ length: n + 1 }, (_, k): Pt => {
      const s = k / n
      const w = 1 - s
      return [w * w * p1[0] + 2 * w * s * p[0] + s * s * p2[0], w * w * p1[1] + 2 * w * s * p[1] + s * s * p2[1]]
    })
  })
}

export const solidPaths = (P: Project, [ring, inner]: [Ring, Ring], z0: number, z1: number) => ({
  sil: poly(hull([...ringAt(P, ring, z1), ...ringAt(P, ring, z0)])),
  crease: open(ringAt(P, frontRun(inner), z1)),
})

export function ghostPath(P: Project, ring: Ring, depth: number) {
  const run = frontRun(ring)
  const low = ringAt(P, run, -depth)
  const base = ringAt(P, run, 0)
  const last = run.length - 1
  return {
    d: open(low) + open([base[0], low[0]]) + open([base[last], low[last]]),
    y0: Math.min(...base.map(p => p[1])),
    y1: Math.max(...low.map(p => p[1])) + 2,
  }
}
