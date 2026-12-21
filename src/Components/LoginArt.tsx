import { memo, useId, useLayoutEffect, useRef, useState } from 'react'

const ACCENT = 'text-themeblue2'
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace'
const PANE_FILL = 'fill-themewhite2 dark:fill-themewhite'

const TILT = (60 * Math.PI) / 180
const YAW = (-22 * Math.PI) / 180
const CAM = 4
const NEAR = 0.9

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Pt = [number, number]
type P3 = [number, number, number]

function catmull(pts: Pt[], closed: boolean, steps = 8): Pt[] {
  const n = pts.length
  const out: Pt[] = []
  const at = (i: number) => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ])
    }
  }
  out.push(closed ? pts[0] : pts[n - 1])
  return out
}

function elbowPts(pts: Pt[], r: number): Pt[] {
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1]
    const l1 = Math.hypot(cx - px, cy - py) || 1, l2 = Math.hypot(nx - cx, ny - cy) || 1
    const k = Math.min(r, l1 / 2, l2 / 2)
    const a: Pt = [cx - ((cx - px) / l1) * k, cy - ((cy - py) / l1) * k]
    const b: Pt = [cx + ((nx - cx) / l2) * k, cy + ((ny - cy) / l2) * k]
    for (let s = 0; s <= 6; s++) {
      const t = s / 6, u = 1 - t
      out.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

function densify(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step))
    for (let s = 1; s <= n; s++) out.push([ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n])
  }
  return out
}

function distToSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}

const PEAKS = [
  { x: -1.9, y: -1.6, rings: 7, step: 0.13, h: '412' },
  { x: 1.7, y: 1.2, rings: 6, step: 0.12, h: '386' },
  { x: 2.2, y: -3.2, rings: 5, step: 0.16, h: '455' },
]

const DEPRESSIONS = [
  { x: -0.35, y: -2.7, rings: 3, step: 0.07 },
  { x: 2.75, y: -0.75, rings: 2, step: 0.075 },
]

type Ring = { pts: Pt[]; k: number; c: Pt }

function rings(list: { x: number; y: number; rings: number; step: number }[], seed: number): Ring[] {
  const rand = mulberry32(seed)
  const out: Ring[] = []
  for (const pk of list) {
    const p1 = rand() * Math.PI * 2, p2 = rand() * Math.PI * 2, p3 = rand() * Math.PI * 2
    for (let k = 1; k <= pk.rings; k++) {
      const r = pk.step * k, a = 0.06 + 0.025 * k
      const pts: Pt[] = []
      for (let i = 0; i < 24; i++) {
        const th = (i / 24) * Math.PI * 2
        const rr = r * (1 + a * Math.sin(2 * th + p1) + a * 0.6 * Math.sin(3 * th + p2) + a * 0.3 * Math.sin(5 * th + p3))
        pts.push([pk.x + rr * Math.cos(th), pk.y + rr * Math.sin(th) * 0.85])
      }
      out.push({ pts: catmull(pts, true, 3), k, c: [pk.x, pk.y] })
    }
  }
  return out
}

const CONTOURS = rings(PEAKS, 0x5eed)
const SINKS = rings(DEPRESSIONS, 0xd1e5)
const HACHURES: [Pt, Pt][] = SINKS.flatMap(({ pts, c }) => pts.filter((_, i) => i % 3 === 0).map(p => {
  const dx = c[0] - p[0], dy = c[1] - p[1], l = Math.hypot(dx, dy) || 1, t = Math.min(0.035, l * 0.45)
  return [p, [p[0] + (dx / l) * t, p[1] + (dy / l) * t]] as [Pt, Pt]
}))

const ROADS: Pt[][] = [
  [[-5, 0.9], [-2.4, 0.6], [-1.1, 1.3], [0.4, 1.05], [2.2, 0.2], [5, 0.5]],
  [[-1.3, -7], [-1.05, -3], [-1.5, -1], [-0.95, 0.6], [-0.7, 2], [-1, 3]],
  [[2.6, -7], [2.4, -3.6], [1.6, -2.2], [1.9, -1.1], [1.4, 0.2], [1.6, 3]],
].map(p => catmull(p as Pt[], false, 10))

const GRID = 0.85
const GRID_X = Array.from({ length: 17 }, (_, i) => (i - 8) * GRID)
const GRID_Y = Array.from({ length: 14 }, (_, i) => (i - 10) * GRID)
const MINOR_CELLS: Pt[] = [[-2, -1], [1, 1], [-1, -4], [2, -2]]

