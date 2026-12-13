import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  clampScale,
  fitFrame,
  isoAngles,
  lerpScale,
  niceStep,
  panFrom,
  project,
  projectPoint,
  settled,
  SIN_MAX_PITCH,
  springK,
  TAP_SLOP,
  type Band,
  type Cam,
  type Frame,
  type IsoAngles,
  type Size,
} from './isoCamera'
import {
  DIAL_INNER,
  DIAL_START,
  levelZ,
  PAD_H,
  PAD_W,
  SELF_LEVEL,
  stemWindow,
  type EchelonScene,
  type SceneBuilding,
  type SceneGroup,
  type SceneRect,
  type SceneStem,
} from './echelonScene'
import { beginPointerDrag } from '@/Utilities/GestureUtils'

export type IsoTone = 'ink' | 'hot' | 'dim'

export interface StemValue {
  v: number
  label: string
  tone: IsoTone
  dash?: boolean
  open?: boolean
}

export interface BuildingValue {
  v: number
  label: string
  hot: boolean
}

export interface IsoInsets {
  left: number
  right: number
  top: number
  bottom: number
}

export interface IsoRing {
  key: string
  name: string
  v: number
  label: string
  caption: string
  tone: IsoTone
}

export interface IsoRingPlan {
  rings: IsoRing[]
  center: { value: string; caption: string }
}

export interface IsoDialTick {
  key: string
  label: string
  value: string
  at: number
  v: number
  tone: IsoTone
  open?: boolean
  dash?: boolean
}

export interface IsoDialSeg {
  key: string
  name: string
  a0: number
  a1: number
  v: number
  label: string
  tone: IsoTone
  count: number
  inert?: boolean
  ticks: IsoDialTick[]
}

export interface IsoDial {
  key: string
  level: number
  cx: number
  cy: number
  r: number
  v: number
  label: string
  tone: IsoTone
  center: { value: string; caption: string }
  segs: IsoDialSeg[]
}

export interface IsoCalloutLine {
  text: string
  size: number
  weight: number
  tone: IsoTone
}

export interface TrainingIsoCanvasHandle {
  zoomBy: (factor: number) => void
}

export interface FrameReserve {
  left?: number
  right?: number
  top?: number
  bottom?: number
}

export interface TrainingIsoCanvasProps {
  scene: EchelonScene
  level: number
  explode: boolean
  insets: IsoInsets
  reserve?: FrameReserve
  markGlyph?: string
  selectedBuildingId?: string | null
  selectedStemId?: string | null
  selectedGroupId: string | null
  stemValue?: (stem: SceneStem) => StemValue
  buildingValue?: (building: SceneBuilding) => BuildingValue
  callout: IsoCalloutLine[] | null
  ringPlan?: IsoRingPlan | null
  dials?: IsoDial[]
  selectedRingKey?: string | null
  chrome?: boolean
  locked?: boolean
  tilt?: number
  fitKey: string
  onSelectStem?: (stem: SceneStem) => void
  onSelectBuilding?: (building: SceneBuilding) => void
  onSelectRing?: (key: string) => void
  onSelectGroup: (group: SceneGroup) => void
  onSelectLevel: (level: number) => void
  onBackdrop: () => void
}

const PALETTE_TOKENS = ['primary', 'tertiary', 'themeblue2', 'themeyellow', 'themewhite'] as const
type PaletteToken = (typeof PALETTE_TOKENS)[number]
type Palette = Record<PaletteToken, string>

const FALLBACK_PALETTE: Palette = {
  primary: '30,30,35',
  tertiary: '103,111,120',
  themeblue2: '21,142,172',
  themeyellow: '255,194,34',
  themewhite: '255,251,251',
}

function parseRgb(raw: string): string | null {
  const v = raw.trim()
  const hex = v.match(/^#([0-9a-f]{3,8})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('')
    if (h.length < 6) return null
    return `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)}`
  }
  const fn = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
  if (fn) return `${Number(fn[1])},${Number(fn[2])},${Number(fn[3])}`
  return null
}

function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el)
  const out = { ...FALLBACK_PALETTE }
  for (const token of PALETTE_TOKENS) {
    const rgb = parseRgb(cs.getPropertyValue(`--color-${token}`))
    if (rgb) out[token] = rgb
  }
  return out
}

const TAU = Math.PI * 2
const RING_START = -Math.PI / 2
const RING_SPAN = 0.36
const RING_OUTER = 1.06
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const UNIT_GLYPH = 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z M12 22V12 M3.29 7L12 12L20.71 7 M7.5 4.27L16.5 9.27'
const WALL_PX_MIN = 4
const WALL_PX_MAX = 7
const STEM_BOX = 16.5
const BUILDING_BOX = 19
const DEFAULT_STEM_VALUE: StemValue = { v: 0, label: '', tone: 'dim' }
const DEFAULT_BUILDING_VALUE: BuildingValue = { v: 0, label: '', hot: false }
const NO_DIALS: IsoDial[] = []
const DIAL_TRACK_PX = 10
const DIAL_SEG_PX = 8
const DIAL_HIT_PX = 20
const DIAL_FILL = 0.85
const defaultStemValue = () => DEFAULT_STEM_VALUE
const defaultBuildingValue = () => DEFAULT_BUILDING_VALUE
const noop = () => {}
const STEM_ALLOWANCE = 56
const PAD = 12
const OVERVIEW_MARGIN = 0.04
const STEM_MIN_PX = 24
const STEM_SPAN_PX = 28
const STEM_ZOOM_HEADROOM = 1.6
const DOT_MIN_PX = 22
const DOT_BUDGET = 4000
const GRID_X0 = -24
const GRID_X1 = PAD_W + 24
const GRID_Y0 = -20
const GRID_Y1 = PAD_H + 20
const GROUP_LABEL_VIEW_SCALE = 0.0063

