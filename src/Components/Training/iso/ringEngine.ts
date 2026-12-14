import { DIAL_INNER, DIAL_R, DIAL_START, PLATE, SELF_LEVEL, type SceneLevel } from './echelonScene'
import type {
  IsoDial,
  IsoDialSeg,
  IsoDialTick,
  IsoRing,
  IsoRingPlan,
  IsoTone,
} from './ringTypes'

const NS = 'http://www.w3.org/2000/svg'
const TAU = Math.PI * 2
const CX = Math.cos(Math.PI / 6)
const SY = 0.5
const FRAME_W = 480
const FRAME_H = 330
const LEVEL_GAP = 150
const SLAB = 6
const SW = 0.9
const SEG_W = 4.4
const SEG_W_ON = 5.4
const HUB_W = 2.4
const KID_W = 3
const LANE_STEP = 0.2
const LO = 0.2
const MID = 0.42
const T_NAME = 700
const T_DATA = 400
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const INK = 'var(--color-primary)'
const DIM = 'var(--color-tertiary)'
const SEL = 'var(--color-themeblue2)'
const HOT = 'var(--color-themeyellow)'
const PLATE_FILL = 'var(--color-themewhite)'

export interface RingInput {
  levels: SceneLevel[]
  level: number
  explode: boolean
  dials: IsoDial[]
  ringPlan: IsoRingPlan | null
  selectedRingKey: string | null
  intensity: number
  tilt: number
  shown: boolean
  anchorY: number
}

export interface RingHandlers {
  onRing: (key: string) => void
  onLevel: (level: number) => void
  onBackdrop: () => void
  onRead: (text: string) => void
}

export interface RingEngine {
  sync: (input: RingInput) => void
  tap: (x: number, y: number) => void
  key: (e: KeyboardEvent) => void
  destroy: () => void
}

interface Spring {
  x: number
  v: number
  t: number
}

type LiftKind = 'seg' | 'kid' | 'lane'

interface Owner {
  kind: LiftKind
  key: string
  dial: IsoDial | null
  seg: IsoDialSeg | null
  tick: IsoDialTick | null
  ring: IsoRing | null
}

interface LiftNode {
  key: string
  g: SVGGElement
  ticks: SVGGElement | null
  ghost: Element | null
}

interface LevelNode {
  index: number
  root: SVGGElement
  sides: SVGPathElement[]
  plate: Element | null
  plane: SVGGElement
  lifts: LiftNode[]
  dyn: SVGGElement
}

type Pt = [number, number]

const spring = (x: number): Spring => ({ x, v: 0, t: x })
const f = (n: number) => n.toFixed(1)
const f2 = (n: number) => n.toFixed(2)
const f4 = (n: number) => n.toFixed(4)
const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const sk = (c: string, op = 1) => `stroke:${c}${op < 1 ? `;stroke-opacity:${op}` : ''}`
const toneCol = (tone: IsoTone, on: boolean) => (on ? SEL : tone === 'hot' ? HOT : tone === 'dim' ? DIM : INK)
const isHub = (d: IsoDial) => d.level === SELF_LEVEL

function worldArc(cx: number, cy: number, r: number, a0: number, a1: number, steps: number): string {
  const n = Math.max(2, steps)
  let d = ''
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    d += `${i ? 'L' : 'M'}${f2(cx + Math.cos(a) * r)},${f2(cy + Math.sin(a) * r)}`
  }
  return d
}

function ownerOf(input: RingInput): Owner | null {
  const key = input.selectedRingKey
  if (!key) return null
  for (const d of input.dials) {
    const hub = isHub(d)
    if (!hub && d.key === key) return { kind: 'kid', key: d.key, dial: d, seg: null, tick: null, ring: null }
    for (const s of d.segs) {
      const tick = s.ticks.find(t => t.key === key) ?? null
      if (hub && (s.key === key || tick)) return { kind: 'seg', key: s.key, dial: d, seg: s, tick, ring: null }
      if (!hub && tick) return { kind: 'kid', key: d.key, dial: d, seg: s, tick, ring: null }
    }
  }
  const ring = input.ringPlan?.rings.find(r => r.key === key) ?? null
  return ring ? { kind: 'lane', key: ring.key, dial: null, seg: null, tick: null, ring } : null
}

function sameInput(a: RingInput, b: RingInput): boolean {
  return a.levels === b.levels
    && a.level === b.level
    && a.explode === b.explode
    && a.dials === b.dials
    && a.ringPlan === b.ringPlan
    && a.selectedRingKey === b.selectedRingKey
    && a.tilt === b.tilt
    && a.shown === b.shown
    && a.anchorY === b.anchorY
    && a.intensity === b.intensity
}