const ROUTE_CORNERS: Pt[] = [[0.62, -8], [0.62, -0.55], [0.28, -0.55], [0.28, 0], [0.05, 0]]
const ROUTE = elbowPts(ROUTE_CORNERS, 0.07)

const NODES = [
  { deg: -150, dist: 0.8, z: 0.42, label: 'BAS', sub: '14-42' },
  { deg: -70, dist: 1.05, z: 0.6, label: 'LZ KESTREL', sub: '34 32 00' },
  { deg: 165, dist: 0.62, z: 0.34, label: 'CCP 2', sub: '00:59:51' },
  { deg: 28, dist: 0.74, z: 0.5, label: 'AXP 3', sub: 'CAT-B' },
  { deg: 108, dist: 0.88, z: 0.38, label: 'TMC', sub: 'ETA 12' },
].map(n => {
  const t = (n.deg * Math.PI) / 180
  return { ...n, g: [Math.cos(t) * n.dist, Math.sin(t) * n.dist] as Pt }
})

const BLOCKS = (() => {
  const rand = mulberry32(0xb10c)
  const out: { x: number; y: number; a: number; b: number; h: number }[] = []
  let guard = 0
  while (out.length < 22 && guard++ < 600) {
    const x = (rand() - 0.5) * 6.4, y = -5 + rand() * 6.8
    const a = 0.1 + rand() * 0.16, b = 0.1 + rand() * 0.2, h = 0.06 + rand() * rand() * 0.55
    const c: Pt = [x, y]
    const reach = Math.hypot(a, b)
    if (Math.hypot(x, y) < 1.25 + reach) continue
    let clear = true
    for (let i = 1; i < ROUTE_CORNERS.length && clear; i++) if (distToSeg(c, ROUTE_CORNERS[i - 1], ROUTE_CORNERS[i]) < reach + 0.12) clear = false
    for (const n of NODES) if (Math.hypot(x - n.g[0], y - n.g[1]) < reach + 0.25) clear = false
    for (const o of out) if (Math.abs(o.x - x) < o.a + a + 0.08 && Math.abs(o.y - y) < o.b + b + 0.08) clear = false
    if (clear) out.push({ x, y, a, b, h })
  }
  return out
})()

const FOCUS = {
  right: { x: 0.5, y: 0.52 },
  bottom: { x: 0.6, y: 0.15 },
}

const FADES = {
  right: 'linear-gradient(to right, #000 55%, transparent)',
  bottom: 'linear-gradient(to bottom, #000 45%, transparent)',
}

const FOG = [
  { id: 'a', tone: 'wisp', opacity: 0.18, blobs: [[60, 120, 120, 26], [250, 95, 150, 22], [400, 150, 110, 24]] },
  { id: 'b', tone: 'bank', opacity: 0.45, blobs: [[20, 250, 140, 34], [200, 285, 170, 30], [380, 240, 130, 36]] },
  { id: 'c', tone: 'bank', opacity: 0.8, blobs: [[100, 380, 200, 48], [330, 370, 190, 44]] },
] as const

function Fog({ bankClassName }: { bankClassName: string }) {
  const uid = useId().replace(/:/g, '')
  return (
    <>
      {FOG.map(layer => (
        <svg key={layer.id}
          className={`absolute top-0 -left-[10%] w-[120%] h-full ${layer.tone === 'bank' ? bankClassName : 'text-themeblue1'}`}
          viewBox="-40 0 480 400" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id={`${uid}-${layer.id}`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="18" />
            </filter>
          </defs>
          <g filter={`url(#${uid}-${layer.id})`} fill="currentColor" fillOpacity={layer.opacity}>
            {layer.blobs.map(([cx, cy, rx, ry], i) => <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} />)}
          </g>
        </svg>
      ))}
    </>
  )
}

function useSize<T extends Element>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setSize({ w: r.width, h: r.height })
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

function camera(fx: number, fy: number, R: number) {
  const cy = Math.cos(YAW), sy = Math.sin(YAW), ct = Math.cos(TILT), st = Math.sin(TILT)
  const depth = (gx: number, gy: number, z = 0) => (gx * sy + gy * cy) * st + z * ct
  const proj = (gx: number, gy: number, z = 0): P3 | null => {
    const x = gx * cy - gy * sy, y = gx * sy + gy * cy
    const zc = y * st + z * ct
    if (zc > CAM * NEAR) return null
    const s = CAM / (CAM - zc)
    return [fx + x * R * s, fy + (y * ct - z * st) * R * s, s]
  }
  const path = (pts: Pt[], closed = false, z = 0) => {
    let d = '', pen = false
    for (const [gx, gy] of pts) {
      const p = proj(gx, gy, z)
      if (!p) { pen = false; continue }
      d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
      pen = true
    }
    return closed && d ? d + 'Z' : d
  }
  const line = (a: Pt, b: Pt) => path(densify([a, b], 0.5))
  const ring = (r: number, n = 96, cx = 0, cy = 0) => path(Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as Pt
  }), true)
  return { proj, path, line, ring, depth }
}