export const TrainingIsoCanvas = forwardRef<TrainingIsoCanvasHandle, TrainingIsoCanvasProps>(function TrainingIsoCanvas({
  scene,
  level,
  explode,
  insets,
  reserve = {},
  markGlyph = UNIT_GLYPH,
  selectedBuildingId = null,
  selectedStemId = null,
  selectedGroupId,
  stemValue = defaultStemValue,
  buildingValue = defaultBuildingValue,
  callout,
  ringPlan,
  dials = NO_DIALS,
  selectedRingKey = null,
  chrome = true,
  locked = false,
  tilt = 1,
  fitKey,
  onSelectStem = noop,
  onSelectBuilding = noop,
  onSelectRing = noop,
  onSelectGroup,
  onSelectLevel,
  onBackdrop,
}, ref) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const sizeRef = useRef({ w: 0, h: 0 })
  const camRef = useRef<Cam>({ x: PAD_W / 2, y: PAD_H / 2, s: 3 })
  const camTRef = useRef<Cam>({ ...camRef.current })
  const eRef = useRef(0)
  const eTRef = useRef(0)
  const stackRef = useRef(false)
  const tRef = useRef(0)
  const tTRef = useRef(tilt)
  const timeRef = useRef(0)
  const lastRef = useRef(0)
  const rafRef = useRef<number | null>(null)
  const dragRef = useRef<{ x: number; y: number; cam: Cam; moved: boolean } | null>(null)
  const pointsRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ dist: number; s: number } | null>(null)
  const reducedRef = useRef(false)
  const queuedRef = useRef<{ target: Frame; smooth: boolean } | null>(null)
  const queuedRafRef = useRef<number | null>(null)
  const readyRef = useRef(false)
  const [tick, setTick] = useState(0)
  const [palette, setPalette] = useState<Palette>(FALLBACK_PALETTE)

  const live = useRef({ scene, level, insets, reserve, stemValue, buildingValue, selectedBuildingId, selectedStemId, selectedGroupId, callout, palette, ringPlan, dials, selectedRingKey })
  live.current = { scene, level, insets, reserve, stemValue, buildingValue, selectedBuildingId, selectedStemId, selectedGroupId, callout, palette, ringPlan, dials, selectedRingKey }

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedRef.current = mq.matches
    const onChange = () => { reducedRef.current = mq.matches }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setPalette(readPalette(el))
    update()
    const mo = new MutationObserver(update)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', update)
    return () => { mo.disconnect(); mq.removeEventListener('change', update) }
  }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      sizeRef.current = { w: el.clientWidth, h: el.clientHeight }
      setTick(n => n + 1)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const headroom = useCallback((): number => {
    if (tTRef.current < 0.5) return 0
    const { scene: sc, level: lv } = live.current
    return sc.stems.some(st => st.level === lv) ? STEM_ALLOWANCE : 0
  }, [])

  const chromeRect = useCallback((): Band => {
    const { w, h } = sizeRef.current
    const i = live.current.insets
    const top = i.top + headroom()
    return {
      l: Math.min(i.left, w - 40),
      r: Math.max(w - i.right, i.left + 40),
      t: top,
      b: Math.max(h - i.bottom, top + 40),
    }
  }, [headroom])

  const band = useCallback((): Band => {
    const { w, h } = sizeRef.current
    const r = live.current.reserve
    const side = (v: number | undefined) => Math.max(PAD, v ?? 0)
    const left = Math.min(side(r.left), w / 2)
    const right = Math.max(w - side(r.right), left + 40)
    const top = side(r.top) + headroom()
    return {
      l: left,
      r: right,
      t: top,
      b: Math.max(h - side(r.bottom), top + 40),
    }
  }, [headroom])

  const zOf = useCallback((index: number): number => levelZ(index, eTRef.current), [])

  const marginRect = useCallback((rects: SceneRect[]): SceneRect | null => {
    if (rects.length === 0) return null
    const minX = Math.min(...rects.map(r => r.x))
    const minY = Math.min(...rects.map(r => r.y))
    const maxX = Math.max(...rects.map(r => r.x + r.w))
    const maxY = Math.max(...rects.map(r => r.y + r.h))
    const mx = (maxX - minX) * OVERVIEW_MARGIN
    const my = (maxY - minY) * OVERVIEW_MARGIN
    return { x: minX - mx, y: minY - my, w: maxX - minX + 2 * mx, h: maxY - minY + 2 * my }
  }, [])

  const memberCount = useCallback((buildingId: string): number => {
    const { scene: sc } = live.current
    let n = 0
    for (const st of sc.stems) if (st.buildingId === buildingId) n += 1
    return n
  }, [])

  const dialsRect = useCallback((levelIndex: number | null): SceneRect | null => {
    const ds = live.current.dials.filter(d => levelIndex == null || d.level === levelIndex)
    if (ds.length === 0) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const d of ds) {
      minX = Math.min(minX, d.cx - d.r)
      minY = Math.min(minY, d.cy - d.r)
      maxX = Math.max(maxX, d.cx + d.r)
      maxY = Math.max(maxY, d.cy + d.r)
    }
    const a = isoAngles(tRef.current)
    const spin = Math.max(a.ca + a.sa, 0.001)
    const w = (maxX - minX) / spin
    const h = (maxY - minY) / spin
    return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h }
  }, [])

  const stackRect = useCallback((): Frame => {
    const { scene: sc } = live.current
    const zs = sc.levels.map(l => zOf(l.index))
    const ring = dialsRect(null)
    const rect = ring ?? marginRect(sc.groups) ?? { x: 1, y: 1, w: PAD_W - 2, h: PAD_H + 4 }
    return {
      rect,
      z0: Math.min(0, ...zs),
      z1: Math.max(0, ...zs),
      fill: ring ? DIAL_FILL : undefined,
    }
  }, [dialsRect, marginRect, zOf])

  const overviewRect = useCallback((): Frame => {
    const { scene: sc, level: lv, ringPlan: rp } = live.current
    if (stackRef.current && sc.levels.length > 1) return stackRect()
    const z0 = zOf(lv)
    const groups = sc.groups.filter(g => g.level === lv)
    const ring = dialsRect(lv)
    if (ring) return { rect: ring, z0, z1: z0, fill: DIAL_FILL }
    if (rp && rp.rings.length > 0 && groups.length === 1) {
      const g = groups[0]
      const r = Math.min(g.w, g.h) * RING_SPAN * RING_OUTER
      const cx = g.x + g.w / 2
      const cy = g.y + g.h / 2
      return { rect: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, z0, z1: z0 }
    }
    const rect = marginRect(groups)
    if (rect) return { rect, z0, z1: z0 }
    return { rect: { x: 1, y: 1, w: PAD_W - 2, h: PAD_H + 4 }, z0, z1: z0 }
  }, [dialsRect, marginRect, stackRect, zOf])

  const stemFrame = useCallback((stem: SceneStem, building: SceneBuilding): Frame => {
    const win = stemWindow(memberCount(building.id), building)
    const x = Math.min(Math.max(stem.x - win.w / 2, building.x), building.x + building.w - win.w)
    const y = Math.min(Math.max(stem.y - win.h / 2, building.y), building.y + building.h - win.h)
    const z0 = zOf(building.level)
    return { rect: { x, y, w: win.w, h: win.h }, z0, z1: z0 }
  }, [memberCount, zOf])

  const focusRect = useCallback((): Frame => {
    const { scene: sc, dials: ds, selectedBuildingId: bid, selectedStemId: sid, selectedGroupId: gid } = live.current
    if (stackRef.current && sc.levels.length > 1) return stackRect()
    if (ds.length > 0) return overviewRect()
    if (sid) {
      const st = sc.stems.find(x => x.id === sid)
      const b = st ? sc.buildings.find(x => x.id === st.buildingId) : undefined
      if (st && b) return { ...stemFrame(st, b), targeted: true }
    }
    if (bid) {
      const b = sc.buildings.find(x => x.id === bid)
      if (b) {
        const z0 = zOf(b.level)
        return { rect: { x: b.x, y: b.y, w: b.w, h: b.h }, z0, z1: z0, targeted: true }
      }
    }
    if (gid) {
      const g = sc.groups.find(x => x.id === gid)
      if (g) {
        const z0 = zOf(g.level)
        return { rect: { x: g.x, y: g.y, w: g.w, h: g.h }, z0, z1: z0, targeted: true }
      }
    }
    return overviewRect()
  }, [overviewRect, stackRect, stemFrame, zOf])

  const tightestFrame = useCallback((): Frame | null => {
    const { scene: sc, level: lv } = live.current
    let best: Frame | null = null
    let bestArea = Infinity
    for (const b of sc.buildings) {
      if (b.level !== lv) continue
      const win = stemWindow(memberCount(b.id), b)
      const area = win.w * win.h
      if (area >= bestArea) continue
      bestArea = area
      const z0 = zOf(b.level)
      best = { rect: { x: b.x, y: b.y, w: win.w, h: win.h }, z0, z1: z0 }
    }
    return best
  }, [memberCount, zOf])

  const scaleBounds = useCallback((): { min: number; max: number } => {
    const view = band()
    const min = fitFrame(overviewRect(), tRef.current, view, sizeRef.current).s
    const tight = tightestFrame()
    const max = tight ? fitFrame(tight, tRef.current, view, sizeRef.current).s * STEM_ZOOM_HEADROOM : min * 6
    return { min, max: Math.max(min, max) }
  }, [band, overviewRect, tightestFrame])

  const clampS = useCallback((s: number): number => {
    const { min, max } = scaleBounds()
    return Math.max(min, Math.min(max, clampScale(s)))
  }, [scaleBounds])

  const kick = useCallback(() => {
    if (rafRef.current != null) return
    lastRef.current = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastRef.current) / 1000)
      lastRef.current = now
      timeRef.current += dt
      const k = springK(dt, reducedRef.current)
      eRef.current += (eTRef.current - eRef.current) * k
      if (Math.abs(tTRef.current - tRef.current) > 0.0005) {
        tRef.current += (tTRef.current - tRef.current) * k
        if (!dragRef.current?.moved) {
          const fitted = fitFrame(focusRect(), tRef.current, band(), sizeRef.current)
          fitted.s = clampS(fitted.s)
          camTRef.current = fitted
          camRef.current = { ...fitted }
        }
      }
      const cam = camRef.current
      const target = camTRef.current
      const dragging = dragRef.current?.moved
      if (!dragging) {
        cam.x += (target.x - cam.x) * k
        cam.y += (target.y - cam.y) * k
      }
      cam.s = lerpScale(cam.s, target.s, k)
      setTick(n => n + 1)
      const still =
        settled(cam, target) &&
        Math.abs(eTRef.current - eRef.current) < 0.002 &&
        Math.abs(tTRef.current - tRef.current) < 0.001 &&
        !live.current.selectedStemId
      if (still && !dragging) {
        rafRef.current = null
        return
      }
      rafRef.current = requestAnimationFrame(step)
    }
    rafRef.current = requestAnimationFrame(step)
  }, [band, clampS, focusRect])

  useEffect(() => () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
  }, [])

  const sceneKey = useMemo(() => {
    const rect = (r: SceneRect & { id: string }) => `${r.id}@${r.x.toFixed(2)},${r.y.toFixed(2)},${r.w.toFixed(2)},${r.h.toFixed(2)}`
    return `${scene.groups.map(rect).join('|')}/${scene.buildings.map(rect).join('|')}`
  }, [scene.groups, scene.buildings])

  const applyQueued = useCallback(() => {
    queuedRafRef.current = null
    const q = queuedRef.current
    if (!q) return
    const size = sizeRef.current
    if (size.w === 0 || size.h === 0) return
    queuedRef.current = null
    const next = fitFrame(q.target, tRef.current, band(), size)
    next.s = clampS(next.s)
    camTRef.current = next
    if (!q.smooth || !readyRef.current) camRef.current = { ...next }
    readyRef.current = true
    kick()
  }, [band, clampS, kick])

  const frame = useCallback((target: Frame, smooth: boolean) => {
    queuedRef.current = { target, smooth }
    if (queuedRafRef.current == null) queuedRafRef.current = requestAnimationFrame(applyQueued)
  }, [applyQueued])

  const cancelFrame = useCallback(() => {
    queuedRef.current = null
    if (queuedRafRef.current != null) cancelAnimationFrame(queuedRafRef.current)
    queuedRafRef.current = null
  }, [])

  const refit = useCallback(() => { frame(focusRect(), true) }, [frame, focusRect])

  useEffect(() => {
    if (queuedRef.current && queuedRafRef.current == null) queuedRafRef.current = requestAnimationFrame(applyQueued)
  })

  useEffect(() => () => cancelFrame(), [cancelFrame])

  useEffect(() => { stackRef.current = explode; eTRef.current = explode ? 1 : 0; kick() }, [explode, kick])
  useEffect(() => { stackRef.current = false }, [level])
  useEffect(() => { tTRef.current = tilt; kick() }, [tilt, kick])
  useEffect(() => { refit() }, [fitKey, sceneKey, refit])

  const zoomBy = useCallback((factor: number) => {
    cancelFrame()
    camTRef.current = { ...camTRef.current, s: clampS(camTRef.current.s * factor) }
    kick()
  }, [cancelFrame, clampS, kick])

  useImperativeHandle(ref, () => ({ zoomBy }), [zoomBy])

  const pinchDistance = useCallback(() => {
    const [a, b] = [...pointsRef.current.values()]
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0
  }, [])

  const drive = useRef<{
    move: (x: number, y: number, ev: PointerEvent) => void
    end: (x: number, y: number, id: number, cancelled: boolean) => void
  }>({ move: () => {}, end: () => {} })

  const onPointerDown = useCallback((e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const id = e.pointerId
    const arm = () => beginPointerDrag(e, {
      onMove: (x, y, ev) => drive.current.move(x, y, ev),
      onEnd: (x, y) => drive.current.end(x, y, id, false),
      onCancel: (x, y) => drive.current.end(x, y, id, true),
    })
    if (locked) { dragRef.current = { x: e.clientX, y: e.clientY, cam: { ...camTRef.current }, moved: false }; arm(); return }
    pointsRef.current.set(id, { x: e.clientX, y: e.clientY })
    arm()
    if (pointsRef.current.size >= 2) {
      cancelFrame()
      dragRef.current = null
      pinchRef.current = { dist: pinchDistance(), s: camTRef.current.s }
      return
    }
    dragRef.current = { x: e.clientX, y: e.clientY, cam: { ...camTRef.current }, moved: false }
  }, [cancelFrame, locked, pinchDistance])

  const driveMove = (x: number, y: number, ev: PointerEvent) => {
    if (locked) {
      const held = dragRef.current
      if (held && !held.moved && Math.hypot(x - held.x, y - held.y) > TAP_SLOP) held.moved = true
      return
    }
    if (pointsRef.current.has(ev.pointerId)) pointsRef.current.set(ev.pointerId, { x, y })
    const pinch = pinchRef.current
    if (pinch) {
      if (pointsRef.current.size < 2) return
      const dist = pinchDistance()
      if (pinch.dist > 0 && dist > 0) {
        camTRef.current = { ...camTRef.current, s: clampS(pinch.s * (dist / pinch.dist)) }
        kick()
      }
      return
    }
    const drag = dragRef.current
    if (!drag) return
    const dx = x - drag.x
    const dy = y - drag.y
    if (!drag.moved && Math.hypot(dx, dy) <= TAP_SLOP) return
    if (!drag.moved) cancelFrame()
    drag.moved = true
    const panned = panFrom(drag.cam, dx, dy, tRef.current)
    camTRef.current = { ...camTRef.current, x: panned.x, y: panned.y }
    camRef.current.x = panned.x
    camRef.current.y = panned.y
    kick()
  }

  const endGesture = useCallback((x: number, y: number, id: number, cancelled: boolean) => {
    pointsRef.current.delete(id)
    if (pointsRef.current.size < 2) pinchRef.current = null
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.moved || cancelled) return
    const hit = document.elementFromPoint(x, y)
    const node = hit?.closest('[data-iso-ring],[data-iso-stem],[data-iso-building],[data-iso-group],[data-iso-level]') as HTMLElement | null
    if (!node) { onBackdrop(); return }
    const sc = live.current.scene
    const ringKey = node.dataset.isoRing
    if (ringKey) { onSelectRing(ringKey); return }
    const stemId = node.dataset.isoStem
    const buildingId = node.dataset.isoBuilding
    const groupId = node.dataset.isoGroup
    const levelIdx = node.dataset.isoLevel
    if (stemId) {
      const stem = sc.stems.find(s => s.id === stemId)
      if (stem) onSelectStem(stem)
      return
    }
    if (buildingId) {
      const building = sc.buildings.find(b => b.id === buildingId)
      if (building) onSelectBuilding(building)
      return
    }
    if (groupId) {
      const group = sc.groups.find(g => g.id === groupId)
      if (group) onSelectGroup(group)
      return
    }
    if (levelIdx != null) {
      const next = Number(levelIdx)
      if (next === live.current.level && stackRef.current) { stackRef.current = false; refit() }
      onSelectLevel(next)
    }
  }, [onBackdrop, onSelectBuilding, onSelectGroup, onSelectLevel, onSelectRing, onSelectStem, refit])

  drive.current = { move: driveMove, end: endGesture }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    if (locked) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(Math.exp(-e.deltaY * 0.0015))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [locked, zoomBy])

  const dotStep = niceStep(Math.max(DOT_MIN_PX / Math.max(camRef.current.s, 0.001), Math.sqrt(((GRID_X1 - GRID_X0) * (GRID_Y1 - GRID_Y0)) / DOT_BUDGET)))
  const dots = useMemo(() => {
    const x0 = Math.floor(GRID_X0 / dotStep) * dotStep
    const y0 = Math.floor(GRID_Y0 / dotStep) * dotStep
    let d = ''
    for (let gx = x0; gx <= GRID_X1; gx += dotStep) {
      const sx = gx.toFixed(4)
      for (let gy = y0; gy <= GRID_Y1; gy += dotStep) {
        const sy = gy.toFixed(4)
        d += `M${sx} ${sy}L${sx} ${sy}`
      }
    }
    return d
  }, [dotStep])

  const markup = useMemo(() => {
    void tick
    const { w, h } = sizeRef.current
    if (w === 0 || h === 0) return ''
    const pal = palette
    const cam = camRef.current
    const e = eRef.current
    const a: IsoAngles = isoAngles(tRef.current)
    const view = chromeRect()
    const size: Size = sizeRef.current
    const time = timeRef.current
    const out: string[] = []
    const ink = `rgba(${pal.primary},`
    const dim = `rgba(${pal.tertiary},`
    const hot = `rgba(${pal.themeyellow},`
    const blue = `rgba(${pal.themeblue2},`
    const toneOf = (tone: IsoTone, alpha: number) =>
      tone === 'hot' ? `${hot}${alpha})` : tone === 'dim' ? `${dim}${alpha})` : `${ink}${alpha})`
    const plate = `rgba(${pal.themewhite},0.9)`
    const chipLabel = (
      ax: number,
      ay: number,
      left: boolean,
      fs: number,
      segs: { text: string; fill: string; weight: number }[],
      opacity: number,
      attrs: string,
    ) => {
      const chars = segs.reduce((n, sg) => n + sg.text.length, 0) + (segs.length - 1) * 1.4
      const cw = chars * fs * 0.6 + 8
      const ch = fs + 5
      const rx = left ? ax - cw : ax
      const body = segs
        .map(
          (sg, k) =>
            `<tspan fill="${sg.fill}" font-weight="${sg.weight}"${k > 0 ? ' dx="5"' : ''}>${sg.text}</tspan>`,
        )
        .join('')
      return (
        `<g opacity="${opacity.toFixed(2)}"${attrs}>` +
        `<rect x="${rx.toFixed(1)}" y="${(ay - ch / 2).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" rx="2" fill="${plate}"/>` +
        `<text x="${(rx + 4).toFixed(1)}" y="${(ay + fs * 0.35).toFixed(1)}" font-size="${fs}" font-family='${MONO}' text-anchor="start">${body}</text>` +
        `</g>`
      )
    }
    const lift = a.sp / SIN_MAX_PITCH
    const wall = (v: number) =>
      ((WALL_PX_MIN + Math.max(0, Math.min(1, v)) * (WALL_PX_MAX - WALL_PX_MIN)) * lift) / Math.max(cam.s, 0.001)
    const levelRect = (index: number): SceneRect =>
      marginRect(scene.groups.filter(g => g.level === index)) ?? { x: 0, y: 0, w: PAD_W, h: PAD_H }
    const P = (x: number, y: number, z: number) => project(x, y, z, cam, a, size)
    const pt = (x: number, y: number, z: number) => projectPoint(x, y, z, cam, a, size)

    out.push(
      `<defs><filter id="isoGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
      + `<filter id="isoPlaneGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${(1.4 / Math.max(cam.s, 0.001)).toFixed(4)}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`,
    )

    if (chrome && dots) {
      out.push(
        `<path d="${dots}" transform="${planeMatrix(cam, a, size, 0)}" fill="none" stroke="${dim}0.28)" stroke-width="1.4" stroke-linecap="square" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
      )
    }

    const levels = e > 0.02
      ? [...scene.levels].sort(
          (p, q) => (p.index === level ? 1 : 0) - (q.index === level ? 1 : 0) || p.index - q.index,
        )
      : scene.levels

    for (const lv of levels) {
      const visible = e > 0.02 || lv.index === level
      if (!visible) continue
      const z0 = levelZ(lv.index, e)
      const alpha = lv.index === level ? 1 : 0.22 + 0.33 * e

      const lr = levelRect(lv.index)
      if (chrome && e > 0.02) {
        out.push(
          `<polygon ${lv.index === level
            ? 'pointer-events="none"'
            : `data-iso-level="${lv.index}" style="cursor:pointer"`} points="${pt(lr.x, lr.y, z0)} ${pt(lr.x + lr.w, lr.y, z0)} ${pt(lr.x + lr.w, lr.y + lr.h, z0)} ${pt(lr.x, lr.y + lr.h, z0)}" fill="${blue}${(0.05 * e).toFixed(3)})" stroke="${dim}${(0.45 * alpha).toFixed(2)})"/>`,
        )
      }

      for (const group of scene.groups.filter(g => g.level === lv.index)) {
        const groupSel = selectedGroupId === group.id
        const ga = alpha * (lv.index !== SELF_LEVEL && selectedGroupId && !groupSel && e < 0.5 ? 0.45 : 1)
        const dial = dials.find(d => d.key === group.id) ?? null
        if (chrome && !dial) {
          const pad = [
            [group.x, group.y],
            [group.x + group.w, group.y],
            [group.x + group.w, group.y + group.h],
            [group.x, group.y + group.h],
          ]
            .map(([x, y]) => pt(x, y, z0))
            .join(' ')
          out.push(
            `<polygon data-iso-group="${group.id}" points="${pad}" fill="${blue}${((groupSel ? 0.08 : 0.03) * ga).toFixed(3)})" stroke="${dim}${((groupSel ? 0.7 : 0.3) * ga).toFixed(2)})" stroke-dasharray="${groupSel ? '' : '3 4'}" style="cursor:pointer"/>`,
          )
          let ticks = ''
          const tickLen = Math.min(group.w, group.h) * 0.045
          for (const [x, y, sx, sy] of [
            [group.x, group.y, 1, 1],
            [group.x + group.w, group.y, -1, 1],
            [group.x + group.w, group.y + group.h, -1, -1],
            [group.x, group.y + group.h, 1, -1],
          ]) {
            ticks += `M${pt(x + sx * tickLen, y, z0)}L${pt(x, y, z0)}L${pt(x, y + sy * tickLen, z0)}`
          }
          out.push(`<path d="${ticks}" fill="none" stroke="${ink}${(0.6 * ga).toFixed(2)})" stroke-width="1.4" pointer-events="none"/>`)
        }

        if (chrome) {
          const la = ga * (group.name === lv.name ? 1 - e : 1)
          if (la > 0.15) {
            const [lx, ly] = P(group.x - group.w * 0.01, group.y + group.h * 1.12, z0)
            const fs = h > 0 && cam.s / h > GROUP_LABEL_VIEW_SCALE ? 10.5 : 9
            const tap = `data-iso-group="${group.id}" style="cursor:pointer"`
            out.push(
              `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="${ink}${(0.82 * la).toFixed(2)})" font-size="${fs}" font-weight="700" letter-spacing="1.3" font-family='${MONO}' ${tap}>${group.name}</text>`,
            )
            if (group.asOf) {
              out.push(
                `<text x="${lx.toFixed(1)}" y="${(ly + fs + 1).toFixed(1)}" fill="${dim}${(0.9 * la).toFixed(2)})" font-size="${(fs - 1.5).toFixed(1)}" font-weight="500" letter-spacing="0.9" font-family='${MONO}' ${tap}>AS OF ${group.asOf.toUpperCase()}</text>`,
              )
            }
          }
        }

        if (dial) {
          const m = planeMatrix(cam, a, size, z0)
          const active = lv.index === level
          const rk = selectedRingKey
          const selTick = rk ? dial.segs.flatMap(s => s.ticks).find(t => t.key === rk) ?? null : null
          const selSeg = rk
            ? dial.segs.find(s => s.key === rk || s.ticks.some(t => t.key === rk)) ?? null
            : null
          const owned = rk === dial.key || !!selSeg
          const da = ga * (rk && !owned ? 0.5 : 1)
          const R = dial.r
          const RI = R * DIAL_INNER
          const cx = dial.cx
          const cy = dial.cy
          const plane: string[] = []
          const labels: string[] = []
          const at = (ang: number, rad: number) =>
            `${(cx + Math.cos(ang) * rad).toFixed(2)},${(cy + Math.sin(ang) * rad).toFixed(2)}`

          plane.push(
            `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${R.toFixed(2)}" fill="none" stroke="${dim}${(0.18 * da).toFixed(2)})" stroke-width="${DIAL_TRACK_PX}" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
          )
          if (dial.v > 0.002) {
            plane.push(
              `<path d="${worldArc(cx, cy, R, DIAL_START, DIAL_START + TAU * dial.v, Math.max(8, Math.round(120 * dial.v)))}" fill="none" stroke="${toneOf(dial.tone, 0.9 * da)}" stroke-width="${DIAL_TRACK_PX}" stroke-linecap="round" vector-effect="non-scaling-stroke" filter="url(#isoPlaneGlow)" pointer-events="none"/>`,
            )
          }
          plane.push(
            `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${R.toFixed(2)}" fill="none" stroke="transparent" stroke-width="${DIAL_HIT_PX}" vector-effect="non-scaling-stroke" pointer-events="stroke" data-iso-ring="${dial.key}" style="cursor:pointer"/>`,
          )

          for (const seg of dial.segs) {
            const segSel = selSeg?.key === seg.key
            const sa2 = da * (selSeg && !segSel ? 0.45 : 1)
            const sw = segSel ? DIAL_SEG_PX + 2 : DIAL_SEG_PX
            plane.push(
              `<path d="${worldArc(cx, cy, RI, seg.a0, seg.a1, 36)}" fill="none" stroke="${dim}${(0.2 * sa2).toFixed(2)})" stroke-width="${sw}" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
            )
            if (seg.v > 0.002) {
              plane.push(
                `<path d="${worldArc(cx, cy, RI, seg.a0, seg.a0 + (seg.a1 - seg.a0) * seg.v, 36)}" fill="none" stroke="${toneOf(seg.tone, (segSel ? 1 : 0.85) * sa2)}" stroke-width="${sw}" vector-effect="non-scaling-stroke" filter="url(#isoPlaneGlow)" pointer-events="none"/>`,
              )
            }
            if (!seg.inert) {
              plane.push(
                `<path d="${worldArc(cx, cy, RI, seg.a0, seg.a1, 24)}" fill="none" stroke="transparent" stroke-width="${DIAL_HIT_PX}" vector-effect="non-scaling-stroke" pointer-events="stroke" data-iso-ring="${seg.key}" style="cursor:pointer"/>`,
              )
            }
            if (!active) continue
            for (const t of seg.ticks) {
              const tickSel = selTick?.key === t.key
              const tl = R * 0.085 * (tickSel ? 1.5 : 1)
              const d = `M${at(t.at, RI - tl)}L${at(t.at, RI + tl)}`
              plane.push(
                `<path d="${d}" fill="none" stroke="${toneOf(t.tone, (tickSel ? 1 : 0.8) * sa2)}" stroke-width="${tickSel ? 3.2 : 2}" stroke-linecap="round"${t.dash ? ' stroke-dasharray="1.5 2"' : ''} vector-effect="non-scaling-stroke"${tickSel ? ' filter="url(#isoPlaneGlow)"' : ''} pointer-events="none"/>`,
              )
              plane.push(
                `<path d="${d}" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke" data-iso-ring="${t.key}" style="cursor:pointer"/>`,
              )
            }
          }

          if (active) {
            for (const seg of dial.segs) {
              const segSel = selSeg?.key === seg.key
              const sa2 = da * (selSeg && !segSel ? 0.45 : 1)
              const mid = (seg.a0 + seg.a1) / 2
              const [ex, ey] = P(cx + Math.cos(mid) * R, cy + Math.sin(mid) * R, z0)
              const [ox, oy] = P(cx + Math.cos(mid) * (R + 1), cy + Math.sin(mid) * (R + 1), z0)
              const rl = Math.hypot(ox - ex, oy - ey) || 1
              const nx = (ox - ex) / rl
              const ny = (oy - ey) / rl
              const off = segSel ? 24 : 18
              const lx2 = ex + nx * off
              const ly2 = ey + ny * off
              labels.push(
                `<path d="M${ex.toFixed(1)},${ey.toFixed(1)}L${lx2.toFixed(1)},${ly2.toFixed(1)}" fill="none" stroke="${toneOf(seg.tone, 0.55 * sa2)}" stroke-width="1" pointer-events="none"/>`,
              )
              labels.push(
                chipLabel(
                  lx2,
                  ly2,
                  nx < -0.05,
                  segSel ? 13 : 11.5,
                  [
                    { text: seg.name, fill: `${ink}0.95)`, weight: 700 },
                    { text: seg.label, fill: toneOf(seg.tone, 1), weight: 700 },
                  ],
                  sa2,
                  seg.inert ? ' pointer-events="none"' : ` data-iso-ring="${seg.key}" style="cursor:pointer"`,
                ),
              )
            }

            const [vx, vy] = P(cx, cy, z0)
            labels.push(
              `<text x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" fill="${ink}${(0.95 * da).toFixed(2)})" font-size="20" font-weight="700" text-anchor="middle" font-family='${MONO}' pointer-events="none">${dial.center.value}</text>`,
            )
            labels.push(
              `<text x="${vx.toFixed(1)}" y="${(vy + 12).toFixed(1)}" fill="${dim}${(0.9 * da).toFixed(2)})" font-size="8" font-weight="500" letter-spacing="1.4" text-anchor="middle" font-family='${MONO}' pointer-events="none">${dial.center.caption}</text>`,
            )

            if (callout && callout.length > 0 && selTick) {
              const [x1, y1] = P(cx + Math.cos(selTick.at) * RI, cy + Math.sin(selTick.at) * RI, z0)
              const goLeft = x1 > (view.l + view.r) / 2
              const lx = goLeft ? x1 - 40 : x1 + 40
              const ly = Math.max(view.t + 56, y1 - 62)
              const ex2 = goLeft ? Math.max(view.l + 8, lx - 124) : Math.min(view.r - 8, lx + 124)
              labels.push(
                `<path d="M${x1.toFixed(1)},${(y1 - 8).toFixed(1)} L${lx.toFixed(1)},${ly.toFixed(1)} H${ex2.toFixed(1)}" fill="none" stroke="${ink}0.9)" pointer-events="none"/>`,
              )
              labels.push(`<circle cx="${ex2.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.5" fill="${ink}0.9)" pointer-events="none"/>`)
              callout.forEach((line, k) => {
                labels.push(
                  `<text x="${ex2.toFixed(1)}" y="${(ly - 8 - (callout.length - 1 - k) * 13).toFixed(1)}" fill="${toneOf(line.tone, line.tone === 'ink' ? 0.95 : 0.7)}" font-size="${line.size}" font-weight="${line.weight}" text-anchor="${goLeft ? 'start' : 'end'}" letter-spacing="0.8" font-family='${MONO}' pointer-events="none">${line.text}</text>`,
                )
              })
            }
          }

          out.push(`<g class="body-glitch"><g transform="${m}">${plane.join('')}</g></g>`)
          out.push(...labels)
        }

        if (ringPlan && ringPlan.rings.length > 0 && lv.index === level) {
          const ccx = group.x + group.w / 2
          const ccy = group.y + group.h / 2
          const RD = Math.min(group.w, group.h) * RING_SPAN
          const m = planeMatrix(cam, a, size, z0)

          const plane: string[] = []
          const ringLabels: string[] = []
          ringPlan.rings.forEach((ring, i) => {
            const r = RD * (RING_OUTER - i * 0.26)
            if (r <= 1) return
            const sel = selectedRingKey === ring.key
            const ra = selectedRingKey && !sel ? 0.45 : 1
            const v = Math.max(0, Math.min(1, ring.v))
            const col = toneOf(ring.tone, sel ? 1 : 0.85)
            plane.push(
              `<circle cx="${ccx.toFixed(2)}" cy="${ccy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${dim}${(0.18 * ra).toFixed(2)})" stroke-width="${sel ? 11 : 9}" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
            )
            if (v > 0.002) {
              plane.push(
                `<path d="${worldArc(ccx, ccy, r, RING_START, RING_START + TAU * v, Math.max(8, Math.round(120 * v)))}" fill="none" stroke="${col}" stroke-width="${sel ? 11 : 9}" stroke-linecap="round" opacity="${ra.toFixed(2)}" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
              )
            }
            if (sel) {
              plane.push(
                `<circle cx="${ccx.toFixed(2)}" cy="${ccy.toFixed(2)}" r="${(r + 2.4).toFixed(2)}" fill="none" stroke="${ink}0.4)" stroke-width="1" stroke-dasharray="1.2 2.4" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
              )
            }
            plane.push(
              `<circle cx="${ccx.toFixed(2)}" cy="${ccy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="transparent" stroke-width="20" vector-effect="non-scaling-stroke" pointer-events="stroke" data-iso-ring="${ring.key}" style="cursor:pointer"/>`,
            )

            const ang = RING_START + TAU * v
            const [ex, ey] = P(ccx + Math.cos(ang) * r, ccy + Math.sin(ang) * r, z0)
            const [rox, roy] = P(ccx + Math.cos(ang) * (r + 1), ccy + Math.sin(ang) * (r + 1), z0)
            const rl = Math.hypot(rox - ex, roy - ey) || 1
            const nx = (rox - ex) / rl
            const ny = (roy - ey) / rl
            const off = sel ? 22 : 18
            const ax2 = ex + nx * off
            const ay2 = ey + ny * off
            const goLeft = nx < -0.05
            const fs = sel ? 13 : 12
            ringLabels.push(
              `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="${sel ? 3 : 2.2}" fill="${col}" opacity="${ra.toFixed(2)}" pointer-events="none"/>`,
            )
            ringLabels.push(
              `<path d="M${ex.toFixed(1)},${ey.toFixed(1)}L${ax2.toFixed(1)},${ay2.toFixed(1)}" stroke="${col}" stroke-width="1" opacity="${(0.55 * ra).toFixed(2)}" pointer-events="none"/>`,
            )
            ringLabels.push(
              chipLabel(
                ax2,
                ay2,
                goLeft,
                fs,
                [
                  { text: ring.name, fill: `${ink}0.95)`, weight: 700 },
                  { text: ring.label, fill: col, weight: 700 },
                ],
                ra,
                ` data-iso-ring="${ring.key}" style="cursor:pointer"`,
              ),
            )
            if (sel && ring.caption) {
              ringLabels.push(
                chipLabel(
                  ax2,
                  ay2 + fs + 8,
                  goLeft,
                  10.5,
                  [{ text: ring.caption, fill: `${dim}0.95)`, weight: 500 }],
                  ra,
                  ' pointer-events="none"',
                ),
              )
            }
          })

          out.push(`<g transform="${m}">${plane.join('')}</g>`)
          out.push(...ringLabels)

          const [vx, vy] = P(ccx, ccy, z0)
          out.push(
            `<text x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" fill="${ink}0.95)" font-size="20" font-weight="700" text-anchor="middle" font-family='${MONO}' pointer-events="none">${ringPlan.center.value}</text>`,
          )
          out.push(
            `<text x="${vx.toFixed(1)}" y="${(vy + 12).toFixed(1)}" fill="${dim}0.9)" font-size="8" font-weight="500" letter-spacing="1.4" text-anchor="middle" font-family='${MONO}' pointer-events="none">${ringPlan.center.caption}</text>`,
          )
        }

        const buildings = scene.buildings
          .filter(b => b.groupId === group.id)
          .sort(
            (p, q) =>
              P(p.x + p.w / 2, p.y + p.h / 2, 0)[1] - P(q.x + q.w / 2, q.y + q.h / 2, 0)[1],
          )

        for (const building of buildings) {
          const value = buildingValue(building)
          const sel = selectedBuildingId === building.id
          const ba = ga * (selectedBuildingId && !sel && e < 0.5 ? 0.5 : 1)
          const height = wall(value.v)
          const base: [number, number][] = [
            [building.x, building.y],
            [building.x + building.w, building.y],
            [building.x + building.w, building.y + building.h],
            [building.x, building.y + building.h],
          ]
          const faces = base
            .map((c, i) => {
              const d = base[(i + 1) % 4]
              return { c, d, k: P((c[0] + d[0]) / 2, (c[1] + d[1]) / 2, z0)[1] }
            })
            .sort((p, q) => p.k - q.k)
          const lineA = (sel ? 0.9 : 0.5) * ba
          for (const { c, d } of faces) {
            out.push(
              `<polygon data-iso-building="${building.id}" points="${pt(c[0], c[1], z0)} ${pt(d[0], d[1], z0)} ${pt(d[0], d[1], z0 + height)} ${pt(c[0], c[1], z0 + height)}" fill="${blue}${(0.1 * ba).toFixed(3)})" stroke="${dim}${(lineA * 0.6).toFixed(2)})" stroke-width="0.8" style="cursor:pointer"/>`,
            )
          }
          const roof = base.map(([x, y]) => pt(x, y, z0 + height)).join(' ')
          out.push(
            `<polygon data-iso-building="${building.id}" points="${roof}" fill="${blue}${((sel ? 0.26 : 0.12) * ba).toFixed(3)})" stroke="${value.hot ? `${hot}${(0.8 * ba).toFixed(2)})` : `${ink}${lineA.toFixed(2)})`}" stroke-width="${sel ? 1.6 : 1}" ${sel ? 'filter="url(#isoGlow)"' : ''} style="cursor:pointer"/>`,
          )
          if (sel) {
            let corners = ''
            const L = Math.min(building.w, building.h) * 0.2
            for (const [x, y, sx, sy] of [
              [building.x, building.y, 1, 1],
              [building.x + building.w, building.y, -1, 1],
              [building.x + building.w, building.y + building.h, -1, -1],
              [building.x, building.y + building.h, 1, -1],
            ]) {
              corners += `M${pt(x + sx * L, y, z0 + height)}L${pt(x, y, z0 + height)}L${pt(x, y + sy * L, z0 + height)}`
            }
            out.push(`<path d="${corners}" fill="none" stroke="${ink}0.95)" stroke-width="2.2" pointer-events="none"/>`)
          }
          if (ba > 0.15 && cam.s * building.w > 70) {
            const [lx, ly] = P(building.x + 0.5, building.y + building.h + 3, z0)
            out.push(
              `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="${ink}${(0.62 * ba).toFixed(2)})" font-size="${sel ? 9 : 7.5}" font-weight="600" letter-spacing="1" font-family='${MONO}' pointer-events="none">${building.name}<tspan fill="${value.hot ? `${hot}1)` : `${ink}0.9)`}"${building.name ? ' dx="6"' : ''}>${value.label}</tspan></text>`,
            )
          }

          const showStems = lv.index === level
          if (!showStems) {
            const [gx, gy] = P(building.x + building.w / 2, building.y + building.h / 2, z0 + height)
            out.push(glyph(markGlyph, gx, gy - 12, BUILDING_BOX, value.hot ? `${hot}1)` : `${ink}0.9)`, plate, `data-iso-building="${building.id}" style="cursor:pointer"`, false))
            continue
          }

          const members = scene.stems
            .filter(s => s.buildingId === building.id)
            .sort((p, q) => P(p.x, p.y, 0)[1] - P(q.x, q.y, 0)[1])
          for (const stem of members) {
            const value2 = stemValue(stem)
            const focused = selectedStemId === stem.id
            const sa =
              ba *
              (selectedBuildingId && selectedBuildingId !== building.id ? 0.4 : 1) *
              (selectedStemId && !focused ? 0.55 : 1)
            const len = STEM_MIN_PX + Math.max(0, Math.min(1, value2.v)) * STEM_SPAN_PX
            const [x0, y0] = P(stem.x, stem.y, z0 + height)
            const x1 = x0
            const y1 = y0 - len
            const col = toneOf(value2.tone, 0.92)
            out.push(
              `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${col}" stroke-width="1.2" opacity="${sa.toFixed(2)}" ${value2.dash ? 'stroke-dasharray="2 2"' : ''} pointer-events="none"/>`,
            )
            out.push(
              `<ellipse cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" rx="3.2" ry="1.8" fill="${col}" opacity="${(0.85 * sa).toFixed(2)}" pointer-events="none"/>`,
            )
            if (value2.open && sa > 0.4) {
              for (let k = 0; k < 2; k++) {
                const phase = (time * 0.7 + k * 0.5) % 1
                out.push(
                  `<path d="${ringPath(pt, stem.x, stem.y, 0.8 + phase * 3.4, z0 + height, 36)}" fill="none" stroke="${hot}${((1 - phase) * 0.8 * sa).toFixed(2)})" stroke-width="1.2" pointer-events="none"/>`,
                )
              }
            }
            const by = y1 - STEM_BOX / 2 - 2
            out.push(
              glyph(
                markGlyph,
                x1,
                by,
                STEM_BOX,
                col,
                plate,
                `data-iso-stem="${stem.id}" style="cursor:pointer" opacity="${sa.toFixed(2)}" ${value2.open ? 'filter="url(#isoGlow)"' : ''}`,
                !!value2.dash,
              ),
            )
            const showLabel = focused || selectedBuildingId === building.id
            if (showLabel && value2.label) {
              out.push(
                `<text x="${x1.toFixed(1)}" y="${(by - STEM_BOX / 2 - 6).toFixed(1)}" fill="${col}" opacity="${sa.toFixed(2)}" font-size="9" font-weight="600" text-anchor="middle" font-family='${MONO}' pointer-events="none">${value2.label}</text>`,
              )
            }
            if (focused) {
              const rr = 4.5
              out.push(`<path d="${ringPath(pt, stem.x, stem.y, rr * 0.35, z0 + height, 48)}" fill="none" stroke="${ink}0.95)" stroke-width="1.6" filter="url(#isoGlow)" pointer-events="none"/>`)
              out.push(`<path d="${ringPath(pt, stem.x, stem.y, rr * 0.62, z0 + height, 60)}" fill="none" stroke="${ink}0.5)" pointer-events="none"/>`)
              out.push(`<path d="${ringPath(pt, stem.x, stem.y, rr, z0 + height, 90)}" fill="none" stroke="${ink}0.35)" stroke-dasharray="1.5 4" pointer-events="none"/>`)
              for (let k = 0; k < 3; k++) {
                const ang = -time * 0.6 + k * 2.09
                out.push(
                  `<path d="${ringPath(pt, stem.x, stem.y, rr * 0.62, z0 + height, 16, ang, ang + 0.7)}" fill="none" stroke="${ink}0.95)" stroke-width="2.2" pointer-events="none"/>`,
                )
              }
              if (callout && callout.length > 0) {
                const goLeft = x1 > (view.l + view.r) / 2
                const lx = goLeft ? x1 - 40 : x1 + 40
                const ly = Math.max(view.t + 56, y1 - 62)
                const ex = goLeft ? Math.max(view.l + 8, lx - 124) : Math.min(view.r - 8, lx + 124)
                out.push(
                  `<path d="M${x1.toFixed(1)},${(y1 - 24).toFixed(1)} L${lx.toFixed(1)},${ly.toFixed(1)} H${ex.toFixed(1)}" fill="none" stroke="${ink}0.9)" pointer-events="none"/>`,
                )
                out.push(`<circle cx="${ex.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.5" fill="${ink}0.9)" pointer-events="none"/>`)
                const anchor = goLeft ? 'start' : 'end'
                callout.forEach((line, k) => {
                  out.push(
                    `<text x="${ex.toFixed(1)}" y="${(ly - 8 - (callout.length - 1 - k) * 13).toFixed(1)}" fill="${toneOf(line.tone, line.tone === 'ink' ? 0.95 : 0.7)}" font-size="${line.size}" font-weight="${line.weight}" text-anchor="${anchor}" letter-spacing="0.8" font-family='${MONO}' pointer-events="none">${line.text}</text>`,
                  )
                })
              }
            }
          }
        }
      }

      if (e > 0.02) {
        const [bx, by] = P(lr.x + lr.w, lr.y, z0)
        const [bx2, by2] = P(lr.x + lr.w, lr.y + lr.h, z0)
        const x = Math.min(Math.max(bx, bx2) + 16, view.r - 10)
        const r0 = Math.min(by, by2)
        const r1 = Math.max(by, by2)
        const my = (r0 + r1) / 2
        const on = lv.index === level
        const op = (e * (on ? 1 : 0.6)).toFixed(3)
        out.push(
          `<g data-iso-level="${lv.index}" opacity="${op}" style="cursor:pointer">`
          + `<path d="M${(x - 6).toFixed(1)},${r0.toFixed(1)} H${x.toFixed(1)} V${r1.toFixed(1)} H${(x - 6).toFixed(1)}" fill="none" stroke="${blue}${on ? 0.9 : 0.45})" stroke-width="${on ? 1.4 : 1}"/>`
          + `<rect x="${(x - 160).toFixed(1)}" y="${(my - 20).toFixed(1)}" width="166" height="34" fill="transparent"/>`
          + `<text x="${(x - 10).toFixed(1)}" y="${(my - 5).toFixed(1)}" fill="${ink}${on ? 0.95 : 0.72})" font-size="9.5" font-weight="700" letter-spacing="1.1" text-anchor="end" font-family='${MONO}'>${lv.name}</text>`
          + `<text x="${(x - 10).toFixed(1)}" y="${(my + 8).toFixed(1)}" fill="${dim}0.9)" font-size="8.5" text-anchor="end" font-family='${MONO}'>${lv.caption}</text>`
          + `</g>`,
        )
      }
    }

    return out.join('')
  }, [
    tick, dots, scene, level, chromeRect, marginRect, markGlyph, palette, selectedBuildingId, selectedStemId, selectedGroupId,
    stemValue, buildingValue, callout, ringPlan, dials, selectedRingKey, chrome,
  ])

  const { w, h } = sizeRef.current

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${Math.max(w, 1)} ${Math.max(h, 1)}`}
        className="w-full h-full block"
        style={{ touchAction: locked ? 'auto' : 'none', cursor: locked ? 'default' : 'grab' }}
        onPointerDown={onPointerDown}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  )
})

function planeMatrix(cam: Cam, a: IsoAngles, size: Size, z: number): string {
  const { cx, cy } = { cx: size.w / 2, cy: size.h / 2 }
  const A = cam.s * a.ca
  const B = cam.s * a.sa * a.cp
  const C = -cam.s * a.sa
  const D = cam.s * a.ca * a.cp
  const E = cx - A * cam.x - C * cam.y
  const F = cy - B * cam.x - D * cam.y - cam.s * a.sp * z
  return `matrix(${A.toFixed(4)},${B.toFixed(4)},${C.toFixed(4)},${D.toFixed(4)},${E.toFixed(2)},${F.toFixed(2)})`
}

function worldArc(cx: number, cy: number, r: number, a0: number, a1: number, segments: number): string {
  const n = Math.max(2, segments)
  let d = ''
  for (let i = 0; i <= n; i++) {
    const ang = a0 + ((a1 - a0) * i) / n
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(ang) * r).toFixed(2)},${(cy + Math.sin(ang) * r).toFixed(2)}`
  }
  return d
}

