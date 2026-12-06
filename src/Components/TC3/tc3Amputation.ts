import type { BodyRegion, TC3Marker } from '../../Types/TC3Types'
import {
  BANDS,
  FIGURES,
  ROW,
  faceOfPct,
  flankFrac,
  fracAt,
  frameX,
  frameY,
  regionAtPoint,
  type Face,
  type Row,
} from './tc3FigureGeometry'

export type LimbChain = 'arm' | 'leg'
export type LimbSide = 'left' | 'right'

export interface AmpCut {
  chain: LimbChain
  side: LimbSide
  fy: number
}

export interface DetachGeo {
  cut: AmpCut
  poly: string
  cutY: number
  a: number
  b: number
  dx: number
  dy: number
}

const ARM_SEGS = ['shoulder', 'upper-arm', 'forearm', 'hand']
const LEG_SEGS = ['pelvis', 'upper-leg', 'lower-leg', 'foot']

const GRACE = 0.012
const GAP = 15
const SPLAY = 7
const EDGE_PAD = 1.2

function limbOf(region: BodyRegion | ''): { chain: LimbChain; side: LimbSide } | null {
  if (!region) return null
  const side: LimbSide | null = region.includes('-left-')
    ? 'left'
    : region.includes('-right-') ? 'right' : null
  if (!side) return null
  const seg = region.replace(`-${side}-front`, '').replace(`-${side}-back`, '')
  if (ARM_SEGS.includes(seg)) return { chain: 'arm', side }
  if (LEG_SEGS.includes(seg)) return { chain: 'leg', side }
  return null
}

export function isAmputation(m: TC3Marker): boolean {
  return m.kind === 'injury' && m.code === 'amputation'
}

export function ampCuts(markers: TC3Marker[]): AmpCut[] {
  const out = new Map<string, AmpCut>()
  for (const m of markers) {
    if (!isAmputation(m)) continue
    const limb = limbOf(m.bodyRegion || regionAtPoint(m.x, m.y))
    if (!limb) continue
    const { fy } = fracAt(faceOfPct(m.x), m.x, m.y)
    const key = `${limb.chain}:${limb.side}`
    const prev = out.get(key)
    if (!prev || fy < prev.fy) out.set(key, { ...limb, fy })
  }
  return [...out.values()]
}

function cutFor(region: BodyRegion | '', fy: number, cuts: AmpCut[]): AmpCut | null {
  const limb = limbOf(region)
  if (!limb) return null
  for (const c of cuts) {
    if (c.chain === limb.chain && c.side === limb.side && fy > c.fy + GRACE) return c
  }
  return null
}

export function cutForPoint(xPct: number, yPct: number, cuts: AmpCut[]): AmpCut | null {
  if (cuts.length === 0) return null
  const face = faceOfPct(xPct)
  return cutFor(regionAtPoint(xPct, yPct), fracAt(face, xPct, yPct).fy, cuts)
}

export function cutForMarker(m: TC3Marker, cuts: AmpCut[]): AmpCut | null {
  if (cuts.length === 0) return null
  const face = faceOfPct(m.x)
  return cutFor(m.bodyRegion || regionAtPoint(m.x, m.y), fracAt(face, m.x, m.y).fy, cuts)
}

export function detachGeo(face: Face, cut: AmpCut, rows: Row[]): DetachGeo | null {
  const g = FIGURES[face]
  const figH = g.maxY - g.minY
  const leftHalf = face === 0 ? cut.side === 'right' : cut.side === 'left'
  const cutY = frameY(face, cut.fy)
  const yEnd = cut.chain === 'arm' ? frameY(face, BANDS.FINGERTIP + 0.03) : g.maxY + ROW

  const xWindow = (y: number): [number, number] => {
    const fy = (y - g.minY) / figH
    const fl = flankFrac(fy)
    if (cut.chain === 'arm') {
      return leftHalf ? [g.minX - 6, frameX(face, fl)] : [frameX(face, 1 - fl), g.maxX + 6]
    }
    const lat = fy < BANDS.FINGERTIP ? fl : 0
    return leftHalf ? [frameX(face, lat), g.cx] : [g.cx, frameX(face, 1 - lat)]
  }

  const left: [number, number][] = []
  const right: [number, number][] = []
  for (const r of rows) {
    if (r.y < cutY || r.y > yEnd) continue
    const [w0, w1] = xWindow(r.y)
    let lo = Infinity
    let hi = -Infinity
    for (const [sa, sb] of r.spans) {
      const a = Math.max(sa, w0)
      const b = Math.min(sb, w1)
      if (b - a < 1) continue
      if (a < lo) lo = a
      if (b > hi) hi = b
    }
    if (lo > hi) continue
    left.push([lo - EDGE_PAD, r.y])
    right.push([hi + EDGE_PAD, r.y])
  }
  if (left.length < 2) return null

  const foot = left[left.length - 1][1] + ROW * 1.6
  const seq: [number, number][] = [
    [left[0][0], cutY],
    ...left,
    [left[left.length - 1][0], foot],
    [right[right.length - 1][0], foot],
    ...right.slice().reverse(),
    [right[0][0], cutY],
  ]
  const poly = seq
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('') + 'Z'

  const lateral = leftHalf ? -1 : 1
  return {
    cut,
    poly,
    cutY,
    a: left[0][0] + EDGE_PAD,
    b: right[0][0] - EDGE_PAD,
    dx: lateral * SPLAY * (cut.chain === 'arm' ? 1.7 : 0.6),
    dy: GAP * (cut.chain === 'arm' ? 0.8 : 1),
  }
}

export function detachGeoFor(face: Face, cuts: AmpCut[], rows: [Row[], Row[]] | null): DetachGeo[] {
  if (!rows || cuts.length === 0) return []
  return cuts
    .map((c) => detachGeo(face, c, rows[face]))
    .filter((d): d is DetachGeo => d !== null)
}

export function geoForCut(geos: DetachGeo[], cut: AmpCut | null): DetachGeo | null {
  if (!cut) return null
  return geos.find((g) => g.cut.chain === cut.chain && g.cut.side === cut.side) ?? null
}

export function ampLimbKey(m: TC3Marker): string | null {
  const limb = limbOf(m.bodyRegion || regionAtPoint(m.x, m.y))
  return limb ? `${limb.chain}:${limb.side}` : null
}

export function ampFy(m: TC3Marker): number {
  return fracAt(faceOfPct(m.x), m.x, m.y).fy
}

export function redundantAmps(markers: TC3Marker[]): string[] {
  const best = new Map<string, TC3Marker>()
  const placed: TC3Marker[] = []
  for (const m of markers) {
    if (!isAmputation(m)) continue
    const key = ampLimbKey(m)
    if (!key) continue
    placed.push(m)
    const prev = best.get(key)
    if (!prev || ampFy(m) < ampFy(prev)) best.set(key, m)
  }
  const kept = new Set([...best.values()].map((m) => m.id))
  return placed.filter((m) => !kept.has(m.id)).map((m) => m.id)
}

export function heirAmp(markers: TC3Marker[], m: TC3Marker, dropped: Set<string>): TC3Marker | null {
  const key = ampLimbKey(m)
  if (!key) return null
  return markers.find(
    (o) => !dropped.has(o.id) && isAmputation(o) && ampLimbKey(o) === key,
  ) ?? null
}

export function clearedByCuts(markers: TC3Marker[], cuts: AmpCut[]): string[] {
  if (cuts.length === 0) return []
  return markers.filter((m) => m.kind !== 'injury' && cutForMarker(m, cuts)).map((m) => m.id)
}