function Hud({ w, h, focus, quiet }: { w: number; h: number; focus: { x: number; y: number }; quiet: boolean }) {
  const uid = useId().replace(/:/g, '')
  const fx = w * focus.x, fy = h * focus.y
  const R = Math.min(w, h) * 0.4
  const cam = camera(fx, fy, R)
  const core = 0.06

  const lattice: P3[] = []
  for (let gx = -3.2; gx <= 3.2; gx += 0.17) {
    for (let gy = -4.5; gy <= 2.6; gy += 0.17) {
      const p = cam.proj(gx, gy)
      if (p && p[0] > -4 && p[0] < w + 4 && p[1] > -4 && p[1] < h + 4) lattice.push(p)
    }
  }

  const ticks = Array.from({ length: 36 }, (_, i) => i * 10)
  const tickR = 0.6

  const blocks = [...BLOCKS].sort((p, q) => cam.depth(p.x, p.y) - cam.depth(q.x, q.y))
  const pins = [...NODES].sort((p, q) => cam.depth(p.g[0], p.g[1]) - cam.depth(q.g[0], q.g[1]))

  const label = (gx: number, gy: number, text: string, key: string) => {
    const p = cam.proj(gx, gy)
    if (quiet || !p || p[2] < 0.6) return null
    return <text key={key} x={p[0]} y={p[1]} fontSize={Math.min(9, 7.5 * p[2])}>{text}</text>
  }

  const beamTop = cam.proj(0, 0, 0.72)
  const beamBase = cam.proj(0, 0)

  return (
    <svg className="absolute inset-0 w-full h-full text-themeblue3 dark:text-themeblue1" width={w} height={h}
      fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={`${uid}-far`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0} />
          <stop offset={Math.max(0.05, focus.y - 0.3)} stopColor="#fff" stopOpacity={0.35} />
          <stop offset={focus.y} stopColor="#fff" stopOpacity={1} />
        </linearGradient>
        <mask id={`${uid}-depth`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}>
          <rect width={w} height={h} fill={`url(#${uid}-far)`} />
        </mask>
        <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      <g mask={`url(#${uid}-depth)`}>
        <g fill="currentColor" stroke="none" fillOpacity={0.14}>
          {lattice.map(([x, y, s], i) => <circle key={i} cx={x} cy={y} r={0.75 * s} />)}
        </g>

        <g strokeWidth={1} strokeOpacity={0.14}>
          {GRID_X.map(x => <path key={`gx${x}`} d={cam.line([x, GRID_Y[0]], [x, GRID_Y[GRID_Y.length - 1]])} />)}
          {GRID_Y.map(y => <path key={`gy${y}`} d={cam.line([GRID_X[0], y], [GRID_X[GRID_X.length - 1], y])} />)}
        </g>
        <g strokeWidth={1} strokeOpacity={0.07}>
          {MINOR_CELLS.map(([c, r]) => {
            const x0 = c * GRID, y0 = r * GRID, m = GRID / 2
            return (
              <g key={`${c}:${r}`}>
                <path d={cam.line([x0 + m, y0], [x0 + m, y0 + GRID])} />
                <path d={cam.line([x0, y0 + m], [x0 + GRID, y0 + m])} />
              </g>
            )
          })}
        </g>
        <g fill="currentColor" stroke="none" fillOpacity={0.4} style={{ fontFamily: MONO, letterSpacing: '0.12em' }}>
          {[-2, -1, 1, 2].map(i => label(i * GRID + 0.04, 2 * GRID - 0.06, `${22 + i}`, `e${i}`))}
          {[-3, -2, -1, 1].map(i => label(-3 * GRID + 0.04, i * GRID - 0.05, `0${6 - i}`.slice(-2), `n${i}`))}
        </g>

        <g strokeWidth={1} strokeOpacity={0.09}>
          {CONTOURS.filter(c => c.k % 5).map((c, i) => <path key={i} d={cam.path(c.pts, true)} />)}
        </g>
        <g strokeWidth={1.3} strokeOpacity={0.22}>
          {CONTOURS.filter(c => !(c.k % 5)).map((c, i) => <path key={i} d={cam.path(c.pts, true)} />)}
        </g>
        <g strokeWidth={1} strokeOpacity={0.2}>
          {SINKS.map((c, i) => <path key={i} d={cam.path(c.pts, true)} />)}
          <path d={HACHURES.map(s => cam.path(s)).join('')} />
        </g>
        <g fill="currentColor" stroke="none" fillOpacity={0.4} style={{ fontFamily: MONO, letterSpacing: '0.1em' }}>
          {PEAKS.map((pk, i) => label(pk.x - 0.05, pk.y + 0.03, `× ${pk.h}`, `h${i}`))}
        </g>
        <g strokeWidth={1.4} strokeOpacity={0.18}>
          {ROADS.map((r, i) => <path key={i} d={cam.path(r)} />)}
        </g>
      </g>

      <g strokeWidth={1}>
        <path d={cam.line([-1.15, 0], [1.15, 0])} strokeOpacity={0.1} />
        <path d={cam.line([0, -1.15], [0, 1.15])} strokeOpacity={0.1} />
        <path d={cam.ring(0.34)} strokeOpacity={0.16} />
        <path d={cam.ring(tickR)} strokeOpacity={0.24} />
        <path d={cam.ring(0.86)} strokeOpacity={0.12} />
        <path d={cam.ring(1)} strokeOpacity={0.26} strokeDasharray="1 7" strokeWidth={1.5} />
        <path d={cam.path(Array.from({ length: 24 }, (_, i) => {
          const t = -2.2 + (0.8 * i) / 23
          return [Math.cos(t), Math.sin(t)] as Pt
        }))} strokeOpacity={0.55} strokeWidth={1.5} />
        {ticks.map(a => {
          const t = (a * Math.PI) / 180, major = a % 30 === 0
          const r2 = tickR + (major ? 0.045 : 0.022)
          return <path key={a} d={cam.path([[tickR * Math.cos(t), tickR * Math.sin(t)], [r2 * Math.cos(t), r2 * Math.sin(t)]])}
            strokeOpacity={major ? 0.45 : 0.22} />
        })}
        <g fill="currentColor" stroke="none" fillOpacity={0.45} style={{ fontFamily: MONO, letterSpacing: '0.1em' }} textAnchor="middle">
          {label(0, -tickR - 0.09, '000', 'b0')}
          {label(tickR + 0.12, 0.02, '090', 'b1')}
          {label(0, tickR + 0.13, '180', 'b2')}
          {label(-tickR - 0.12, 0.02, '270', 'b3')}
        </g>
      </g>

      <g strokeWidth={1} strokeOpacity={0.34} strokeDasharray="3 3">
        {NODES.map((n, i) => {
          const [nx, ny] = n.g
          const side = nx < 0 ? -1 : 1
          const ey = ny * 0.12, mx = nx * 0.45
          const ex = side * Math.sqrt(Math.max(core * core * 4 - ey * ey, 0))
          return <path key={i} d={cam.path(densify(elbowPts([[nx, ny], [mx, ny], [mx, ey], [ex, ey]], 0.04), 0.1))} />
        })}
      </g>

      <g className={ACCENT}>
        <path d={cam.path(densify(ROUTE, 0.2))} strokeWidth={6} strokeOpacity={0.35} filter={`url(#${uid}-glow)`} />
        <path d={cam.path(densify(ROUTE, 0.2))} strokeWidth={1.75} strokeOpacity={0.95} />
        <path d={cam.ring(core * 1.6, 64)} strokeOpacity={0.85} />
        <path d={cam.ring(core * 2.6, 64)} strokeOpacity={0.55} strokeDasharray="2 3" />
        <path d={cam.ring(core * 4, 64)} strokeOpacity={0.25} />
        <path d={cam.ring(core * 0.8, 32)} fill="currentColor" fillOpacity={0.4} stroke="none" filter={`url(#${uid}-glow)`} />
        <path d={cam.ring(core * 0.55, 32)} fill="currentColor" stroke="none" />
      </g>

      {blocks.map((b, i) => {
        const corners: Pt[] = [[b.x - b.a, b.y - b.b], [b.x + b.a, b.y - b.b], [b.x + b.a, b.y + b.b], [b.x - b.a, b.y + b.b]]
        const sides = [0, 1, 2, 3].map(k => [corners[k], corners[(k + 1) % 4]] as [Pt, Pt])
          .sort((p, q) => cam.depth((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2) - cam.depth((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2))
        const quad = (pts: (P3 | null)[]) => pts.every(Boolean) ? 'M' + (pts as P3[]).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L') + 'Z' : ''
        return (
          <g key={i} strokeWidth={1} className={PANE_FILL}>
            {sides.map(([a, c], k) => (
              <path key={k} strokeOpacity={0.28}
                d={quad([cam.proj(a[0], a[1]), cam.proj(c[0], c[1]), cam.proj(c[0], c[1], b.h), cam.proj(a[0], a[1], b.h)])} />
            ))}
            <path strokeOpacity={0.38} d={quad(corners.map(([x, y]) => cam.proj(x, y, b.h)))} />
          </g>
        )
      })}

      {pins.map((n, i) => {
        const base = cam.proj(n.g[0], n.g[1]), top = cam.proj(n.g[0], n.g[1], n.z)
        if (!base || !top) return null
        const side = n.g[0] < 0 ? -1 : 1
        const [tx, ty] = top
        return (
          <g key={i}>
            <path d={cam.ring(0.04, 32, n.g[0], n.g[1])} strokeOpacity={0.6} />
            <path d={cam.ring(0.075, 32, n.g[0], n.g[1])} strokeOpacity={0.25} strokeDasharray="2 3" />
            <circle cx={base[0]} cy={base[1]} r={1.75 * base[2]} fill="currentColor" stroke="none" fillOpacity={0.7} />
            <line x1={base[0]} y1={base[1]} x2={tx} y2={ty + 10} strokeOpacity={0.5} />
            <circle cx={tx} cy={ty} r={10} strokeOpacity={0.75} className={PANE_FILL} />
            <circle cx={tx} cy={ty} r={2.25} fill="currentColor" stroke="none" fillOpacity={0.85} />
            {!quiet && (
              <g fill="currentColor" stroke="none" style={{ fontFamily: MONO, letterSpacing: '0.12em' }} textAnchor={side < 0 ? 'end' : 'start'}>
                <text x={tx + side * 16} y={ty - 1} fontSize={8.5} fillOpacity={0.75} fontWeight={600}>{n.label}</text>
                <text x={tx + side * 16} y={ty + 9} fontSize={7.5} fillOpacity={0.45}>{n.sub}</text>
              </g>
            )}
          </g>
        )
      })}

      {beamTop && beamBase && (
        <g>
          <line x1={beamBase[0]} y1={beamBase[1]} x2={beamTop[0]} y2={beamTop[1]} className={ACCENT} strokeOpacity={0.3} strokeWidth={5} filter={`url(#${uid}-glow)`} />
          <line x1={beamBase[0]} y1={beamBase[1]} x2={beamTop[0]} y2={beamTop[1] + 7} className={ACCENT} strokeOpacity={0.8} strokeWidth={1.25} />
          <path d={`M${beamTop[0]},${beamTop[1] - 7}L${beamTop[0] + 7},${beamTop[1]}L${beamTop[0]},${beamTop[1] + 7}L${beamTop[0] - 7},${beamTop[1]}Z`}
            strokeWidth={1.25} className={`${PANE_FILL} ${ACCENT}`} />
          <circle cx={beamTop[0]} cy={beamTop[1]} r={2.25} fill="currentColor" stroke="none" className={ACCENT} />
          {!quiet && <g fill="currentColor" stroke="none" style={{ fontFamily: MONO, letterSpacing: '0.12em' }}>
            <text x={beamTop[0] + 14} y={beamTop[1] - 1} fontSize={8.5} fillOpacity={0.8} fontWeight={600}>18S UJ 22830 06510</text>
            <text x={beamTop[0] + 14} y={beamTop[1] + 9} fontSize={7.5} fillOpacity={0.45}>MEDEVAC · 9-LINE</text>
          </g>}
        </g>
      )}
    </svg>
  )
}

export const LoginArt = memo(function LoginArt({ className = '', fade = 'right', fog = false, fogClassName = 'text-themewhite2 dark:text-themewhite' }: {
  className?: string
  fade?: keyof typeof FADES
  fog?: boolean
  fogClassName?: string
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return (
    <div className={className} aria-hidden="true"
      style={{ maskImage: FADES[fade], WebkitMaskImage: FADES[fade] }}>
      <div ref={ref} className="absolute inset-0">
        {w > 0 && <Hud w={w} h={h} focus={FOCUS[fade]} quiet={fade === 'bottom'} />}
      </div>
      {fog && <div className="absolute inset-0 overflow-hidden"><Fog bankClassName={fogClassName} /></div>}
    </div>
  )
})