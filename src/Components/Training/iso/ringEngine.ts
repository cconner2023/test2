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
const FLAT = CX * Math.SQRT2
const FEET = [DIAL_START + Math.PI / 4, DIAL_START + (3 * Math.PI) / 4]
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
const TICK = 0.07
const KID_TICK = 0.14
const LO = 0.2
const MID = 0.42
const T_NAME = 700
const T_DATA = 400
const MOVE_MS = 260
const DRAW_MS = 500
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
  flat: boolean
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

type LiftKind = 'seg' | 'kid' | 'lane'

interface Owner {
  kind: LiftKind
  key: string
  dial: IsoDial | null
  seg: IsoDialSeg | null
  tick: IsoDialTick | null
  ring: IsoRing | null
}

interface Pose {
  y: number
  o: number
}

type Pt = [number, number]

const f = (n: number) => n.toFixed(1)
const f2 = (n: number) => n.toFixed(2)
const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const sk = (c: string, op = 1) => `stroke:${c}${op < 1 ? `;stroke-opacity:${op}` : ''}`
const toneCol = (tone: IsoTone, on: boolean) => (on ? SEL : tone === 'hot' ? HOT : tone === 'dim' ? DIM : INK)
const isHub = (d: IsoDial) => d.level === SELF_LEVEL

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
    && a.flat === b.flat
    && a.shown === b.shown
    && a.anchorY === b.anchorY
    && a.intensity === b.intensity
}

