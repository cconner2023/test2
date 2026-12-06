import outlineRaw from './tc3-body-outline.svg?raw'
import type { BodyRegion } from '../../Types/TC3Types'

export const VB_W = 600
export const VB_H = 512
export const POTRACE = `translate(0 ${VB_H}) scale(0.1 -0.1)`

const DETAIL_MIN_AREA = 48
const HEAD_BAND = 0.15

export interface FigureGeo {
  art: string[]
  silhouette: string
  minX: number
  maxX: number
  minY: number
  maxY: number
  cx: number
}

export function pathBounds(d: string): [number, number, number, number] {
  const toks = d.match(/[MmCcLlZz]|-?\d+(?:\.\d+)?/g) ?? []
  let cmd = ''
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let i = 0
  while (i < toks.length) {
    const t = toks[i]
    if (/[A-Za-z]/.test(t)) {
      if (t === 'z' || t === 'Z') { x = sx; y = sy; i++; continue }
      cmd = t
      i++
      continue
    }
    if (cmd === 'M' || cmd === 'm') {
      x = cmd === 'M' ? +toks[i] : x + +toks[i]
      y = cmd === 'M' ? +toks[i + 1] : y + +toks[i + 1]
      sx = x
      sy = y
      cmd = cmd === 'M' ? 'L' : 'l'
      i += 2
    } else if (cmd === 'c') { x += +toks[i + 4]; y += +toks[i + 5]; i += 6 }
    else if (cmd === 'C') { x = +toks[i + 4]; y = +toks[i + 5]; i += 6 }
    else if (cmd === 'l') { x += +toks[i]; y += +toks[i + 1]; i += 2 }
    else if (cmd === 'L') { x = +toks[i]; y = +toks[i + 1]; i += 2 }
    else { i++; continue }
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return [minX, maxX, minY, maxY]
}

function buildFigures(): [FigureGeo, FigureGeo] {
  const ds = [...outlineRaw.matchAll(/<path d="([^"]+)"/g)].map(m => m[1].replace(/\s+/g, ' '))
  const split = VB_W * 10 / 2
  return ([0, 1] as const).map(face => {
    const paths = ds.filter(d => {
      const m = d.match(/^M\s*(-?\d+)/)
      const x = m ? +m[1] : 0
      return face === 0 ? x < split : x >= split
    })
    const mainIdx = paths.reduce((a, b, i) => (paths[a].length >= b.length ? a : i), 0)
    const silhouette = paths[mainIdx].split(/(?=[Mm])/)[0] ?? ''
    const [x0, x1, y0, y1] = pathBounds(silhouette)
    const minX = x0 / 10
    const maxX = x1 / 10
    const minY = VB_H - y1 / 10
    const maxY = VB_H - y0 / 10
    const figH = maxY - minY
    const art = paths.filter((d, i) => {
      if (i === mainIdx) return true
      const [a0, a1, b0, b1] = pathBounds(d)
      if (((a1 - a0) / 10) * ((b1 - b0) / 10) < DETAIL_MIN_AREA) return false
      const cy = VB_H - (b0 + b1) / 20
      return (cy - minY) / figH >= HEAD_BAND
    })
    return { art, silhouette, minX, maxX, minY, maxY, cx: (minX + maxX) / 2 }
  }) as [FigureGeo, FigureGeo]
}

export const FIGURES = buildFigures()

const JAW = 0.105
const SHOULDER = 0.165
const AXILLA = 0.245
const NIPPLE_LINE = 0.38
const PELVIC_BRIM = 0.52
const CROTCH = 0.59
const ELBOW = 0.40
const WRIST = 0.50
const FINGERTIP = 0.62
const KNEE = 0.765
const ANKLE = 0.905
const FLANK_BIAS = 0.015
const GROIN_HALF = 0.09

const TORSO_FLANK: [number, number][] = [
  [SHOULDER, 0.302],
  [0.44, 0.301],
  [0.48, 0.272],
  [PELVIC_BRIM, 0.257],
  [1, 0.257],
]

function torsoFlank(fy: number): number {
  const t = TORSO_FLANK
  if (fy <= t[0][0]) return t[0][1]
  for (let i = 1; i < t.length; i++) {
    if (fy <= t[i][0]) {
      const [y0, v0] = t[i - 1]
      const [y1, v1] = t[i]
      return v0 + ((fy - y0) / (y1 - y0)) * (v1 - v0)
    }
  }
  return t[t.length - 1][1]
}

export type Face = 0 | 1

export function faceOfPct(xPct: number): Face {
  return xPct < 50 ? 0 : 1
}

export function regionAtPoint(xPct: number, yPct: number): BodyRegion | '' {
  const face = faceOfPct(xPct)
  const g = FIGURES[face]
  const fx = ((xPct / 100) * VB_W - g.minX) / (g.maxX - g.minX)
  const fy = ((yPct / 100) * VB_H - g.minY) / (g.maxY - g.minY)
  if (fx < -0.06 || fx > 1.06 || fy < -0.04 || fy > 1.04) return ''

  const back = face === 1
  const side = back === (fx < 0.5) ? 'left' : 'right'
  const sfx = back ? 'back' : 'front'

  if (fy < JAW) return `head-${sfx}` as BodyRegion
  if (fy < SHOULDER) return `neck-${sfx}` as BodyRegion

  const flank = torsoFlank(fy) - FLANK_BIAS
  if ((fx < flank || fx > 1 - flank) && fy < FINGERTIP) {
    const seg = fy < AXILLA
      ? 'shoulder'
      : fy < ELBOW ? 'upper-arm' : fy < WRIST ? 'forearm' : 'hand'
    return `${seg}-${side}-${sfx}` as BodyRegion
  }

  if (fy >= CROTCH) {
    const seg = fy < KNEE ? 'upper-leg' : fy < ANKLE ? 'lower-leg' : 'foot'
    return `${seg}-${side}-${sfx}` as BodyRegion
  }

  if (fy >= PELVIC_BRIM) {
    if (!back && Math.abs(fx - 0.5) < GROIN_HALF) return 'genitalia'
    return `pelvis-${side}-${sfx}` as BodyRegion
  }

  if (back) return (fy < NIPPLE_LINE ? 'back-upper' : 'back-lower') as BodyRegion
  if (fy < NIPPLE_LINE) return (side === 'left' ? 'chest-left' : 'chest-right') as BodyRegion
  return 'abdomen'
}

const SLOT_CENTER: Record<string, [number, number]> = {
  head: [0.5, 0.055],
  neck: [0.5, 0.135],
  chest: [0.40, 0.27],
  'back-upper': [0.5, 0.27],
  abdomen: [0.5, 0.45],
  'back-lower': [0.5, 0.48],
  genitalia: [0.5, 0.555],
  pelvis: [0.37, 0.555],
  shoulder: [0.29, 0.20],
  'upper-arm': [0.24, 0.28],
  forearm: [0.165, 0.45],
  hand: [0.09, 0.535],
  'upper-leg': [0.378, 0.675],
  'lower-leg': [0.377, 0.835],
  foot: [0.42, 0.955],
}

function toPct(face: Face, fx: number, fy: number): { x: number; y: number } {
  const g = FIGURES[face]
  return {
    x: ((g.minX + fx * (g.maxX - g.minX)) / VB_W) * 100,
    y: ((g.minY + fy * (g.maxY - g.minY)) / VB_H) * 100,
  }
}

function buildCenters(): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {}
  const put = (id: string, face: Face, slot: string, side?: 'left' | 'right') => {
    const [bx, by] = SLOT_CENTER[slot]
    const viewerLeft = side ? (face === 1 ? side === 'left' : side === 'right') : true
    out[id] = toPct(face, viewerLeft ? bx : 1 - bx, by)
  }
  for (const face of [0, 1] as const) {
    const sfx = face === 1 ? 'back' : 'front'
    put(`head-${sfx}`, face, 'head')
    put(`neck-${sfx}`, face, 'neck')
    for (const side of ['left', 'right'] as const) {
      for (const seg of ['shoulder', 'upper-arm', 'forearm', 'hand', 'pelvis', 'upper-leg', 'lower-leg', 'foot']) {
        put(`${seg}-${side}-${sfx}`, face, seg, side)
      }
    }
  }
  put('chest-left', 0, 'chest', 'left')
  put('chest-right', 0, 'chest', 'right')
  put('abdomen', 0, 'abdomen')
  put('genitalia', 0, 'genitalia')
  put('back-upper', 1, 'back-upper')
  put('back-lower', 1, 'back-lower')
  return out
}

