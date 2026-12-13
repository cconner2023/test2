import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject, PointerEvent as ReactPointerEvent } from 'react'
import { Package, Truck } from 'lucide-react'
import { traceContourPolygons } from '../../lib/tagIndex'
import { beginPointerDrag } from '../../Utilities/GestureUtils'
import type { LocalPropertyItem, LocalPropertyLocation, LocationTag } from '../../Types/PropertyTypes'

export const WORLD_ASPECT = 0.46

const MAX_YAW = (38 * Math.PI) / 180
const MAX_PITCH = (57 * Math.PI) / 180
const SIN_MAX_PITCH = Math.sin(MAX_PITCH)
const INTRO_ZOOM = 0.6
const PALETTE_TOKENS = ['zone-accent', 'primary', 'tertiary', 'themeredred', 'themeyellow', 'themegreen', 'themewhite', 'themewhite2', 'themewhite3'] as const
type PaletteToken = (typeof PALETTE_TOKENS)[number]
type Palette = Record<PaletteToken, [number, number, number]>
const FALLBACK_PALETTE: Palette = {
  'zone-accent': [0, 66, 92],
  primary: [30, 30, 35],
  tertiary: [103, 111, 120],
  themeredred: [170, 65, 65],
  themeyellow: [255, 194, 34],
  themegreen: [96, 146, 92],
  themewhite: [255, 251, 251],
  themewhite2: [240, 242, 245],
  themewhite3: [255, 251, 251],
}

function parseRgb(raw: string): [number, number, number] | null {
  const v = raw.trim()
  const hex = v.match(/^#([0-9a-f]{3,8})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const fn = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3])]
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
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const FLOOR_GAP = 0.55
const EMPTY_GEOM: { pathD: string; verts: [number, number][] } = { pathD: '', verts: [] }
const DOT_BUDGET = 10000
const FLOOR_LABEL_PITCH = 34
const FLOOR_LABEL_W = 110
const FILL = 0.8
const TARGET_AREA = 0.55
const PAD = 12
const STEM_ALLOWANCE = 44
const TAP_SLOP = 8
const MINE_RGB = '59,130,246'
const SHIFT_MAX_ZOOM = 2.5
const SHIFT_MAX_SPAN = 1.25

type Rect = { x: number; y: number; width: number; height: number }
export type Cam = { x: number; y: number; s: number }

export interface IsoFrameOpts {
  smooth?: boolean
  bottomInset?: number
  leftInset?: number
  targetId?: string | null
}

export interface IsoViewHandle {
  frame: (rect: Rect, opts?: IsoFrameOpts) => Promise<boolean>
  zoomBy: (factor: number) => void
  getCamera: () => Cam
  setCamera: (cam: Cam) => void
  isUserAdjusted: () => boolean
  canShift: (rect: Rect, opts?: IsoFrameOpts) => boolean
}

interface PropertyIsoViewProps {
  tags: LocationTag[]
  locations: LocalPropertyLocation[]
  items: LocalPropertyItem[]
  issues: Map<string, string>
  okIds?: Set<string>
  mineIds?: Set<string>
  rootLocationId: string | null
  selectedZoneId: string | null
  focusedItemId: string | null
  explodeContainerId: string | null
  activeFloorId: string | null
  photoMap?: Map<string, string>
  traceOn: boolean
  traceAnchorRef?: RefObject<HTMLElement | null>
  onZoneTap: (targetId: string) => void
  onItemTap: (item: LocalPropertyItem) => void
  onSelectFloor: (id: string) => void
  onBackgroundTap: () => void
  onScaleChange?: (scale: number) => void
  visibleBeforeFrame?: boolean
  flat?: boolean
  editing?: boolean
  editCanvasId?: string | null
}

interface Pending {
  rect: Rect
  opts: IsoFrameOpts
  resolve: (done: boolean) => void
}

interface Stem {
  key: string
  kind: 'zone' | 'item'
  id: string
  x: number
  y: number
  z: number
  px: number
  label: string
  vehicle: boolean
  hot: boolean
  ok: boolean
  mine: boolean
  dim: boolean
}

interface Drawable {
  z: number
  order: number
  node: ReactNode
}

function levelRanks(locations: LocalPropertyLocation[], containerId: string | null): Map<string, number> {
  const out = new Map<string, number>()
  if (!containerId) return out
  const levels = locations.filter((l) => l.parent_id === containerId && l.kind === 'level' && !l.deleted_at)
  const up = levels.filter((l) => (l.ordinal ?? 0) >= 0).sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))
  const down = levels.filter((l) => (l.ordinal ?? 0) < 0).sort((a, b) => (b.ordinal ?? 0) - (a.ordinal ?? 0))
  up.forEach((l, i) => out.set(l.id, i + 1))
  down.forEach((l, i) => out.set(l.id, -(i + 1)))
  return out
}

function niceStep(raw: number): number {
  return Math.pow(2, Math.round(Math.log2(Math.max(raw, 1e-6))))
}

function fmtCount(n: number): string {
  return n >= 10000 ? `${Math.round(n / 1000)}k` : String(n)
}