export function createRingEngine(host: HTMLElement, svg: SVGSVGElement, handlers: RingHandlers): RingEngine {
  let input: RingInput | null = null
  let owner: Owner | null = null
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const view = { w: 500, h: 400, fs: 1, sized: false }
  let scale = 1
  let drawAt = 0
  let lastRead = ''
  let lastHtml = ''
  let zoom: Animation | null = null

  const style = document.createElementNS(NS, 'style')
  style.textContent = `.hl-t{paint-order:stroke;stroke:${PLATE_FILL};stroke-width:3px;stroke-linejoin:round;font-family:${MONO}}@keyframes hl-draw{from{stroke-dasharray:0 1}to{stroke-dasharray:1 1}}`
  const world = document.createElementNS(NS, 'g')
  svg.append(style, world)

  const k01 = () => clamp01(input?.intensity ?? 0.5)
  const liftH = () => 16 + 30 * k01()
  const kidLiftH = () => 26 + 34 * k01()
  const pillarH = () => 30 + 44 * k01()
  const liftOf = (kind: LiftKind, key: string) =>
    (!input?.flat && owner?.kind === kind && owner.key === key ? (kind === 'kid' ? kidLiftH() : liftH()) * scale : 0)
  const anchor = () => Math.max(0.2, Math.min(0.8, input?.anchorY ?? 0.5))
  const P = (x: number, y: number): Pt => {
    const cx = view.w / 2
    const cy = view.h * anchor()
    return input?.flat
      ? [cx + scale * FLAT * x, cy + scale * FLAT * y]
      : [cx + scale * CX * (x - y), cy + scale * SY * (x + y)]
  }
  const pt = (p: Pt) => `${f(p[0])},${f(p[1])}`
  const on2 = (cx: number, cy: number, r: number, a: number) => P(cx + Math.cos(a) * r, cy + Math.sin(a) * r)

  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, steps: number) => {
    let d = ''
    for (let i = 0; i <= steps; i++) d += `${i ? 'L' : 'M'}${pt(on2(cx, cy, r, a0 + ((a1 - a0) * i) / steps))}`
    return d
  }

  const txt = (
    x: number,
    y: number,
    body: string,
    o: { anchor?: string; size: number; weight: number; ls?: number; color?: string },
  ) =>
    `<text class="hl-t" x="${f(x)}" y="${f(y)}" text-anchor="${o.anchor ?? 'start'}" font-size="${f2(o.size * view.fs)}" font-weight="${o.weight}" letter-spacing="${o.ls ?? 1}" style="fill:${o.color ?? INK}">${esc(body)}</text>`

  const line = (d: string, color: string, op: number, width: number, extra = '') =>
    `<path d="${d}" fill="none" style="${sk(color, op)}" stroke-width="${f2(width)}" pointer-events="none"${extra}/>`

  const valueArc = (d: string, color: string, width: number, extra = '') => {
    const at = performance.now() - drawAt
    const anim = drawAt && at < DRAW_MS ? `;animation:hl-draw ${DRAW_MS}ms ease-out ${-Math.round(at)}ms` : ''
    return `<path d="${d}" pathLength="1" fill="none" style="${sk(color)}${anim}" stroke-width="${f2(width)}" pointer-events="none"${extra}/>`
  }

  const hitArc = (d: string) =>
    `<path d="${d}" fill="none" style="stroke:transparent" stroke-width="22" pointer-events="stroke"/>`

  const mover = (id: string, y: number, o: number, body: string, attrs = '') =>
    `<g data-m="${esc(id)}" data-y="${f2(y)}" data-o="${f2(o)}" style="transform:translateY(${f2(y)}px);opacity:${f2(o)}"${attrs}>${body}</g>`

  const tickMark = (cx: number, cy: number, r: number, t: IsoDialTick, len: number) =>
    line(
      `M${pt(on2(cx, cy, r - len, t.at))}L${pt(on2(cx, cy, r + len, t.at))}`,
      toneCol(t.tone, false), 1, SW * 1.6,
      ` stroke-linecap="round"${t.tone === 'dim' ? ' stroke-dasharray="1.5 2"' : ''}`,
    )

  const ghost = (key: string, d: string, feet: Pt[], lift: number) =>
    mover(`g:${key}`, 0, 1, [
      line(d, DIM, MID, SW, ' stroke-dasharray="2 3"'),
      ...feet.map(p => line(`M${pt(p)}L${f(p[0])},${f(p[1] - lift)}`, DIM, MID, SW, ' stroke-dasharray="2 3"')),
    ].join(''), ' data-in=""')

  const pillars = (key: string, cx: number, cy: number, r: number, ticks: IsoDialTick[], lift: number) =>
    mover(`p:${key}`, -lift, 1, ticks.map(t => {
      const base = on2(cx, cy, r, t.at)
      const top: Pt = [base[0], base[1] - pillarH() * scale]
      const col = toneCol(t.tone, owner?.tick === t)
      return line(`M${pt(base)}L${pt(top)}`, col, 1, SW * 1.6, ' stroke-linecap="round"')
        + `<circle cx="${f(top[0])}" cy="${f(top[1])}" r="1.8" style="fill:${col}" pointer-events="none"/>`
        + `<path data-ring="${esc(t.key)}" d="M${pt(base)}L${f(top[0])},${f(top[1] - 4)}" style="stroke:transparent" stroke-width="12"/>`
    }).join(''), ` data-in="b:${esc(key)}"`)

  function label(cx: number, cy: number, r: number, ang: number, on: boolean, name: string, data: string, hit: string, off: number) {
    const e = on2(cx, cy, r, ang)
    const o = on2(cx, cy, r + 1, ang)
    const len = Math.hypot(o[0] - e[0], o[1] - e[1]) || 1
    const nx = (o[0] - e[0]) / len
    const ny = (o[1] - e[1]) / len
    const l: Pt = [e[0] + nx * off, e[1] + ny * off]
    const left = nx < -0.05
    const end: Pt = [l[0] + (left ? -6 : 6), l[1]]
    const tx = end[0] + (left ? -3 : 3)
    const at = left ? 'end' : 'start'
    const color = on ? SEL : INK
    return `<g${hit ? ` data-ring="${esc(hit)}"` : ' pointer-events="none"'}>`
      + `<path d="M${pt(e)}L${pt(l)}L${pt(end)}" fill="none" style="${sk(on ? SEL : DIM)}" stroke-width="${SW}"/>`
      + `<rect x="${f(left ? tx - 54 : tx - 2)}" y="${f(end[1] - 10)}" width="56" height="22" style="fill:transparent"/>`
      + txt(tx, end[1] - 1, name, { anchor: at, size: 8, weight: T_NAME, color })
      + txt(tx, end[1] + 9, data, { anchor: at, size: 7.5, weight: T_DATA, color })
      + `</g>`
  }

  function center(cx: number, cy: number, value: string, caption: string): string {
    const c = P(cx, cy)
    return `<g pointer-events="none">${txt(c[0], c[1] + 2, value, { anchor: 'middle', size: 18 * scale, weight: T_NAME, ls: 0 })}${txt(c[0], c[1] + 12, caption, { anchor: 'middle', size: 6, weight: T_DATA, ls: 1.4 })}</g>`
  }

  function hub(d: IsoDial, active: boolean): string {
    const RI = d.r * DIAL_INNER
    const own = owner?.kind === 'seg' && owner.dial === d ? owner.seg : null
    const base = [line(arc(d.cx, d.cy, RI, 0, TAU, 72), DIM, LO, SW * HUB_W)]
    if (d.v > 0.002) base.push(valueArc(arc(d.cx, d.cy, RI, DIAL_START, DIAL_START + TAU * d.v, 72), INK, SW * HUB_W, ' stroke-linecap="round"'))
    const bodies: string[] = []
    const labels: string[] = []
    let pins = ''
    for (const s of [...d.segs].sort((a, b) => (a === own ? 1 : 0) - (b === own ? 1 : 0))) {
      const on = s === own
      const w = SW * (on ? SEG_W_ON : SEG_W)
      const lift = liftOf('seg', s.key)
      const track = arc(d.cx, d.cy, d.r, s.a0, s.a1, 48)
      const hit = active && !s.inert
      if (lift) base.push(ghost(s.key, track, [on2(d.cx, d.cy, d.r, s.a0), on2(d.cx, d.cy, d.r, s.a1)], lift))
      const body = [line(track, DIM, LO, w)]
      if (s.v > 0.002) body.push(valueArc(arc(d.cx, d.cy, d.r, s.a0, s.a0 + (s.a1 - s.a0) * s.v, 48), on ? SEL : INK, w))
      if (hit) body.push(hitArc(track))
      if (active && on && !lift) body.push(...s.ticks.map(t => tickMark(d.cx, d.cy, d.r, t, d.r * TICK)))
      bodies.push(mover(`b:${s.key}`, -lift, own && !on ? 0.45 : 1, body.join(''), hit ? ` data-ring="${esc(s.key)}"` : ''))
      if (!active) continue
      labels.push(mover(`l:${s.key}`, -lift, 1,
        label(d.cx, d.cy, d.r + 4, (s.a0 + s.a1) / 2, on, s.name, s.label, s.inert ? '' : s.key, on ? 22 : 16)))
      if (lift) pins = pillars(s.key, d.cx, d.cy, d.r, s.ticks, lift)
    }
    if (active) labels.push(center(d.cx, d.cy, d.center.value, d.center.caption))
    return base.join('') + bodies.join('') + labels.join('') + pins
  }

  function kids(dials: IsoDial[], active: boolean): string {
    const own = owner?.kind === 'kid' ? owner.dial : null
    const ghosts: string[] = []
    const bodies: string[] = []
    const labels: string[] = []
    let pins = ''
    for (const d of [...dials].sort((a, b) => (a === own ? 1 : 0) - (b === own ? 1 : 0))) {
      const on = d === own
      const w = SW * KID_W
      const lift = liftOf('kid', d.key)
      const track = arc(d.cx, d.cy, d.r, 0, TAU, 48)
      const ticks = d.segs.flatMap(s => s.ticks)
      if (lift) ghosts.push(ghost(d.key, track, FEET.map(a => on2(d.cx, d.cy, d.r, a)), lift))
      const body = [`<path d="${track}Z" style="fill:${PLATE_FILL};${sk(DIM, LO)}" stroke-width="${f2(w)}"/>`]
      if (d.v > 0.002) body.push(valueArc(arc(d.cx, d.cy, d.r, DIAL_START, DIAL_START + TAU * d.v, 40), on ? SEL : INK, w, ' stroke-linecap="round"'))
      if (active && on && !lift) body.push(...ticks.map(t => tickMark(d.cx, d.cy, d.r, t, d.r * KID_TICK)))
      const ring = active ? ` data-ring="${esc(d.key)}"` : ''
      bodies.push(mover(`b:${d.key}`, -lift, own && !on ? 0.5 : 1, body.join(''), ring))
      if (!active) continue
      const c = P(d.cx, d.cy)
      const lp = P(d.cx, d.cy + d.r + 4)
      const color = on ? SEL : INK
      labels.push(mover(`l:${d.key}`, -lift, 1,
        txt(c[0], c[1] + 3, d.label, { anchor: 'middle', size: 9, weight: T_NAME, ls: 0, color })
        + txt(lp[0], lp[1] + 12, d.name, { anchor: 'middle', size: 7, weight: T_NAME, ls: 1.2, color })
        + (d.asOf ? txt(lp[0], lp[1] + 21, `AS OF ${d.asOf.toUpperCase()}`, { anchor: 'middle', size: 6, weight: T_DATA }) : ''),
        ring))
      if (lift) pins = pillars(d.key, d.cx, d.cy, d.r, ticks, lift)
    }
    return ghosts.join('') + bodies.join('') + labels.join('') + pins
  }

  function lanes(plan: IsoRingPlan, active: boolean): string {
    const own = owner?.kind === 'lane' ? owner.ring : null
    const ghosts: string[] = []
    const rows: { on: boolean; html: string }[] = []
    const labels: string[] = []
    plan.rings.forEach((ring, i) => {
      const r = DIAL_R * (1 - i * LANE_STEP)
      if (r <= 8) return
      const on = ring === own
      const w = SW * (on ? SEG_W_ON : SEG_W)
      const lift = liftOf('lane', ring.key)
      const track = arc(0, 0, r, 0, TAU, 72)
      const ang = DIAL_START + TAU * clamp01(ring.v)
      if (lift) ghosts.push(ghost(ring.key, track, FEET.map(a => on2(0, 0, r, a)), lift))
      const body = [line(track, DIM, LO, w)]
      if (ring.v > 0.002) body.push(valueArc(arc(0, 0, r, DIAL_START, ang, 72), toneCol(ring.tone, on), w, ' stroke-linecap="round"'))
      if (active) body.push(hitArc(track))
      rows.push({ on, html: mover(`b:${ring.key}`, -lift, own && !on ? 0.45 : 1, body.join(''), active ? ` data-ring="${esc(ring.key)}"` : '') })
      if (!active) return
      const dot = on2(0, 0, r, ang)
      labels.push(mover(`l:${ring.key}`, -lift, 1,
        `<circle cx="${f(dot[0])}" cy="${f(dot[1])}" r="${on ? 2.6 : 1.8}" style="fill:${toneCol(ring.tone, on)}" pointer-events="none"/>`
        + label(0, 0, r, ang, on, ring.name, ring.label, ring.key, (on ? 22 : 16) + (plan.rings.length - 1 - i) * 4)))
    })
    rows.sort((a, b) => (a.on ? 1 : 0) - (b.on ? 1 : 0))
    if (active) labels.push(center(0, 0, plan.center.value, plan.center.caption))
    return ghosts.join('') + rows.map(r => r.html).join('') + labels.join('')
  }

  function slab(active: boolean): string {
    const c = [P(-PLATE, -PLATE), P(PLATE, -PLATE), P(PLATE, PLATE), P(-PLATE, PLATE)]
    const low = (p: Pt): Pt => [p[0], p[1] + SLAB * scale]
    const face = (points: Pt[], op: number) =>
      `<path d="M${points.map(pt).join('L')}Z" style="fill:${PLATE_FILL};${sk(DIM, op)}" stroke-width="${SW}" stroke-linejoin="round"/>`
    return face([c[1], c[2], low(c[2]), low(c[1])], MID)
      + face([c[2], c[3], low(c[3]), low(c[2])], MID)
      + face(c, active ? 1 : MID)
  }

  function markup(cur: RingInput, stacked: boolean, mid: number): string {
    const order = [...cur.levels].sort((a, b) => (a.index === cur.level ? 1 : 0) - (b.index === cur.level ? 1 : 0) || a.index - b.index)
    const layers: string[] = []
    const titles: string[] = []
    for (const lv of order) {
      const active = lv.index === cur.level
      const y = stacked ? (mid - lv.index) * LEVEL_GAP * scale : 0
      const gate = active || stacked ? '' : ' pointer-events="none"'
      const own = cur.dials.filter(d => d.level === lv.index)
      const body = [cur.flat ? '' : slab(active), ...own.filter(isHub).map(d => hub(d, active)), kids(own.filter(d => !isHub(d)), active)]
      if (cur.ringPlan && cur.ringPlan.rings.length > 0 && lv.index === SELF_LEVEL) body.push(lanes(cur.ringPlan, active))
      layers.push(mover(`v:${lv.index}`, y, active ? 1 : stacked ? 0.55 : 0, body.join(''), gate || (active ? '' : ` data-level="${lv.index}"`)))
      if (cur.flat) continue
      const foot = P(PLATE, PLATE)
      titles.push(mover(`t:${lv.index}`, y, active ? 1 : stacked ? 0.6 : 0,
        txt(foot[0], foot[1] + SLAB * scale + 12 * view.fs, lv.name, { anchor: 'middle', size: 8, weight: T_NAME, ls: 1.2, color: stacked && active ? SEL : INK }),
        stacked ? ` data-level="${lv.index}"` : ' pointer-events="none"'))
    }
    return layers.join('') + titles.join('')
  }

  const matrixOf = (el: Element) => new DOMMatrix(getComputedStyle(el).transform)

  function render(animate: boolean) {
    if (!input || !view.sized) return
    const cur = input
    const stacked = cur.explode && cur.levels.length > 1
    const idx = cur.levels.map(l => l.index)
    const lo = Math.min(0, ...idx)
    const hi = Math.max(0, ...idx)
    const before = scale
    scale = scaleFor(stacked ? (hi - lo) * LEVEL_GAP : 0)
    if (!drawAt && cur.shown && !reduce.matches && (cur.dials.some(d => d.v > 0) || cur.ringPlan?.rings.some(r => r.v > 0))) {
      drawAt = performance.now()
    }
    const html = markup(cur, stacked, (lo + hi) / 2)
    if (html === lastHtml) return
    const move = animate && lastHtml !== '' && !reduce.matches
    lastHtml = html
    const poses = new Map<string, Pose>()
    let ratio = 1
    if (move) {
      ratio = (before * matrixOf(world).a) / scale
      for (const el of world.querySelectorAll<SVGGElement>('[data-m]')) {
        poses.set(el.dataset.m ?? '', { y: matrixOf(el).f / ratio, o: Number(getComputedStyle(el).opacity) })
      }
    }
    zoom?.cancel()
    zoom = null
    world.innerHTML = html
    if (!move) return
    const timing = { duration: MOVE_MS, easing: 'ease-out' }
    if (Math.abs(ratio - 1) > 0.001) {
      const cx = view.w / 2
      const cy = view.h * anchor()
      zoom = world.animate([
        { transform: `translate(${f2(cx * (1 - ratio))}px,${f2(cy * (1 - ratio))}px) scale(${ratio})` },
        { transform: 'translate(0px,0px) scale(1)' },
      ], timing)
    }
    for (const el of world.querySelectorAll<SVGGElement>('[data-m]')) {
      const y = Number(el.dataset.y)
      const o = Number(el.dataset.o)
      const entry = el.dataset.in
      const from = poses.get(el.dataset.m ?? '')
        ?? (entry === undefined ? null : { y: poses.get(entry)?.y ?? y, o: 0 })
      if (!from || (Math.abs(from.y - y) < 0.05 && Math.abs(from.o - o) < 0.01)) continue
      el.animate([
        { transform: `translateY(${f2(from.y)}px)`, opacity: from.o },
        { transform: `translateY(${f2(y)}px)`, opacity: o },
      ], timing)
    }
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

  const measure = () => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    view.w = w < 600 ? 360 : 500
    view.h = (view.w * h) / w
    view.fs = view.w < 500 ? 1.18 : 1
    view.sized = true
    svg.setAttribute('viewBox', `0 0 ${f2(view.w)} ${f2(view.h)}`)
    render(false)
  }
  const ro = new ResizeObserver(measure)
  ro.observe(host)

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
      owner = ownerOf(next)
      render(prev !== null)
      read()
    },
    tap(x, y) {
      const node = document.elementFromPoint(x, y)
      const hit = node && svg.contains(node) ? node.closest('[data-ring],[data-level]') : null
      if (!hit || !svg.contains(hit)) { handlers.onBackdrop(); return }
      const ring = hit.getAttribute('data-ring')
      if (ring) { handlers.onRing(ring); return }
      const lv = hit.getAttribute('data-level')
      if (lv != null) handlers.onLevel(Number(lv))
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
      ro.disconnect()
      zoom?.cancel()
      world.remove()
      style.remove()
    },
  }
}