export function createRingEngine(host: HTMLElement, svg: SVGSVGElement, handlers: RingHandlers): RingEngine {
  let input: RingInput | null = null
  let owner: Owner | null = null
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const draw = spring(0)
  draw.t = 1
  const explode = spring(0)
  const camS = spring(1)
  const camZ = spring(0)
  const tilt = spring(1)
  let B = { c: Math.SQRT1_2, s: Math.SQRT1_2, sx: CX * Math.SQRT2, sy: SY * Math.SQRT2, zf: 1 }
  const vis = new Map<number, Spring>()
  const lifts = new Map<string, Spring>()
  const liftKind = new Map<string, LiftKind>()
  const view = { w: 500, h: 400, k: 1, fs: 1, sized: false }
  let snapped = false
  let dirty = true
  let raf = 0
  let last = 0
  let lastRead = ''
  let nodes: LevelNode[] = []

  const style = document.createElementNS(NS, 'style')
  style.textContent = `.hl-t{paint-order:stroke;stroke:${PLATE_FILL};stroke-width:3px;stroke-linejoin:round;font-family:${MONO}}`
  const root = document.createElementNS(NS, 'g')
  const stat = document.createElementNS(NS, 'g')
  const over = document.createElementNS(NS, 'g')
  root.append(stat, over)
  svg.append(style, root)

  const k01 = () => clamp01(input?.intensity ?? 0.5)
  const liftH = () => 16 + 30 * k01()
  const kidLiftH = () => 26 + 34 * k01()
  const pillarH = () => 18 + 34 * k01()
  const heightOf = (kind: LiftKind) => (kind === 'kid' ? kidLiftH() : liftH())
  const liftOf = (key: string) => {
    let s = lifts.get(key)
    if (!s) { s = spring(0); lifts.set(key, s) }
    return s
  }
  const liftAt = (key: string) => lifts.get(key)?.x ?? 0
  const anchor = () => Math.max(0.2, Math.min(0.8, input?.anchorY ?? 0.5))
  const zOf = (index: number) => index * LEVEL_GAP * explode.x
  const px = (u: number) => f2(u * view.k)
  const basis = () => {
    const t = tilt.x
    const th = (Math.PI / 4) * t
    const sx = CX * Math.SQRT2
    return { c: Math.cos(th), s: Math.sin(th), sx, sy: sx + (SY * Math.SQRT2 - sx) * t, zf: t }
  }
  const P = (x: number, y: number, z: number): Pt => [
    view.w / 2 + camS.x * B.sx * (x * B.c - y * B.s),
    view.h * anchor() + camS.x * (B.sy * (x * B.s + y * B.c) - (z - camZ.x) * B.zf),
  ]
  const pt = (p: Pt) => `${f(p[0])},${f(p[1])}`
  const M = (z: number) => {
    const s = camS.x
    return `matrix(${f4(s * B.sx * B.c)},${f4(s * B.sy * B.s)},${f4(-s * B.sx * B.s)},${f4(s * B.sy * B.c)},${f2(view.w / 2)},${f2(view.h * anchor() - (z - camZ.x) * s * B.zf)})`
  }
  const bounds = () => ({ l: 0, r: view.w, t: 0, b: view.h })

  const txt = (
    x: number,
    y: number,
    body: string,
    o: { anchor?: string; size: number; weight: number; ls?: number; color?: string },
  ) =>
    `<text class="hl-t" x="${f(x)}" y="${f(y)}" text-anchor="${o.anchor ?? 'start'}" font-size="${f2(o.size * view.fs)}" font-weight="${o.weight}" letter-spacing="${o.ls ?? 1}" style="fill:${o.color ?? INK}">${esc(body)}</text>`

  const wline = (d: string, color: string, op: number, width: number, extra = '') =>
    `<path d="${d}" fill="none" style="${sk(color, op)}" stroke-width="${px(width)}" vector-effect="non-scaling-stroke" pointer-events="none"${extra}/>`

  const whit = (d: string, width: number) =>
    `<path d="${d}" fill="none" style="stroke:transparent" stroke-width="${px(width)}" vector-effect="non-scaling-stroke" pointer-events="stroke"/>`

  const wtick = (cx: number, cy: number, r: number, t: IsoDialTick, len: number) => {
    const a = `${f2(cx + Math.cos(t.at) * (r - len))},${f2(cy + Math.sin(t.at) * (r - len))}`
    const b = `${f2(cx + Math.cos(t.at) * (r + len))},${f2(cy + Math.sin(t.at) * (r + len))}`
    const dash = t.tone === 'dim' ? ` stroke-dasharray="${px(1.5)} ${px(2)}"` : ''
    return wline(`M${a}L${b}`, toneCol(t.tone, false), 1, SW * 1.6, ` stroke-linecap="round"${dash}`)
  }

  const ghost = (key: string, d: string) =>
    wline(d, DIM, MID, SW, ` stroke-dasharray="${px(2)} ${px(3)}" data-ghost="${esc(key)}" opacity="0"`)

  function hubStatic(d: IsoDial, active: boolean, dv: number, plane: string[], lifted: string[]) {
    const R = d.r
    const RI = R * DIAL_INNER
    plane.push(wline(worldArc(d.cx, d.cy, RI, 0, TAU, 72), DIM, LO, SW * HUB_W))
    if (d.v * dv > 0.002) {
      plane.push(wline(worldArc(d.cx, d.cy, RI, DIAL_START, DIAL_START + TAU * d.v * dv, 72), INK, 1, SW * HUB_W, ' stroke-linecap="round"'))
    }
    const own = owner?.kind === 'seg' && owner.dial === d ? owner.seg : null
    const segs = [...d.segs].sort((a, b) => (a === own ? 1 : 0) - (b === own ? 1 : 0))
    for (const s of segs) {
      const on = s === own
      const fade = own && !on ? 0.45 : 1
      const w = SW * (on ? SEG_W_ON : SEG_W)
      liftKind.set(s.key, 'seg')
      plane.push(ghost(s.key, worldArc(d.cx, d.cy, R, s.a0, s.a1, 48)))
      const body: string[] = [wline(worldArc(d.cx, d.cy, R, s.a0, s.a1, 48), DIM, LO, w)]
      if (s.v * dv > 0.002) {
        body.push(wline(worldArc(d.cx, d.cy, R, s.a0, s.a0 + (s.a1 - s.a0) * s.v * dv, 48), on ? SEL : INK, 1, w))
      }
      const hit = active && !s.inert
      if (hit) body.push(whit(worldArc(d.cx, d.cy, R, s.a0, s.a1, 32), 22))
      const ticks = active ? s.ticks.map(t => wtick(d.cx, d.cy, R, t, R * 0.07)).join('') : ''
      lifted.push(`<g data-lift="${esc(s.key)}"${hit ? ` data-ring="${esc(s.key)}"` : ''} opacity="${fade}">${body.join('')}<g data-ticks>${ticks}</g></g>`)
    }
  }

  function kidStatic(d: IsoDial, active: boolean, dv: number, plane: string[], lifted: string[]) {
    const on = owner?.kind === 'kid' && owner.dial === d
    const fade = owner?.kind === 'kid' && !on ? 0.5 : 1
    const w = SW * KID_W
    liftKind.set(d.key, 'kid')
    plane.push(ghost(d.key, worldArc(d.cx, d.cy, d.r, 0, TAU, 48)))
    const body: string[] = [
      `<path d="${worldArc(d.cx, d.cy, d.r, 0, TAU, 48)}Z" style="fill:${PLATE_FILL};${sk(DIM, LO)}" stroke-width="${px(w)}" vector-effect="non-scaling-stroke"/>`,
    ]
    if (d.v * dv > 0.002) {
      body.push(wline(worldArc(d.cx, d.cy, d.r, DIAL_START, DIAL_START + TAU * d.v * dv, 40), on ? SEL : INK, 1, w, ' stroke-linecap="round"'))
    }
    const ticks = active ? d.segs.flatMap(s => s.ticks).map(t => wtick(d.cx, d.cy, d.r, t, d.r * 0.14)).join('') : ''
    lifted.push(`<g data-lift="${esc(d.key)}"${active ? ` data-ring="${esc(d.key)}"` : ''} opacity="${fade}">${body.join('')}<g data-ticks>${ticks}</g></g>`)
  }

  function laneStatic(plan: IsoRingPlan, active: boolean, dv: number, plane: string[], lifted: string[]) {
    const own = owner?.kind === 'lane' ? owner.ring : null
    const rows: { on: boolean; html: string }[] = []
    plan.rings.forEach((ring, i) => {
      const r = DIAL_R * (1 - i * LANE_STEP)
      if (r <= 8) return
      const on = ring === own
      const fade = own && !on ? 0.45 : 1
      const w = SW * (on ? SEG_W_ON : SEG_W)
      liftKind.set(ring.key, 'lane')
      plane.push(ghost(ring.key, worldArc(0, 0, r, 0, TAU, 72)))
      const body: string[] = [wline(worldArc(0, 0, r, 0, TAU, 72), DIM, LO, w)]
      if (ring.v * dv > 0.002) {
        body.push(wline(worldArc(0, 0, r, DIAL_START, DIAL_START + TAU * ring.v * dv, 72), toneCol(ring.tone, on), 1, w, ' stroke-linecap="round"'))
      }
      if (active) body.push(whit(worldArc(0, 0, r, 0, TAU, 48), 22))
      rows.push({ on, html: `<g data-lift="${esc(ring.key)}"${active ? ` data-ring="${esc(ring.key)}"` : ''} opacity="${fade}">${body.join('')}</g>` })
    })
    rows.sort((a, b) => (a.on ? 1 : 0) - (b.on ? 1 : 0))
    for (const row of rows) lifted.push(row.html)
  }

  function buildStatic() {
    if (!input) return
    const { levels, level, dials, ringPlan } = input
    const dv = draw.x
    const order = [...levels].sort((a, b) => (a.index === level ? 1 : 0) - (b.index === level ? 1 : 0) || a.index - b.index)
    const ownDial = owner?.dial ?? null
    const html: string[] = []
    for (const lv of order) {
      const active = lv.index === level
      const plane: string[] = [
        `<rect x="${-PLATE}" y="${-PLATE}" width="${2 * PLATE}" height="${2 * PLATE}" style="fill:${PLATE_FILL};${sk(DIM, active ? 1 : MID)}" stroke-width="${px(SW)}" stroke-linejoin="round" vector-effect="non-scaling-stroke" data-plate${active ? '' : ` data-level="${lv.index}"`}/>`,
      ]
      const lifted: string[] = []
      const own = dials.filter(d => d.level === lv.index).sort((a, b) => (a === ownDial ? 1 : 0) - (b === ownDial ? 1 : 0))
      for (const d of own) {
        if (isHub(d)) hubStatic(d, active, dv, plane, lifted)
        else kidStatic(d, active, dv, plane, lifted)
      }
      if (ringPlan && ringPlan.rings.length > 0 && lv.index === SELF_LEVEL) laneStatic(ringPlan, active, dv, plane, lifted)
      const side = `style="fill:${PLATE_FILL};${sk(DIM, MID)}" stroke-width="${SW}" stroke-linejoin="round"`
      html.push(`<g data-lv="${lv.index}"><path data-side="0" ${side}/><path data-side="1" ${side}/><g data-plane>${plane.join('')}</g>${lifted.join('')}<g data-dyn></g></g>`)
    }
    stat.innerHTML = html.join('')
    nodes = Array.from(stat.children).map(el => {
      const g = el as SVGGElement
      const plane = g.querySelector(':scope > [data-plane]') as SVGGElement
      return {
        index: Number(g.getAttribute('data-lv')),
        root: g,
        sides: Array.from(g.querySelectorAll<SVGPathElement>(':scope > [data-side]')),
        plate: plane.querySelector('[data-plate]'),
        plane,
        lifts: Array.from(g.querySelectorAll<SVGGElement>(':scope > [data-lift]')).map(l => {
          const key = l.getAttribute('data-lift') ?? ''
          return {
            key,
            g: l,
            ticks: l.querySelector<SVGGElement>('[data-ticks]'),
            ghost: plane.querySelector(`[data-ghost="${CSS.escape(key)}"]`),
          }
        }),
        dyn: g.querySelector(':scope > [data-dyn]') as SVGGElement,
      }
    })
  }

  function connectors(cx: number, cy: number, r: number, angles: number[], z: number, zz: number): string {
    return angles.map(a => {
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      return `<path d="M${pt(P(x, y, z))}L${pt(P(x, y, zz))}" style="${sk(DIM, MID)}" stroke-width="${SW}" stroke-dasharray="2 3" pointer-events="none"/>`
    }).join('')
  }

  function pillar(cx: number, cy: number, r: number, t: IsoDialTick, z: number, h: number, hit: string, on: boolean) {
    const base = P(cx + Math.cos(t.at) * r, cy + Math.sin(t.at) * r, z)
    const top: Pt = [base[0], base[1] - h * camS.x * B.zf]
    const col = toneCol(t.tone, on)
    const hitPath = hit
      ? `<path data-ring="${esc(hit)}" d="M${pt(base)}L${f(top[0])},${f(top[1] - 4)}" style="stroke:transparent" stroke-width="12"/>`
      : ''
    return `<path d="M${pt(base)}L${pt(top)}" style="${sk(col)}" stroke-width="${SW * 1.6}" stroke-linecap="round" pointer-events="none"/>`
      + `<circle cx="${f(top[0])}" cy="${f(top[1])}" r="1.8" style="fill:${col}" pointer-events="none"/>${hitPath}`
  }

  function leader(cx: number, cy: number, r: number, ang: number, z: number, on: boolean, extra: number) {
    const e = P(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, z)
    const o = P(cx + Math.cos(ang) * (r + 1), cy + Math.sin(ang) * (r + 1), z)
    const len = Math.hypot(o[0] - e[0], o[1] - e[1]) || 1
    const nx = (o[0] - e[0]) / len
    const ny = (o[1] - e[1]) / len
    const off = (on ? 22 : 16) + extra
    const l: Pt = [e[0] + nx * off, e[1] + ny * off]
    const left = nx < -0.05
    const end: Pt = [l[0] + (left ? -6 : 6), l[1]]
    return { e, l, end, left, anchor: left ? 'end' : 'start', tx: end[0] + (left ? -3 : 3) }
  }

  function label(cx: number, cy: number, r: number, ang: number, z: number, on: boolean, name: string, data: string, hit: string, extra = 0) {
    const g = leader(cx, cy, r, ang, z, on, extra)
    return `<g${hit ? ` data-ring="${esc(hit)}"` : ' pointer-events="none"'}>`
      + `<path d="M${pt(g.e)}L${pt(g.l)}L${pt(g.end)}" fill="none" style="${sk(on ? SEL : DIM)}" stroke-width="${SW}"/>`
      + `<rect x="${f(g.left ? g.tx - 54 : g.tx - 2)}" y="${f(g.end[1] - 10)}" width="56" height="22" style="fill:transparent"/>`
      + txt(g.tx, g.end[1] - 1, name, { anchor: g.anchor, size: 8, weight: T_NAME, color: on ? SEL : INK })
      + txt(g.tx, g.end[1] + 9, data, { anchor: g.anchor, size: 7.5, weight: T_DATA, color: on ? SEL : INK })
      + `</g>`
  }

  function center(cx: number, cy: number, z: number, value: string, caption: string): string {
    const c = P(cx, cy, z)
    return `<g pointer-events="none">${txt(c[0], c[1] + 2, value, { anchor: 'middle', size: 18 * camS.x, weight: T_NAME, ls: 0 })}${txt(c[0], c[1] + 12, caption, { anchor: 'middle', size: 6, weight: T_DATA, ls: 1.4 })}</g>`
  }

  function hubDynamic(d: IsoDial, z: number, dyn: string[], ov: string[], pins: string[]) {
    const own = owner?.kind === 'seg' && owner.dial === d ? owner.seg : null
    for (const s of d.segs) {
      const lift = liftAt(s.key)
      const zz = z + lift
      const on = s === own
      const fade = own && !on ? 0.45 : 1
      if (lift > 0.5) dyn.push(`<g opacity="${fade}">${connectors(d.cx, d.cy, d.r, [s.a0, s.a1], z, zz)}</g>`)
      const g = Math.min(1, lift / liftH())
      if (g > 0.05) {
        const out: string[] = []
        for (const t of s.ticks) {
          const solOn = owner?.tick === t
          const p = pillar(d.cx, d.cy, d.r, t, zz, pillarH() * g, on && g > 0.6 ? t.key : '', solOn)
          out.push(p)
        }
        pins.push(`<g opacity="${fade}">${out.join('')}</g>`)
      }
      ov.push(label(d.cx, d.cy, d.r + 4, (s.a0 + s.a1) / 2, zz, on, s.name, `${s.label} · ${s.count}`, s.inert ? '' : s.key))
    }
    ov.push(center(d.cx, d.cy, z, d.center.value, d.center.caption))
  }

  function kidDynamic(d: IsoDial, z: number, dyn: string[], ov: string[], pins: string[]) {
    const on = owner?.kind === 'kid' && owner.dial === d
    const fade = owner?.kind === 'kid' && !on ? 0.5 : 1
    const lift = liftAt(d.key)
    const zz = z + lift
    const out: string[] = []
    if (lift > 0.5) dyn.push(`<g opacity="${fade}">${connectors(d.cx, d.cy, d.r, [DIAL_START + Math.PI / 4, DIAL_START + (3 * Math.PI) / 4], z, zz)}</g>`)
    const g = Math.min(1, lift / kidLiftH())
    if (g > 0.05) {
      for (const t of d.segs.flatMap(s => s.ticks)) {
        const solOn = owner?.tick === t
        const p = pillar(d.cx, d.cy, d.r, t, zz, pillarH() * g, on && g > 0.6 ? t.key : '', solOn)
        out.push(p)
      }
    }
    if (out.length) pins.push(`<g opacity="${fade}">${out.join('')}</g>`)
    const c = P(d.cx, d.cy, zz)
    const lp = P(d.cx, d.cy + d.r + 4, zz)
    const color = on ? SEL : INK
    ov.push(`<g data-ring="${esc(d.key)}">`
      + txt(c[0], c[1] + 3, d.label, { anchor: 'middle', size: 9, weight: T_NAME, ls: 0, color })
      + txt(lp[0], lp[1] + 12, d.name, { anchor: 'middle', size: 7, weight: T_NAME, ls: 1.2, color })
      + (d.asOf ? txt(lp[0], lp[1] + 21, `AS OF ${d.asOf.toUpperCase()}`, { anchor: 'middle', size: 6, weight: T_DATA }) : '')
      + `</g>`)
  }

  function laneDynamic(plan: IsoRingPlan, z: number, dyn: string[], ov: string[]) {
    const own = owner?.kind === 'lane' ? owner.ring : null
    plan.rings.forEach((ring, i) => {
      const r = DIAL_R * (1 - i * LANE_STEP)
      if (r <= 8) return
      const on = ring === own
      const lift = liftAt(ring.key)
      const zz = z + lift
      if (lift > 0.5) dyn.push(connectors(0, 0, r, [DIAL_START + Math.PI / 4, DIAL_START + (3 * Math.PI) / 4], z, zz))
      const ang = DIAL_START + TAU * clamp01(ring.v)
      const dot = P(Math.cos(ang) * r, Math.sin(ang) * r, zz)
      ov.push(`<circle cx="${f(dot[0])}" cy="${f(dot[1])}" r="${on ? 2.6 : 1.8}" style="fill:${toneCol(ring.tone, on)}" pointer-events="none"/>`)
      ov.push(label(0, 0, r, ang, zz, on, ring.name, on ? `${ring.label} · ${ring.caption}` : ring.label, ring.key, (plan.rings.length - 1 - i) * 4))
    })
    ov.push(center(0, 0, z, plan.center.value, plan.center.caption))
  }

  function bracket(lv: SceneLevel, z: number, active: boolean, opacity: number): string {
    const vb = bounds()
    const r = P(PLATE, -PLATE, z)
    const fr = P(PLATE, PLATE, z)
    const x = Math.min(Math.max(r[0], fr[0]) + 14, vb.r - 8)
    const r0 = Math.min(r[1], fr[1])
    const r1 = Math.max(r[1], fr[1])
    const my = (r0 + r1) / 2
    const color = active ? SEL : DIM
    return `<g data-label="${lv.index}" opacity="${opacity.toFixed(3)}">`
      + `<path d="M${f(x - 6)},${f(r0)}H${f(x)}V${f(r1)}H${f(x - 6)}" fill="none" style="${sk(color)}" stroke-width="${active ? SW * 1.6 : SW}"/>`
      + `<rect x="${f(x - 130)}" y="${f(my - 16)}" width="136" height="30" style="fill:transparent"/>`
      + txt(x - 10, my - 3, lv.name, { anchor: 'end', size: 8, weight: T_NAME, ls: 1.2, color: active ? SEL : INK })
      + txt(x - 10, my + 8, lv.caption, { anchor: 'end', size: 6.5, weight: T_DATA, ls: 1.1, color: active ? SEL : INK })
      + `</g>`
  }

  function frame() {
    if (!input || !view.sized) return
    if (dirty) { buildStatic(); dirty = false }
    B = basis()
    const flat = tilt.x.toFixed(3)
    const { level, levels, dials, ringPlan } = input
    const e = explode.x
    const overHtml: string[] = []
    for (const n of nodes) {
      const v = vis.get(n.index)?.x ?? 0
      if (v < 0.01) { n.root.style.display = 'none'; n.dyn.innerHTML = ''; continue }
      n.root.style.display = ''
      const active = n.index === level
      const alpha = v * (active ? 1 : 0.22 + 0.33 * e)
      n.root.setAttribute('opacity', alpha.toFixed(3))
      const z = zOf(n.index)
      const c = [P(-PLATE, -PLATE, z), P(PLATE, -PLATE, z), P(PLATE, PLATE, z), P(-PLATE, PLATE, z)]
      const b = [P(PLATE, -PLATE, z - SLAB), P(PLATE, PLATE, z - SLAB), P(-PLATE, PLATE, z - SLAB)]
      n.sides[0]?.setAttribute('d', `M${pt(c[1])}L${pt(c[2])}L${pt(b[1])}L${pt(b[0])}Z`)
      n.sides[1]?.setAttribute('d', `M${pt(c[2])}L${pt(c[3])}L${pt(b[2])}L${pt(b[1])}Z`)
      for (const side of n.sides) side.setAttribute('opacity', flat)
      n.plate?.setAttribute('opacity', flat)
      n.plane.setAttribute('transform', M(z))
      for (const l of n.lifts) {
        const s = liftAt(l.key)
        l.g.setAttribute('transform', M(z + s))
        l.ghost?.setAttribute('opacity', s > 0.5 ? '1' : '0')
        if (l.ticks) {
          const kind = liftKind.get(l.key) ?? 'seg'
          l.ticks.setAttribute('opacity', s / heightOf(kind) > 0.05 ? '0' : '1')
        }
      }
      const dyn: string[] = []
      const ov: string[] = []
      const pins: string[] = []
      if (active) {
        for (const d of dials) {
          if (d.level !== n.index) continue
          if (isHub(d)) hubDynamic(d, z, dyn, ov, pins)
          else kidDynamic(d, z, dyn, ov, pins)
        }
        if (ringPlan && ringPlan.rings.length > 0 && n.index === SELF_LEVEL) laneDynamic(ringPlan, z, dyn, ov)
      }
      n.dyn.innerHTML = dyn.join('')
      if (ov.length || pins.length) overHtml.push(`<g opacity="${alpha.toFixed(3)}">${ov.join('')}${pins.join('')}</g>`)
      const lv = levels.find(x => x.index === n.index)
      const bo = (active ? Math.max(e, v) : e * 0.6 * v) * tilt.x
      if (lv && bo > 0.01) overHtml.push(bracket(lv, z, active, bo))
    }
    over.innerHTML = overHtml.join('')
  }

  function advance(s: Spring, stiff: number, damp: number, eps: number, dt: number): boolean {
    if (reduce.matches) { s.x = s.t; s.v = 0; return false }
    s.v += (stiff * (s.t - s.x) - damp * s.v) * dt
    s.x += s.v * dt
    if (Math.abs(s.t - s.x) > eps || Math.abs(s.v) > eps) return true
    s.x = s.t
    s.v = 0
    return false
  }

  function step(now: number) {
    const dt = Math.min(0.034, (now - last) / 1000)
    last = now
    let moving = false
    const before = draw.x
    if (advance(draw, 40, 12, 0.0005, dt)) moving = true
    if (draw.x !== before) dirty = true
    if (advance(explode, 90, 17, 0.0005, dt)) moving = true
    if (advance(camS, 90, 17, 0.0005, dt)) moving = true
    if (advance(camZ, 90, 17, 0.01, dt)) moving = true
    if (advance(tilt, 90, 17, 0.0005, dt)) moving = true
    for (const s of vis.values()) if (advance(s, 190, 20, 0.0005, dt)) moving = true
    for (const s of lifts.values()) if (advance(s, 190, 20, 0.01, dt)) moving = true
    frame()
    raf = moving ? requestAnimationFrame(step) : 0
  }

  function kick() {
    if (raf) return
    last = performance.now()
    raf = requestAnimationFrame(step)
  }

  function read() {
    if (!input) return
    const o = owner
    let text = ''
    if (o?.tick) {
      text = `${o.tick.label} · ${o.tick.value} · ${o.seg && o.kind === 'seg' ? o.seg.name : o.dial?.name ?? ''}`
    } else if (o?.kind === 'seg' && o.seg) {
      text = `${o.seg.name} · ${o.seg.label} · ${o.seg.count} PERS`
    } else if (o?.kind === 'kid' && o.dial) {
      text = `${o.dial.name} · ${o.dial.label} · READ-ONLY`
    } else if (o?.kind === 'lane' && o.ring) {
      text = `${o.ring.name} · ${o.ring.label} · ${o.ring.caption}`
    } else {
      const cur = input
      const lv = cur.levels.find(l => l.index === cur.level)
      const hub = cur.dials.find(d => d.level === cur.level && isHub(d))
      const plan = cur.level === SELF_LEVEL ? cur.ringPlan : null
      const value = hub ? `${hub.center.value} ${hub.center.caption}` : plan ? `${plan.center.value} ${plan.center.caption}` : ''
      text = [lv?.name, value, lv?.caption, cur.explode && cur.levels.length > 1 ? 'STACKED' : ''].filter(Boolean).join(' · ')
    }
    if (text === lastRead) return
    lastRead = text
    handlers.onRead(text)
  }

  function scaleFor(gap: number): number {
    const frameW = view.w < 500 ? FRAME_W - 70 : FRAME_W
    return Math.min(1, view.w / frameW, Math.max(80, 2 * Math.min(anchor(), 1 - anchor()) * view.h - 16) / (FRAME_H + gap))
  }

  function retarget() {
    if (!input) return
    const { levels, level } = input
    const stacked = input.explode && levels.length > 1
    explode.t = stacked ? 1 : 0
    for (const lv of levels) {
      let s = vis.get(lv.index)
      if (!s) { s = spring(lv.index === level ? 1 : 0); vis.set(lv.index, s) }
      s.t = stacked || lv.index === level ? 1 : 0
    }
    const idx = levels.map(l => l.index)
    const lo = Math.min(0, ...idx)
    const hi = Math.max(0, ...idx)
    camS.t = scaleFor(stacked ? (hi - lo) * LEVEL_GAP : 0)
    camZ.t = stacked ? ((lo + hi) / 2) * LEVEL_GAP : 0
    tilt.t = clamp01(input.tilt)
    for (const s of lifts.values()) s.t = 0
    if (owner) liftOf(owner.key).t = heightOf(owner.kind)
    if (!snapped && view.sized) {
      snapped = true
      for (const c of [camS, camZ, explode, tilt]) { c.x = c.t; c.v = 0 }
    }
    read()
    kick()
  }

  const measure = () => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    view.w = w < 600 ? 360 : 500
    view.k = w / view.w
    view.h = h / view.k
    view.fs = view.w < 500 ? 1.18 : 1
    view.sized = true
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    root.setAttribute('transform', `scale(${f4(view.k)})`)
    dirty = true
    retarget()
    camS.x = camS.t
    camS.v = 0
  }
  const ro = new ResizeObserver(measure)
  ro.observe(host)
  const onReduce = () => kick()
  reduce.addEventListener('change', onReduce)

  function stops(): string[] {
    if (!input) return []
    const cur = input
    const out: string[] = []
    for (const d of cur.dials) {
      if (d.level !== cur.level) continue
      if (isHub(d)) out.push(...d.segs.filter(s => !s.inert).map(s => s.key))
      else out.push(d.key)
    }
    if (cur.ringPlan && cur.level === SELF_LEVEL) out.push(...cur.ringPlan.rings.map(r => r.key))
    return out
  }

  return {
    sync(next) {
      const prev = input
      if (prev && sameInput(prev, next)) return
      input = next
      if (prev && !prev.shown && next.shown && !reduce.matches) { draw.x = 0; draw.v = 0 }
      if (!prev
        || prev.dials !== next.dials
        || prev.ringPlan !== next.ringPlan
        || prev.levels !== next.levels
        || prev.level !== next.level
        || prev.shown !== next.shown
        || prev.selectedRingKey !== next.selectedRingKey) dirty = true
      owner = ownerOf(next)
      retarget()
    },
    tap(x, y) {
      const node = document.elementFromPoint(x, y)
      const hit = node && svg.contains(node) ? node.closest('[data-ring],[data-level],[data-label]') : null
      if (!hit || !svg.contains(hit)) { handlers.onBackdrop(); return }
      const ring = hit.getAttribute('data-ring')
      if (ring) { handlers.onRing(ring); return }
      const lv = hit.getAttribute('data-level')
      if (lv != null) { handlers.onLevel(Number(lv)); return }
      const lab = hit.getAttribute('data-label')
      if (lab != null && input?.explode) handlers.onLevel(Number(lab))
    },
    key(e) {
      if (!input) return
      const cur = input
      if (e.key === 'Escape') { handlers.onBackdrop(); return }
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        const sorted = [...cur.levels].sort((a, b) => b.index - a.index)
        if (sorted.length < 2) return
        e.preventDefault()
        const at = sorted.findIndex(l => l.index === cur.level)
        const next = sorted[Math.max(0, Math.min(sorted.length - 1, at + (e.key === 'PageUp' ? -1 : 1)))]
        if (next && next.index !== cur.level) handlers.onLevel(next.index)
        return
      }
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
      if (!dir) return
      const list = stops()
      if (list.length === 0) return
      e.preventDefault()
      const at = owner ? list.indexOf(owner.key) : -1
      const next = at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length
      handlers.onRing(list[next])
    },
    destroy() {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      ro.disconnect()
      reduce.removeEventListener('change', onReduce)
      root.remove()
      style.remove()
    },
  }
}