export const PropertyIsoView = forwardRef<IsoViewHandle, PropertyIsoViewProps>(function PropertyIsoView(props, ref) {
  const {
    tags, locations, items, issues, okIds, mineIds, rootLocationId, selectedZoneId, focusedItemId, explodeContainerId,
    activeFloorId, photoMap, traceOn, traceAnchorRef, onZoneTap, onItemTap, onSelectFloor, onBackgroundTap, onScaleChange, visibleBeforeFrame,
    flat = false, editing = false, editCanvasId = null,
  } = props

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [, setTick] = useState(0)
  const [ready, setReady] = useState(!!visibleBeforeFrame)
  const readyRef = useRef(false)
  const visibleAtMountRef = useRef(!!visibleBeforeFrame)
  const redraw = useCallback(() => setTick((n) => (n + 1) % 1_000_000), [])
  const drawRafRef = useRef<number | null>(null)
  const reducedRef = useRef(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const scaleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const sizeRef = useRef({ w: 0, h: 0 })
  const camRef = useRef<Cam>({ x: WORLD_ASPECT / 2, y: 0.5, s: 400 })
  const camTRef = useRef<Cam>({ ...camRef.current })
  const eRef = useRef(explodeContainerId ? 1 : 0)
  const eTRef = useRef(eRef.current)
  const eContainerRef = useRef<string | null>(explodeContainerId)
  const tRef = useRef(flat ? 1 : 0)
  const tTRef = useRef(tRef.current)
  const rafRef = useRef<number | null>(null)
  const lastTsRef = useRef(0)
  const waitersRef = useRef<((done: boolean) => void)[]>([])
  const queuedRef = useRef<Pending | null>(null)
  const queuedRafRef = useRef<number | null>(null)
  const lastFrameRef = useRef<{ rect: Rect; opts: IsoFrameOpts } | null>(null)
  const onScaleRef = useRef(onScaleChange)
  onScaleRef.current = onScaleChange
  const settledRef = useRef(true)
  const userAdjustedRef = useRef(false)
  const animUntilRef = useRef(0)
  const appearRef = useRef(new Map<string, number>())
  const activeFloorRef = useRef<string | null>(activeFloorId)
  const [palette, setPalette] = useState<Palette>(FALLBACK_PALETTE)

  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations])
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const zoneTags = useMemo(() => tags.filter((t) => t.target_type === 'location' && (t.width ?? 0) > 0 && (t.height ?? 0) > 0), [tags])
  const itemTags = useMemo(() => tags.filter((t) => t.target_type === 'item'), [tags])
  const tagByTarget = useMemo(() => new Map(zoneTags.map((t) => [t.target_id, t])), [zoneTags])

  const zoneGeom = useMemo(() => {
    const out = new Map<string, { pathD: string; verts: [number, number][] }>()
    for (const tg of zoneTags) {
      const w = tg.width ?? 0
      const h = tg.height ?? 0
      const polys: [number, number][][] = tg.rects && tg.rects.length > 0
        ? traceContourPolygons(tg.rects).map((poly) => poly.map(([px, py]) => [tg.x + px * w, tg.y + py * h] as [number, number]))
        : [[[tg.x, tg.y], [tg.x + w, tg.y], [tg.x + w, tg.y + h], [tg.x, tg.y + h]]]
      const pathD = polys.map((poly) => poly.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ') + ' Z').join(' ')
      const seen = new Set<string>()
      const verts: [number, number][] = []
      for (const poly of polys) {
        for (const pt of poly) {
          const k = `${pt[0]},${pt[1]}`
          if (seen.has(k)) continue
          seen.add(k)
          verts.push(pt)
        }
      }
      out.set(tg.id, { pathD, verts })
    }
    return out
  }, [zoneTags])

  const stats = useMemo(() => {
    const out = new Map<string, { qty: number; hot: boolean; mine: boolean }>()
    for (const it of items) {
      if (it.deleted_at || it.turned_in_at) continue
      const hot = issues.has(it.id)
      const mine = !!mineIds?.has(it.id)
      let cur: string | null = it.location_id
      let guard = 0
      while (cur && guard++ < 64) {
        const s = out.get(cur) ?? { qty: 0, hot: false, mine: false }
        s.qty += it.quantity
        s.hot = s.hot || hot
        s.mine = s.mine || mine
        out.set(cur, s)
        cur = locById.get(cur)?.parent_id ?? null
      }
    }
    return out
  }, [items, issues, mineIds, locById])

  const live = useRef({ tagByTarget, locations, rootLocationId, explodeContainerId, itemTags })
  live.current = { tagByTarget, locations, rootLocationId, explodeContainerId, itemTags }

  const makeZ = useCallback((e: number, containerId: string | null) => {
    const { tagByTarget: byTarget, locations: locs, rootLocationId: root } = live.current
    const ranks = levelRanks(locs, containerId)
    const containerTag = containerId ? byTarget.get(containerId) : undefined
    const gap = containerTag ? Math.max((containerTag.width ?? 0) * WORLD_ASPECT, containerTag.height ?? 0) * FLOOR_GAP : 0
    const cache = new Map<string, number>()
    const zOfTag = (tag: LocationTag, guard = 0): number => {
      const hit = cache.get(tag.id)
      if (hit !== undefined) return hit
      let z = tag.location_id === root || guard > 64 ? 0 : planeZ(tag.location_id, guard + 1)
      if (containerId && tag.location_id === containerId && ranks.has(tag.target_id)) z += (ranks.get(tag.target_id) ?? 0) * gap * e
      cache.set(tag.id, z)
      return z
    }
    const planeZ = (canvasId: string, guard = 0): number => {
      if (canvasId === root) return 0
      const t = byTarget.get(canvasId)
      return t ? zOfTag(t, guard) : 0
    }
    return { zOfTag, planeZ, ranks, gap }
  }, [])

  const measure = useCallback(() => {
    const el = wrapRef.current
    if (!el) return sizeRef.current
    sizeRef.current = { w: el.clientWidth, h: el.clientHeight }
    return sizeRef.current
  }, [])

  const settleWaiters = useCallback((done: boolean) => {
    const ws = waitersRef.current
    waitersRef.current = []
    for (const w of ws) w(done)
  }, [])

  const loop = useCallback((ts: number) => {
    const dt = Math.min(0.2, lastTsRef.current ? (ts - lastTsRef.current) / 1000 : 0.016)
    lastTsRef.current = ts
    const k = reducedRef.current ? 1 : 1 - Math.exp(-dt * 7.5)
    const c = camRef.current
    const ct = camTRef.current
    const ls = Math.log(c.s) + (Math.log(ct.s) - Math.log(c.s)) * k
    const next = { x: c.x + (ct.x - c.x) * k, y: c.y + (ct.y - c.y) * k, s: Math.exp(ls) }
    eRef.current += (eTRef.current - eRef.current) * k
    tRef.current += (tTRef.current - tRef.current) * k
    const { h } = sizeRef.current
    const posDone = Math.hypot((ct.x - next.x) * next.s, (ct.y - next.y) * next.s) < 0.5
    const scaleDone = Math.abs(Math.log(ct.s / next.s)) < 0.002
    const eDone = Math.abs(eTRef.current - eRef.current) < 0.002
    const tDone = Math.abs(tTRef.current - tRef.current) < 0.002
    if (posDone && scaleDone && eDone && tDone) {
      camRef.current = { ...ct }
      eRef.current = eTRef.current
      tRef.current = tTRef.current
      if (eRef.current === 0) eContainerRef.current = live.current.explodeContainerId
      redraw()
      if (!settledRef.current) {
        settledRef.current = true
        settleWaiters(true)
        if (h > 0) onScaleRef.current?.(camRef.current.s / h)
      }
      if (!reducedRef.current && performance.now() < animUntilRef.current) {
        rafRef.current = requestAnimationFrame(loop)
        return
      }
      rafRef.current = null
      lastTsRef.current = 0
      return
    }
    settledRef.current = false
    camRef.current = next
    if (waitersRef.current.length > 0) {
      const near = Math.hypot((ct.x - next.x) * next.s, (ct.y - next.y) * next.s) < 24 && Math.abs(Math.log(ct.s / next.s)) < 0.06 && Math.abs(tTRef.current - tRef.current) < 0.03
      if (near) settleWaiters(true)
    }
    redraw()
    rafRef.current = requestAnimationFrame(loop)
  }, [redraw, settleWaiters])

  const kick = useCallback(() => {
    if (rafRef.current == null) {
      lastTsRef.current = 0
      rafRef.current = requestAnimationFrame(loop)
    }
  }, [loop])

  useEffect(() => {
    if (animUntilRef.current > performance.now()) kick()
  })

  const minScale = () => Math.max(40, sizeRef.current.h * 0.25)
  const maxScale = () => Math.max(400, sizeRef.current.h * 100)
  const clampS = (s: number) => Math.min(maxScale(), Math.max(minScale(), s))

  const computeTarget = useCallback((rect: Rect, opts: IsoFrameOpts): Cam | null => {
    const { w: W, h: H } = measure()
    if (!W || !H || !rect.width || !rect.height) return null
    const yaw = MAX_YAW * (1 - tTRef.current)
    const pitch = MAX_PITCH * (1 - tTRef.current)
    const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
    const { explodeContainerId: exId, tagByTarget: byTarget, itemTags: its } = live.current
    const zz = makeZ(exId ? 1 : 0, exId)
    let z0 = 0
    let z1 = 0
    const tid = opts.targetId ?? null
    if (tid) {
      const zoneTag = byTarget.get(tid)
      if (zoneTag) {
        z0 = zz.zOfTag(zoneTag)
        z1 = z0
        if (tid === exId && zz.ranks.size > 0) {
          const ranks = [...zz.ranks.values()]
          z1 = z0 + Math.max(0, ...ranks) * zz.gap
          z0 = z0 + Math.min(0, ...ranks) * zz.gap
        }
      } else {
        const pin = its.find((t) => t.target_id === tid)
        if (pin) { z0 = zz.planeZ(pin.location_id); z1 = z0 }
      }
    }
    const top = PAD + (tTRef.current > 0.5 ? 0 : STEM_ALLOWANCE)
    const bottom = H - (opts.bottomInset ?? 0) - PAD
    const left = Math.min(opts.leftInset ?? 0, W / 2) + PAD
    const right = W - PAD
    const bandW = Math.max(40, right - left)
    const bandH = Math.max(40, bottom - top)
    const cx = (rect.x + rect.width / 2) * WORLD_ASPECT
    const cy = rect.y + rect.height / 2
    const xs: number[] = []
    const ys: number[] = []
    for (const Z of [z0, z1]) {
      for (const [X, Y] of [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y + rect.height]]) {
        const dx = X * WORLD_ASPECT - cx
        const dy = Y - cy
        xs.push(dx * ca - dy * sa)
        ys.push((dx * sa + dy * ca) * cp - Z * sp)
      }
    }
    const bw = Math.max(1e-6, Math.max(...xs) - Math.min(...xs))
    const bh = Math.max(1e-6, Math.max(...ys) - Math.min(...ys))
    const fit = Math.min((FILL * bandW) / bw, (FILL * bandH) / bh)
    const footprint = rect.width * WORLD_ASPECT * rect.height * cp + Math.abs(z1 - z0) * sp * bw
    const areaFit = footprint > 1e-9 ? Math.sqrt((TARGET_AREA * bandW * bandH) / footprint) : fit
    const tightFit = Math.min(bandW / bw, bandH / bh)
    const s = clampS(tid ? Math.min(Math.max(fit, areaFit), tightFit) : fit)
    const mx = (Math.max(...xs) + Math.min(...xs)) / 2
    const my = (Math.max(...ys) + Math.min(...ys)) / 2
    const bx = (left + right) / 2
    const by = (top + bottom) / 2
    const u = mx - (bx - W / 2) / s
    const v = (my - (by - H / 2) / s) / Math.max(cp, 0.2)
    return { x: cx + u * ca + v * sa, y: cy - u * sa + v * ca, s }
  }, [makeZ, measure])

  const applyQueued = useCallback(() => {
    queuedRafRef.current = null
    const q = queuedRef.current
    if (!q) return
    const { w, h } = measure()
    if (!w || !h) return
    queuedRef.current = null
    const target = computeTarget(q.rect, q.opts)
    if (!target) { q.resolve(false); return }
    lastFrameRef.current = { rect: q.rect, opts: q.opts }
    settledRef.current = false
    userAdjustedRef.current = false
    camTRef.current = target
    waitersRef.current.push(q.resolve)
    if (q.opts.smooth === false || (!readyRef.current && visibleAtMountRef.current)) {
      camRef.current = { ...target }
      eRef.current = eTRef.current
    } else if (!readyRef.current) {
      camRef.current = { ...target, s: target.s * INTRO_ZOOM }
      eRef.current = eTRef.current
    }
    if (!readyRef.current) {
      readyRef.current = true
      setReady(true)
    }
    kick()
  }, [computeTarget, kick, measure])

  const frame = useCallback((rect: Rect, opts: IsoFrameOpts = {}) => new Promise<boolean>((resolve) => {
    if (queuedRef.current) queuedRef.current.resolve(false)
    settleWaiters(false)
    queuedRef.current = { rect, opts, resolve }
    if (queuedRafRef.current == null) queuedRafRef.current = requestAnimationFrame(applyQueued)
  }), [applyQueued, settleWaiters])

  useEffect(() => {
    if (queuedRef.current && queuedRafRef.current == null) queuedRafRef.current = requestAnimationFrame(applyQueued)
    kick()
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      lastTsRef.current = 0
      if (queuedRafRef.current != null) cancelAnimationFrame(queuedRafRef.current)
      queuedRafRef.current = null
      if (drawRafRef.current != null) cancelAnimationFrame(drawRafRef.current)
      drawRafRef.current = null
      if (scaleTimerRef.current) clearTimeout(scaleTimerRef.current)
      scaleTimerRef.current = null
    }
  }, [applyQueued, kick])

  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => {
      reducedRef.current = mq.matches
      const svg = svgRef.current
      if (!svg) return
      if (mq.matches) { svg.pauseAnimations(); svg.setCurrentTime(0) } else svg.unpauseAnimations()
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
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

  const cancelCamera = useCallback(() => {
    if (queuedRef.current) { queuedRef.current.resolve(false); queuedRef.current = null }
    settleWaiters(false)
    camTRef.current = { ...camRef.current }
  }, [settleWaiters])

  const angles = () => {
    const yaw = MAX_YAW * (1 - tRef.current)
    const pitch = MAX_PITCH * (1 - tRef.current)
    return { ca: Math.cos(yaw), sa: Math.sin(yaw), cp: Math.max(Math.cos(pitch), 0.2) }
  }

  const reportScale = useCallback(() => {
    const h = sizeRef.current.h
    if (h > 0) onScaleRef.current?.(camRef.current.s / h)
  }, [])

  const reportScaleSoon = useCallback(() => {
    if (scaleTimerRef.current) clearTimeout(scaleTimerRef.current)
    scaleTimerRef.current = setTimeout(() => { scaleTimerRef.current = null; reportScale() }, 150)
  }, [reportScale])

  const scheduleRedraw = useCallback(() => {
    if (rafRef.current != null || drawRafRef.current != null) return
    drawRafRef.current = requestAnimationFrame(() => {
      drawRafRef.current = null
      redraw()
    })
  }, [redraw])

  const panBy = useCallback((dxs: number, dys: number) => {
    userAdjustedRef.current = true
    const c = camRef.current
    const { ca, sa, cp } = angles()
    const rx = -dxs / c.s
    const ry = -dys / (c.s * cp)
    camRef.current = { x: c.x + rx * ca + ry * sa, y: c.y - rx * sa + ry * ca, s: c.s }
    camTRef.current = { ...camRef.current }
    scheduleRedraw()
  }, [scheduleRedraw])

  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    userAdjustedRef.current = true
    const { w: W, h: H } = sizeRef.current
    const c = camRef.current
    const { ca, sa, cp } = angles()
    const inv = (s: number) => {
      const rx = (px - W / 2) / s
      const ry = (py - H / 2) / (s * cp)
      return { dx: rx * ca + ry * sa, dy: -rx * sa + ry * ca }
    }
    const a = inv(c.s)
    const wx = c.x + a.dx
    const wy = c.y + a.dy
    const s2 = clampS(c.s * factor)
    const b = inv(s2)
    camRef.current = { x: wx - b.dx, y: wy - b.dy, s: s2 }
    camTRef.current = { ...camRef.current }
    scheduleRedraw()
  }, [scheduleRedraw])

  useImperativeHandle(ref, () => ({
    frame,
    zoomBy(factor: number) {
      cancelCamera()
      const { w, h } = measure()
      zoomAt(w / 2, h / 2, factor)
      reportScale()
    },
    getCamera() {
      return { ...camTRef.current }
    },
    setCamera(next: Cam) {
      if (queuedRef.current) { queuedRef.current.resolve(false); queuedRef.current = null }
      settleWaiters(false)
      camRef.current = { ...next }
      camTRef.current = { ...next }
      tRef.current = tTRef.current
      settledRef.current = true
      userAdjustedRef.current = false
      redraw()
      reportScaleSoon()
    },
    isUserAdjusted() {
      return userAdjustedRef.current
    },
    canShift(rect: Rect, opts: IsoFrameOpts = {}) {
      const { w: W, h: H } = measure()
      if (!W || !H) return false
      const target = computeTarget(rect, opts)
      if (!target) return false
      const c = camRef.current
      const ratio = target.s / c.s
      if (ratio > SHIFT_MAX_ZOOM || ratio < 1 / SHIFT_MAX_ZOOM) return false
      return Math.hypot(target.x - c.x, target.y - c.y) * c.s <= Math.max(W, H) * SHIFT_MAX_SPAN
    },
  }), [frame, cancelCamera, measure, zoomAt, reportScale, reportScaleSoon, settleWaiters, redraw, computeTarget])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const obs = new ResizeObserver(() => {
      measure()
      if (queuedRef.current && queuedRafRef.current == null) queuedRafRef.current = requestAnimationFrame(applyQueued)
      redraw()
    })
    obs.observe(el)
    measure()
    return () => obs.disconnect()
  }, [measure, redraw, applyQueued])

  useEffect(() => {
    tTRef.current = flat ? 1 : 0
    kick()
  }, [flat, kick])

  useEffect(() => {
    eTRef.current = explodeContainerId ? 1 : 0
    if (explodeContainerId) {
      if (eContainerRef.current !== explodeContainerId) eRef.current = 0
      eContainerRef.current = explodeContainerId
    }
    kick()
  }, [explodeContainerId, kick])

  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const gestureRef = useRef<{ sx: number; sy: number; moved: boolean; pinched: boolean; lastDist: number; lastMid: { x: number; y: number } } | null>(null)

  const local = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }

  const drive = useRef<{
    move: (x: number, y: number, ev: PointerEvent) => void
    end: (x: number, y: number, id: number, cancelled: boolean) => void
  }>({ move: () => {}, end: () => {} })

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const id = e.pointerId
    const p = local(e)
    pointersRef.current.set(id, p)
    if (pointersRef.current.size === 1) {
      gestureRef.current = { sx: p.x, sy: p.y, moved: false, pinched: false, lastDist: 0, lastMid: p }
    } else if (pointersRef.current.size === 2 && gestureRef.current) {
      const [a, b] = [...pointersRef.current.values()]
      gestureRef.current.pinched = true
      gestureRef.current.lastDist = Math.hypot(a.x - b.x, a.y - b.y)
      gestureRef.current.lastMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      cancelCamera()
    }
    beginPointerDrag(e, {
      onMove: (x, y, ev) => drive.current.move(x, y, ev),
      onEnd: (x, y) => drive.current.end(x, y, id, false),
      onCancel: (x, y) => drive.current.end(x, y, id, true),
    })
  }

  const driveMove = (x: number, y: number, ev: PointerEvent) => {
    const g = gestureRef.current
    if (!g || !pointersRef.current.has(ev.pointerId)) return
    const prev = pointersRef.current.get(ev.pointerId)!
    const p = local({ clientX: x, clientY: y })
    pointersRef.current.set(ev.pointerId, p)
    if (pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      if (g.lastDist > 0) {
        panBy(mid.x - g.lastMid.x, mid.y - g.lastMid.y)
        zoomAt(mid.x, mid.y, dist / g.lastDist)
      }
      g.lastDist = dist
      g.lastMid = mid
      g.moved = true
      return
    }
    if (!g.moved && Math.hypot(p.x - g.sx, p.y - g.sy) > TAP_SLOP) {
      g.moved = true
      cancelCamera()
    }
    if (g.moved && !g.pinched) panBy(p.x - prev.x, p.y - prev.y)
  }

  const driveEnd = (x: number, y: number, id: number, cancelled: boolean) => {
    const g = gestureRef.current
    pointersRef.current.delete(id)
    if (pointersRef.current.size > 0) {
      if (g && pointersRef.current.size === 1) {
        const [only] = [...pointersRef.current.values()]
        g.lastMid = only
        g.lastDist = 0
      }
      return
    }
    gestureRef.current = null
    if (!g) return
    if (g.moved || g.pinched) { reportScale(); return }
    if (cancelled) return
    const hit = document.elementFromPoint(x, y)?.closest('[data-iso-item],[data-iso-floor],[data-iso-zone]') as HTMLElement | SVGElement | null
    const ds = hit?.dataset
    if (ds?.isoItem) {
      const it = itemById.get(ds.isoItem)
      if (it) onItemTap(it)
    } else if (ds?.isoFloor) {
      onSelectFloor(ds.isoFloor)
    } else if (ds?.isoZone) {
      onZoneTap(ds.isoZone)
    } else {
      onBackgroundTap()
    }
  }

  drive.current = { move: driveMove, end: driveEnd }

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      cancelCamera()
      const p = local(e)
      const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 40)
      if (e.ctrlKey) zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.01))
      else if (mouseWheel) zoomAt(p.x, p.y, Math.exp(-(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY) * 0.0025))
      else panBy(-e.deltaX, -e.deltaY)
      reportScaleSoon()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [cancelCamera, zoomAt, panBy, reportScaleSoon])

  const col = (token: PaletteToken, alpha = 1) => {
    const [r, g, b] = palette[token]
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
  }
  const HOT = col('themeredred')
  const OK = col('themegreen')
  const INK = col('primary', 0.92)
  const INK_DIM = col('tertiary', 0.6)
  const SEL = col('themeyellow')
  const MINE = `rgba(${MINE_RGB},1)`
  const MINE_DIM = `rgba(${MINE_RGB},0.45)`

  const bg = useMemo(() => {
    const paint = (token: PaletteToken, alpha: number) => {
      const [r, g, b] = palette[token]
      return `rgba(${r},${g},${b},${alpha})`
    }
    const roots = zoneTags.filter((tg) => tg.location_id === rootLocationId)
    const bx0 = roots.length ? Math.min(...roots.map((r) => r.x)) : 0
    const by0 = roots.length ? Math.min(...roots.map((r) => r.y)) : 0
    const bx1 = roots.length ? Math.max(...roots.map((r) => r.x + (r.width ?? 0))) : 1
    const by1 = roots.length ? Math.max(...roots.map((r) => r.y + (r.height ?? 0))) : 1
    const ccx = ((bx0 + bx1) / 2) * WORLD_ASPECT
    const ccy = (by0 + by1) / 2
    const R = Math.hypot((bx1 - bx0) * WORLD_ASPECT, by1 - by0) * 0.62
    const arc = (r: number, a0: number, a1: number, n: number) => {
      let d = ''
      for (let i = 0; i <= n; i++) {
        const ang = a0 + ((a1 - a0) * i) / n
        d += `${i ? 'L' : 'M'}${ccx + Math.cos(ang) * r} ${ccy + Math.sin(ang) * r}`
      }
      return d
    }
    let dashes = ''
    for (let i = 0; i < 90; i++) dashes += arc(R, (i / 90) * Math.PI * 2, ((i + 0.35) / 90) * Math.PI * 2, 2)
    let ticks = ''
    for (let i = 0; i < 96; i++) {
      const ang = (i / 96) * Math.PI * 2
      const r1 = i % 8 === 0 ? R * 1.18 : R * 1.14
      ticks += `M${ccx + Math.cos(ang) * R * 1.12} ${ccy + Math.sin(ang) * R * 1.12}L${ccx + Math.cos(ang) * r1} ${ccy + Math.sin(ang) * r1}`
    }
    const spin = (dur: string, dir: 1 | -1) => (
      <animateTransform attributeName="transform" type="rotate" from={`0 ${ccx} ${ccy}`} to={`${360 * dir} ${ccx} ${ccy}`} dur={dur} repeatCount="indefinite" />
    )
    const rings = (
      <>
        <g>
          <path d={dashes} fill="none" stroke={paint('zone-accent', 0.22)} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {spin('120s', -1)}
        </g>
        <circle cx={ccx} cy={ccy} r={R * 1.12} fill="none" stroke={paint('zone-accent', 0.14)} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <g>
          <path d={ticks} stroke={paint('zone-accent', 0.3)} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {spin('240s', 1)}
        </g>
        <g>
          {[0, 2.1, 4.2].map((a0) => (
            <path key={a0} d={arc(R, a0, a0 + 0.5, 24)} fill="none" stroke={paint('zone-accent', 0.55)} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          ))}
          {spin('40s', 1)}
        </g>
      </>
    )
    return { bx0, by0, bx1, by1, ccx, ccy, R, rings }
  }, [zoneTags, rootLocationId, palette])

  const now = performance.now()
  const growOf = (key: string) => {
    let t0 = appearRef.current.get(key)
    if (t0 === undefined) {
      t0 = reducedRef.current ? now - 520 : now
      appearRef.current.set(key, t0)
      animUntilRef.current = Math.max(animUntilRef.current, now + 700)
    }
    const u = Math.min(1, (now - t0) / 520)
    const c1 = 1.7
    return 1 + (c1 + 1) * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2)
  }

  const { w: W, h: H } = sizeRef.current
  const yaw = MAX_YAW * (1 - tRef.current)
  const pitch = MAX_PITCH * (1 - tRef.current)
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cam = camRef.current
  const s = cam.s
  const lift = sp / SIN_MAX_PITCH
  const dotStep = niceStep(Math.max(22 / s, Math.sqrt(((bg.bx1 - bg.bx0) * WORLD_ASPECT + 1.2) * (bg.by1 - bg.by0 + 1.2) / DOT_BUDGET)))
  const dots = useMemo(() => {
    const x0 = Math.floor((bg.bx0 * WORLD_ASPECT - 0.6) / dotStep) * dotStep
    const y0 = Math.floor((bg.by0 - 0.6) / dotStep) * dotStep
    const x1 = bg.bx1 * WORLD_ASPECT + 0.6
    const y1 = bg.by1 + 0.6
    let d = ''
    for (let gx = x0; gx <= x1; gx += dotStep) {
      const sx = gx.toFixed(4)
      for (let gy = y0; gy <= y1; gy += dotStep) {
        const sy = gy.toFixed(4)
        d += `M${sx} ${sy}L${sx} ${sy}`
      }
    }
    return d
  }, [bg, dotStep])
  const animating = eRef.current > 0.002
  const fanId = explodeContainerId ?? (animating ? eContainerRef.current : null)
  const exId = editing ? null : fanId
  if (activeFloorId) activeFloorRef.current = activeFloorId
  const activeFloor = editing ? null : activeFloorId ?? (animating ? activeFloorRef.current : null)
  const zz = makeZ(eRef.current, fanId)
  const ranks = zz.ranks

  const P = (X: number, Y: number, Z: number): [number, number] => {
    const dx = X - cam.x
    const dy = Y - cam.y
    return [W / 2 + (dx * ca - dy * sa) * s, H / 2 + ((dx * sa + dy * ca) * cp - Z * sp) * s]
  }
  const PT = (x: number, y: number, Z: number) => P(x * WORLD_ASPECT, y, Z)
  const f1 = (n: number) => n.toFixed(1)
  const planeMatrix = (Z: number, tagSpace: boolean) => {
    const a = s * ca, b = s * sa * cp, c = -s * sa, d = s * ca * cp
    const e = W / 2 - s * (cam.x * ca - cam.y * sa)
    const f = H / 2 - s * ((cam.x * sa + cam.y * ca) * cp + Z * sp)
    return `matrix(${a} ${b} ${c} ${d} ${e} ${f})${tagSpace ? ` scale(${WORLD_ASPECT} 1)` : ''}`
  }

  const hiddenIds = new Set<string>()
  if (exId) {
    if (activeFloor && activeFloor !== exId) {
      for (const tg of tags) if (tg.location_id === exId && !ranks.has(tg.target_id)) hiddenIds.add(tg.target_id)
    }
  }
  const hiddenCache = new Map<string, boolean>()
  const isHiddenId = (id: string, guard = 0): boolean => {
    if (hiddenIds.has(id)) return true
    if (id === rootLocationId || guard > 64) return false
    const hit = hiddenCache.get(id)
    if (hit !== undefined) return hit
    const tg = tagByTarget.get(id)
    const v = tg ? isHiddenId(tg.location_id, guard + 1) : false
    hiddenCache.set(id, v)
    return v
  }
  const tagHidden = (tg: LocationTag) => hiddenIds.has(tg.target_id) || (tg.location_id !== rootLocationId && isHiddenId(tg.location_id))
  const editCanvas = editing ? (editCanvasId ?? rootLocationId) : null
  const underEdit = (tg: LocationTag): boolean => {
    if (!editCanvas) return false
    let cur: string | null = tg.location_id
    let guard = 0
    while (cur && guard++ < 64) {
      if (cur === editCanvas) return true
      if (cur === rootLocationId) return false
      cur = tagByTarget.get(cur)?.location_id ?? null
    }
    return false
  }

  const focusSet = new Set<string>()
  if (selectedZoneId) {
    let cur: string | null = selectedZoneId
    let guard = 0
    while (cur && guard++ < 64) {
      focusSet.add(cur)
      cur = tagByTarget.get(cur)?.location_id ?? null
    }
  }
  const inFocus = (tg: LocationTag): boolean => {
    if (!selectedZoneId) return true
    if (focusSet.has(tg.target_id)) return true
    if (exId && (tg.target_id === exId || ranks.has(tg.target_id))) return true
    let cur: string | null = tg.location_id
    let guard = 0
    while (cur && guard++ < 64) {
      if (cur === selectedZoneId) return true
      cur = tagByTarget.get(cur)?.location_id ?? null
    }
    return false
  }

  const drawables: Drawable[] = []
  let order = 0
  const defs: ReactNode[] = []
  const labels: ReactNode[] = []

  const exploded = !!exId && eRef.current > 0.02
  const floorPlate = (id: string) => exploded && (id === exId || ranks.has(id))
  const rankVals = [...ranks.values()]
  const topRank = rankVals.length > 0 ? Math.max(0, ...rankVals) : 0
  const botRank = rankVals.length > 0 ? Math.min(0, ...rankVals) : 0
  const pitchZ = zz.gap * eRef.current
  const activeRank = activeFloor ? ranks.get(activeFloor) ?? (activeFloor === exId ? 0 : null) : null
  const floorRank = (id: string): number | null => ranks.get(id) ?? (id === exId ? 0 : null)

  for (const tg of zoneTags) {
    if (tagHidden(tg) || underEdit(tg)) continue
    const z0 = zz.zOfTag(tg)
    const loc = locById.get(tg.target_id)
    const framed = editing && tg.target_id === selectedZoneId
    const sel = !editing && tg.target_id === selectedZoneId
    const plate = floorPlate(tg.target_id)
    const active = plate && tg.target_id === activeFloor
    const rank = plate ? floorRank(tg.target_id) : null
    const ghost = rank !== null && activeRank !== null && rank > activeRank
    const alpha = inFocus(tg) ? 1 : 0.32
    const plateAlpha = plate && !active ? 0.55 : 1
    const a = alpha * plateAlpha
    const { pathD, verts } = zoneGeom.get(tg.id) ?? EMPTY_GEOM
    const wallPx = plate ? 4 : 7
    const wallZ = (wallPx * lift) / s
    const photo = photoMap?.get(tg.target_id)
    const clipId = `iso-clip-${tg.id}`
    if (photo) {
      defs.push(
        <clipPath key={clipId} id={clipId} clipPathUnits="userSpaceOnUse">
          <path d={pathD} />
        </clipPath>,
      )
    }
    const fill = plate
      ? col('themewhite2', (active ? 0.94 : ghost ? 0.1 : 0.45) * eRef.current)
      : sel ? col('themeyellow', 0.16 * a) : col('zone-accent', 0.07 * a)
    const edgeStrong = sel ? col('themeyellow', 0.95 * a) : col('zone-accent', (active || framed ? 0.95 : 0.7) * a)
    const edgeSoft = col('zone-accent', 0.3 * a)
    let verticals = ''
    if (wallZ > 0) {
      for (const [x, y] of verts) {
        const [x0, y0] = PT(x, y, z0)
        const [x1, y1] = PT(x, y, z0 + wallZ)
        verticals += `M${f1(x0)} ${f1(y0)}L${f1(x1)} ${f1(y1)}`
      }
    }
    let corners = ''
    if (sel && !(tg.rects && tg.rects.length > 0)) {
      const L = Math.min(tg.width ?? 0, (tg.height ?? 0) / WORLD_ASPECT) * 0.18
      const Ly = L * WORLD_ASPECT
      const x0 = tg.x, y0 = tg.y, x1 = tg.x + (tg.width ?? 0), y1 = tg.y + (tg.height ?? 0)
      for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) {
        const pa = PT(cx + dx * L, cy, z0 + wallZ)
        const pb = PT(cx, cy, z0 + wallZ)
        const pc = PT(cx, cy + dy * Ly, z0 + wallZ)
        corners += `M${f1(pa[0])} ${f1(pa[1])}L${f1(pb[0])} ${f1(pb[1])}L${f1(pc[0])} ${f1(pc[1])}`
      }
    }
    const vehicle = loc?.kind === 'vehicle'
    drawables.push({
      z: z0,
      order: order++,
      node: (
        <g key={`z-${tg.id}`}>
          <g transform={planeMatrix(z0, true)}>
            <path d={pathD} fill={fill} stroke={edgeSoft} strokeWidth={1} vectorEffect="non-scaling-stroke" data-iso-zone={tg.target_id} style={{ cursor: 'pointer' }} />
            {photo && (
              <image
                href={photo}
                x={tg.x}
                y={tg.y}
                width={tg.width ?? 0}
                height={tg.height ?? 0}
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${clipId})`}
                opacity={(sel ? 0.32 : 0.16) * a}
                pointerEvents="none"
              />
            )}
          </g>
          {verticals && <path d={verticals} stroke={edgeSoft} strokeWidth={1} pointerEvents="none" />}
          <g transform={planeMatrix(z0 + wallZ, true)} pointerEvents="none">
            <path d={pathD} fill="none" stroke={edgeStrong} strokeWidth={sel || active || framed ? 1.6 : 1.1} vectorEffect="non-scaling-stroke" />
          </g>
          {corners && <path d={corners} fill="none" stroke={SEL} strokeWidth={2.4} pointerEvents="none" />}
        </g>
      ),
    })
    const [lx, ly] = PT(tg.x, tg.y + (tg.height ?? 0), z0)
    const screenW = (tg.width ?? 0) * WORLD_ASPECT * s
    if (!plate && a > 0.3 && screenW > 70) {
      drawables.push({
        z: z0,
        order: order++,
        node: (
          <text
            key={`zl-${tg.id}`}
            x={lx + 8}
            y={ly - 6}
            fill={col('primary', 0.65 * a)}
            fontSize={sel ? 10.5 : 9}
            fontWeight={600}
            letterSpacing={1.1}
            fontFamily={MONO}
            pointerEvents="none"
          >
            {vehicle ? '▸ ' : ''}{tg.label.toUpperCase()}
          </text>
        ),
      })
    }
  }

  const stems: Stem[] = []
  const stemParent = editing ? null : selectedZoneId ?? rootLocationId
  const stemCapPx = exploded && pitchZ > 0 ? Math.max(8, pitchZ * sp * s - 26) / Math.max(lift, 0.01) : Infinity
  if (stemParent) {
    for (const tg of zoneTags) {
      if (tg.location_id !== stemParent || tagHidden(tg)) continue
      if (exId && tg.location_id === exId && ranks.has(tg.target_id)) continue
      const vehicle = locById.get(tg.target_id)?.kind === 'vehicle'
      const st = stats.get(tg.target_id) ?? { qty: 0, hot: false, mine: false }
      if (st.qty <= 0 && !vehicle) continue
      stems.push({
        key: `zs-${tg.id}`,
        kind: 'zone',
        id: tg.target_id,
        x: (tg.x + (tg.width ?? 0) / 2) * WORLD_ASPECT,
        y: tg.y + (tg.height ?? 0) / 2,
        z: zz.zOfTag(tg),
        px: Math.min(28 + (Math.min(st.qty, 60) / 60) * 34, stemCapPx),
        label: st.qty > 0 ? fmtCount(st.qty) : '',
        vehicle,
        hot: st.hot || issues.has(tg.target_id),
        ok: !!okIds?.has(tg.target_id),
        mine: st.mine,
        dim: false,
      })
    }
    for (const pin of itemTags) {
      if (pin.location_id !== stemParent) continue
      if (pin.location_id !== rootLocationId && isHiddenId(pin.location_id)) continue
      const it = itemById.get(pin.target_id)
      if (!it) continue
      stems.push({
        key: `is-${pin.id}`,
        kind: 'item',
        id: it.id,
        x: pin.x * WORLD_ASPECT,
        y: pin.y,
        z: zz.planeZ(pin.location_id),
        px: Math.min(20 + (Math.min(it.quantity, 40) / 40) * 20, stemCapPx),
        label: '',
        vehicle: false,
        hot: issues.has(it.id),
        ok: false,
        mine: !!mineIds?.has(it.id),
        dim: !!focusedItemId && focusedItemId !== it.id,
      })
    }
  }

  const stemKeys = new Set(stems.map((st) => st.key))
  for (const key of [...appearRef.current.keys()]) if (!stemKeys.has(key)) appearRef.current.delete(key)

  const traceSources: { x: number; y: number }[] = []
  for (const st of stems) {
    const [x0, y0] = P(st.x, st.y, st.z)
    const grow = growOf(st.key)
    const h = st.px * lift * grow
    const x1 = x0
    const y1 = y0 - h
    const color = st.hot ? HOT : st.ok ? OK : st.mine ? (st.dim ? MINE_DIM : MINE) : st.dim ? INK_DIM : INK
    const box = st.kind === 'zone' ? 22 : 19
    const gy = y1 - box / 2 - 2
    if (st.hot) traceSources.push({ x: x0, y: y0 })
    const pulseR = 12 / s
    drawables.push({
      z: st.z,
      order: 100000 + order++,
      node: (
        <g key={st.key} opacity={Math.max(0, Math.min(1, grow * 1.6))}>
          {st.hot && (
            <g transform={planeMatrix(st.z, false)} pointerEvents="none">
              {[0, 0.7].map((delay) => (
                <circle key={delay} cx={st.x} cy={st.y} r={pulseR} fill="none" stroke={HOT} strokeWidth={1.2} vectorEffect="non-scaling-stroke" opacity={0}>
                  <animate attributeName="r" from={pulseR * 0.2} to={pulseR * 1.6} dur="1.4s" begin={`${delay}s`} repeatCount="indefinite" />
                  <animate attributeName="opacity" from={0.85} to={0} dur="1.4s" begin={`${delay}s`} repeatCount="indefinite" />
                </circle>
              ))}
            </g>
          )}
          {h > 1 && <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={color} strokeWidth={1.2} />}
          <ellipse cx={x0} cy={y0} rx={3.6} ry={3.6 * 0.55} fill={color} />
          <g
            {...(st.kind === 'item' ? { 'data-iso-item': st.id } : { 'data-iso-zone': st.id })}
            style={{ cursor: 'pointer' }}
          >
            <rect x={x1 - box / 2} y={gy - box / 2} width={box} height={box} rx={box * 0.28} fill={col('themewhite3', 0.92)} stroke={color} strokeWidth={1} />
            {st.vehicle
              ? <Truck x={x1 - box * 0.32} y={gy - box * 0.32} width={box * 0.64} height={box * 0.64} color={color} strokeWidth={1.8} />
              : <Package x={x1 - box * 0.32} y={gy - box * 0.32} width={box * 0.64} height={box * 0.64} color={color} strokeWidth={1.8} />}
            <rect x={x1 - box} y={gy - box} width={box * 2} height={box * 2} fill="transparent" />
          </g>
          {st.label && (
            <text x={x1} y={gy - box / 2 - 6} fill={color} fontSize={12.5} fontWeight={600} textAnchor="middle" fontFamily={MONO} pointerEvents="none">
              {st.label}
            </text>
          )}
        </g>
      ),
    })
  }

  if (exploded) {
    const containerQty = stats.get(exId!)?.qty ?? 0
    const levelQty = [...ranks.keys()].reduce((acc, id) => acc + (stats.get(id)?.qty ?? 0), 0)
    const base = tagByTarget.get(exId!)
    const baseZ = base ? zz.zOfTag(base) : 0
    const baseCorners: [number, number][] = base
      ? [[base.x, base.y], [base.x + (base.width ?? 0), base.y], [base.x + (base.width ?? 0), base.y + (base.height ?? 0)], [base.x, base.y + (base.height ?? 0)]]
      : []
    const containerName = locById.get(exId!)?.name ?? ''
    const shown = [exId!, ...ranks.keys()]
      .filter((fid) => {
        const tg = tagByTarget.get(fid)
        return !!tg && !tagHidden(tg)
      })
      .sort((a, b) => (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0))
    const aRank = activeRank ?? 0
    const pitchPx = Math.max(pitchZ * sp * s, FLOOR_LABEL_PITCH)
    const [cornerX, cornerY] = base ? PT(base.x, base.y + (base.height ?? 0), baseZ + aRank * pitchZ) : [PAD, H / 2]
    const labelX = Math.round(cornerX + 8)
    shown.forEach((fid) => {
      const rank = floorRank(fid) ?? 0
      const ly = Math.round(cornerY - (rank - aRank) * pitchPx) - 6
      const on = fid === activeFloor
      const op = (eRef.current * (on ? 1 : 0.78)).toFixed(3)
      const raw = locById.get(fid)?.name ?? ''
      const leaf = fid === exId || !raw.startsWith(`${containerName} · `) ? raw : raw.slice(containerName.length + 3)
      const qty = fid === exId ? containerQty - levelQty : stats.get(fid)?.qty ?? 0
      labels.push(
        <g key={`fb-${fid}`} data-iso-floor={fid} style={{ cursor: 'pointer' }} opacity={Number(op)}>
          <rect x={labelX - 6} y={ly - 13} width={FLOOR_LABEL_W + 6} height={FLOOR_LABEL_PITCH} fill="transparent" />
          <text x={labelX} y={ly} fill={INK} fontSize={on ? 10.5 : 9.5} fontWeight={700} letterSpacing={1.1} fontFamily={MONO}>
            {rank >= 0 ? `${rank + 1}F` : `B${-rank}`} · {leaf.toUpperCase()}
          </text>
          <text x={labelX} y={ly + 12} fill={col('tertiary')} fontSize={8.5} letterSpacing={0.8} fontFamily={MONO}>{fmtCount(Math.max(0, qty))} ITEMS</text>
        </g>,
      )
    })
    let vert = ''
    if (base) {
      const zTop = baseZ + topRank * pitchZ
      const zBot = baseZ + botRank * pitchZ
      for (const [x, y] of baseCorners) {
        const [ax, ay] = PT(x, y, zBot)
        const [bx2, by2] = PT(x, y, zTop)
        vert += `M${f1(ax)} ${f1(ay)}L${f1(bx2)} ${f1(by2)}`
      }
    }
    if (vert) drawables.push({ z: -1e9, order: order++, node: <path key="fv" d={vert} stroke={col('zone-accent', 0.28 * eRef.current)} strokeDasharray="2 4" strokeWidth={1} pointerEvents="none" /> })
  }

  drawables.sort((x, y) => (Math.abs(x.z - y.z) > 1e-9 ? x.z - y.z : x.order - y.order))

  const overlay: ReactNode[] = []
  const focusPin = focusedItemId ? itemTags.find((p) => p.target_id === focusedItemId) : undefined
  const focusItem = focusedItemId ? itemById.get(focusedItemId) : undefined
  if (!editing && focusPin && focusItem && !(focusPin.location_id !== rootLocationId && isHiddenId(focusPin.location_id))) {
    const zf = zz.planeZ(focusPin.location_id)
    const X = focusPin.x * WORLD_ASPECT
    const Y = focusPin.y
    const pulseMax = 48 / s
    const hot = issues.has(focusItem.id)
    const mark = hot ? HOT : mineIds?.has(focusItem.id) ? MINE : INK
    const hpx = (20 + (Math.min(focusItem.quantity, 40) / 40) * 20) * lift
    const [fx, fy] = P(X, Y, zf)
    const tx = fx
    const ty = fy - hpx - 26
    const goLeft = fx > W * 0.55
    const lx = goLeft ? tx - 40 : tx + 40
    const ly = ty - 40
    const ex = goLeft ? Math.max(12, lx - 120) : Math.min(W - 12, lx + 120)
    const anchor = goLeft ? 'start' : 'end'
    const lines: [string, number, string, number][] = [
      [focusItem.name.toUpperCase(), 11, INK, 700],
    ]
    if (focusItem.nsn) lines.push([focusItem.nsn, 9.5, col('tertiary'), 500])
    lines.push([`${focusItem.serial_number ? `SN ${focusItem.serial_number} · ` : ''}QTY ${focusItem.quantity}`, 9.5, col('tertiary'), 500])
    overlay.push(
      <g key="reticle" pointerEvents="none">
        <g transform={planeMatrix(zf, false)}>
          <circle cx={X} cy={Y} r={pulseMax * 0.16} fill={mark} opacity={0.9} />
          <circle cx={X} cy={Y} r={pulseMax * 0.16} fill="none" stroke={mark} strokeWidth={1.6} vectorEffect="non-scaling-stroke" opacity={0}>
            <animate attributeName="r" values={`${pulseMax * 0.16};${pulseMax}`} dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.22 1 0.36 1" keyTimes="0;1" />
            <animate attributeName="opacity" values="0.9;0" dur="1.8s" repeatCount="indefinite" />
          </circle>
        </g>
        <path d={`M${f1(tx)} ${f1(ty)}L${f1(lx)} ${f1(ly)}H${f1(ex)}`} fill="none" stroke={INK} strokeWidth={1} />
        <circle cx={ex} cy={ly} r={2.5} fill={INK} />
        {lines.map(([txt, fs, c, w], i) => (
          <text key={i} x={ex} y={ly - 8 - (lines.length - 1 - i) * 13} fill={c} fontSize={fs} fontWeight={w} textAnchor={anchor} letterSpacing={0.8} fontFamily={MONO}>{txt}</text>
        ))}
        {(hot || focusItem.condition_code !== 'serviceable') && (
          <text x={ex} y={ly + 15} fill={hot ? HOT : col('tertiary')} fontSize={9.5} fontWeight={600} textAnchor={anchor} letterSpacing={1} fontFamily={MONO}>
            {hot ? `▲ ${(issues.get(focusItem.id) ?? '').toUpperCase()}` : focusItem.condition_code.toUpperCase()}
          </text>
        )}
      </g>,
    )
  }

  if (!editing && traceOn && traceSources.length > 0 && traceAnchorRef?.current && svgRef.current) {
    const ar = traceAnchorRef.current.getBoundingClientRect()
    const sr = svgRef.current.getBoundingClientRect()
    const ax = ar.left - sr.left + ar.width / 2
    const ay = ar.top - sr.top
    const n = traceSources.length
    traceSources
      .slice()
      .sort((p, q) => q.x - p.x)
      .forEach((src, k) => {
        const row = ay - 18 - k * 9
        const lane = ax + (k - (n - 1) / 2) * 5
        const d = `M${f1(src.x)} ${f1(src.y)}V${f1(Math.max(src.y, row))}H${f1(lane)}V${f1(ay)}`
        overlay.push(
          <g key={`tr-${k}`} pointerEvents="none">
            <path d={d} fill="none" stroke={col('themeredred', 0.22)} strokeWidth={3} />
            <path d={d} fill="none" stroke={HOT} strokeWidth={1.4} strokeDasharray="5 7">
              <animate attributeName="stroke-dashoffset" from="0" to="-24" dur="0.6s" repeatCount="indefinite" />
            </path>
            <rect x={lane - 2} y={row - 2} width={4} height={4} fill={HOT} />
          </g>,
        )
      })
  }

  const background: ReactNode[] = []
  if (W > 0 && H > 0) {
    background.push(
      <g key="world" transform={planeMatrix(0, false)} pointerEvents="none">
        <path d={dots} fill="none" stroke={col('zone-accent', 0.18)} strokeWidth={1.6} strokeLinecap="square" vectorEffect="non-scaling-stroke" />
        {editing ? null : bg.rings}
      </g>,
    )
    if (!editing) {
      const [nx, ny] = P(bg.ccx, bg.ccy - bg.R * 1.28, 0)
      background.push(<text key="n" x={nx} y={ny} fill={col('zone-accent', 0.6)} fontSize={10} fontWeight={700} textAnchor="middle" fontFamily={MONO}>N</text>)
    }
  }

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 overflow-hidden"
      style={{ pointerEvents: editing ? 'none' : undefined, background: `radial-gradient(120% 70% at 50% 42%, ${col('zone-accent', 0.1)}, transparent 60%), ${col('themewhite')}` }}
    >
      <svg
        ref={svgRef}
        className="absolute inset-0 w-full h-full select-none transition-opacity duration-300 ease-out"
        style={{ touchAction: 'none', opacity: ready ? 1 : 0 }}
        viewBox={`0 0 ${Math.max(1, W)} ${Math.max(1, H)}`}
        onPointerDown={handlePointerDown}
      >
        <defs>{defs}</defs>
        {background}
        {drawables.map((d) => d.node)}
        {labels}
        {overlay}
      </svg>
    </div>
  )
})

export function IsoItemMarker({ item, issue, mine, selected, dragging, goLeft }: {
  item: LocalPropertyItem
  issue?: string
  mine?: boolean
  selected?: boolean
  dragging?: boolean
  goLeft?: boolean
}) {
  const hot = !!issue
  const h = 20 + (Math.min(item.quantity, 40) / 40) * 20
  const box = 19
  const gy = -h - box / 2 - 2
  const top = gy - box / 2 - 22
  const tone = hot ? 'text-themeredred' : mine ? '' : 'text-primary/90'
  const toneStyle = !hot && mine ? { color: `rgb(${MINE_RGB})` } : undefined
  const ty = -h - 26
  const lx = goLeft ? -40 : 40
  const ly = ty - 40
  const ex = goLeft ? lx - 120 : lx + 120
  const anchor = goLeft ? 'end' : 'start'
  const lines: [string, number, string, number][] = [[item.name.toUpperCase(), 11, 'fill-primary/90', 700]]
  if (item.nsn) lines.push([item.nsn, 9.5, 'fill-tertiary', 500])
  lines.push([`${item.serial_number ? `SN ${item.serial_number} · ` : ''}QTY ${item.quantity}`, 9.5, 'fill-tertiary', 500])
  return (
    <>
      {selected && (
        <svg className={`absolute overflow-visible pointer-events-none ${tone}`} style={{ left: 0, top: 0, ...toneStyle }} width={1} height={1}>
          <circle cx={0} cy={0} r={7.7} fill="none" stroke="currentColor" strokeWidth={1.6} opacity={0}>
            <animate attributeName="r" values="7.7;48" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.22 1 0.36 1" keyTimes="0;1" />
            <animate attributeName="opacity" values="0.9;0" dur="1.8s" repeatCount="indefinite" />
          </circle>
          <path d={`M0 ${ty}L${lx} ${ly}H${ex}`} fill="none" stroke="currentColor" strokeWidth={1} />
          <circle cx={ex} cy={ly} r={2.5} fill="currentColor" />
          {lines.map(([txt, fs, cls, w], i) => (
            <text key={i} x={ex} y={ly - 8 - (lines.length - 1 - i) * 13} className={cls} fontSize={fs} fontWeight={w} textAnchor={anchor} letterSpacing={0.8} fontFamily={MONO}>{txt}</text>
          ))}
          {(hot || item.condition_code !== 'serviceable') && (
            <text x={ex} y={ly + 15} className={hot ? 'fill-themeredred' : 'fill-tertiary'} fontSize={9.5} fontWeight={600} textAnchor={anchor} letterSpacing={1} fontFamily={MONO}>
              {hot ? `▲ ${issue!.toUpperCase()}` : item.condition_code.toUpperCase()}
            </text>
          )}
        </svg>
      )}
      <svg
        className={`absolute overflow-visible transition-transform ${tone} ${dragging ? 'scale-110' : ''}`}
        style={{ left: -box, top, transformOrigin: `${box}px ${-top}px`, ...toneStyle }}
        width={box * 2}
        height={-top + 4}
        viewBox={`${-box} ${top} ${box * 2} ${-top + 4}`}
      >
        {h > 1 && <line x1={0} y1={0} x2={0} y2={-h} stroke="currentColor" strokeWidth={1.2} />}
        <ellipse cx={0} cy={0} rx={3.6} ry={3.6 * 0.55} fill="currentColor" />
        <rect x={-box / 2} y={gy - box / 2} width={box} height={box} rx={box * 0.28} className="fill-themewhite3/92" stroke="currentColor" strokeWidth={selected ? 1.6 : 1} />
        <Package x={-box * 0.32} y={gy - box * 0.32} width={box * 0.64} height={box * 0.64} color="currentColor" strokeWidth={1.8} />
        <rect x={-box} y={top} width={box * 2} height={-top + 4} fill="transparent" />
      </svg>
    </>
  )
}