const REGION_CENTERS = buildCenters()

export function regionCenterPct(region: BodyRegion | ''): { x: number; y: number } | null {
  if (!region) return null
  return REGION_CENTERS[region] ?? null
}

export type Span = [number, number]
export interface Row { y: number; spans: Span[] }

const RAST = 2
export const ROW = 2

let ROWS: [Row[], Row[]] | null = null

export function figureRows(): [Row[], Row[]] | null {
  if (ROWS) return ROWS
  if (typeof document === 'undefined') return null
  const cw = VB_W * RAST
  const ch = VB_H * RAST
  const cv = document.createElement('canvas')
  cv.width = cw
  cv.height = ch
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.setTransform(0.1 * RAST, 0, 0, -0.1 * RAST, 0, ch)
  ctx.fillStyle = '#000'
  for (const f of FIGURES) ctx.fill(new Path2D(f.silhouette))
  const px = ctx.getImageData(0, 0, cw, ch).data
  ROWS = FIGURES.map(f => {
    const rows: Row[] = []
    const xa = Math.max(0, Math.floor(f.minX * RAST) - 2)
    const xb = Math.min(cw - 1, Math.ceil(f.maxX * RAST) + 2)
    for (let y = Math.ceil(f.minY) + 1; y < f.maxY - 0.5; y += ROW) {
      const off = Math.round(y * RAST) * cw
      const spans: Span[] = []
      let start = -1
      for (let x = xa; x <= xb + 1; x++) {
        const on = x <= xb && px[(off + x) * 4 + 3] > 127
        if (on && start < 0) start = x
        else if (!on && start >= 0) {
          if (x - start >= 3 * RAST) spans.push([start / RAST, x / RAST])
          start = -1
        }
      }
      if (spans.length) rows.push({ y, spans })
    }
    return rows
  }) as [Row[], Row[]]
  return ROWS
}

export const BANDS = {
  JAW,
  SHOULDER,
  AXILLA,
  ELBOW,
  WRIST,
  FINGERTIP,
  PELVIC_BRIM,
  CROTCH,
  KNEE,
  ANKLE,
} as const

export function flankFrac(fy: number): number {
  return torsoFlank(fy) - FLANK_BIAS
}

export function fracAt(face: Face, xPct: number, yPct: number): { fx: number; fy: number } {
  const g = FIGURES[face]
  return {
    fx: ((xPct / 100) * VB_W - g.minX) / (g.maxX - g.minX),
    fy: ((yPct / 100) * VB_H - g.minY) / (g.maxY - g.minY),
  }
}

export function frameX(face: Face, fx: number): number {
  const g = FIGURES[face]
  return g.minX + fx * (g.maxX - g.minX)
}

export function frameY(face: Face, fy: number): number {
  const g = FIGURES[face]
  return g.minY + fy * (g.maxY - g.minY)
}