function ringPath(
  pt: (x: number, y: number, z: number) => string,
  cx: number,
  cy: number,
  r: number,
  z: number,
  segments: number,
  from?: number,
  to?: number,
): string {
  const n = segments || 48
  const a0 = from ?? 0
  const a1 = to ?? Math.PI * 2
  let d = ''
  for (let i = 0; i <= n; i++) {
    const ang = a0 + ((a1 - a0) * i) / n
    d += (i ? 'L' : 'M') + pt(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, z)
  }
  return d
}

function glyph(
  path: string,
  cx: number,
  cy: number,
  box: number,
  color: string,
  plate: string,
  attrs: string,
  dash: boolean,
): string {
  const inner = box * 0.64
  const k = inner / 24
  return `<g ${attrs}><rect x="${(cx - box / 2).toFixed(1)}" y="${(cy - box / 2).toFixed(1)}" width="${box.toFixed(1)}" height="${box.toFixed(1)}" rx="${(box * 0.28).toFixed(1)}" fill="${plate}" stroke="${color}" stroke-width="1" ${dash ? 'stroke-dasharray="2 2.2"' : ''}/><path transform="translate(${(cx - inner / 2).toFixed(1)},${(cy - inner / 2).toFixed(1)}) scale(${k.toFixed(3)})" d="${path}" fill="none" stroke="${color}" stroke-width="${(1.1 / k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/></g>`
}
