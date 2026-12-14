/// <reference lib="webworker" />

import type { BakePalette, BakeRequest, BakeResponse } from '../lib/basemapBakeShared'

declare const self: DedicatedWorkerGlobalScope

type Value = string | number | boolean
type Props = Record<string, Value>
interface Feature { type: number; props: Props; rings: number[][] }
interface Layer { extent: number; features: Feature[] }
type Ctx = OffscreenCanvasRenderingContext2D

const td = new TextDecoder()

class Reader {
  pos: number
  readonly buf: Uint8Array
  readonly view: DataView
  constructor(buf: Uint8Array, view: DataView, start = 0) {
    this.buf = buf
    this.view = view
    this.pos = start
  }
  varint(): number {
    let result = 0
    let shift = 0
    let b = 0
    do {
      b = this.buf[this.pos++]
      result += (b & 0x7f) * 2 ** shift
      shift += 7
    } while (b & 0x80)
    return result
  }
  skip(wire: number): void {
    if (wire === 0) this.varint()
    else if (wire === 1) this.pos += 8
    else if (wire === 2) {
      const len = this.varint()
      this.pos += len
    } else if (wire === 5) this.pos += 4
    else throw new Error(`wire ${wire}`)
  }
  string(): string {
    const len = this.varint()
    const s = td.decode(this.buf.subarray(this.pos, this.pos + len))
    this.pos += len
    return s
  }
  packed(): number[] {
    const len = this.varint()
    const end = this.pos + len
    const out: number[] = []
    while (this.pos < end) out.push(this.varint())
    return out
  }
}

function readValue(r: Reader, end: number): Value {
  let v: Value = ''
  while (r.pos < end) {
    const tag = r.varint()
    const f = tag >> 3
    if (f === 1) v = r.string()
    else if (f === 2) { v = r.view.getFloat32(r.pos, true); r.pos += 4 }
    else if (f === 3) { v = r.view.getFloat64(r.pos, true); r.pos += 8 }
    else if (f === 4 || f === 5) v = r.varint()
    else if (f === 6) { const n = r.varint(); v = n % 2 ? -(n + 1) / 2 : n / 2 }
    else if (f === 7) v = r.varint() !== 0
    else r.skip(tag & 7)
  }
  return v
}

const zz = (n: number) => (n >>> 1) ^ -(n & 1)

function decodeGeometry(g: number[]): number[][] {
  const rings: number[][] = []
  let ring: number[] | null = null
  let x = 0
  let y = 0
  let i = 0
  while (i < g.length) {
    const cmd = g[i++]
    const id = cmd & 7
    const count = cmd >> 3
    if (id === 1 || id === 2) {
      for (let k = 0; k < count; k++) {
        x += zz(g[i++])
        y += zz(g[i++])
        if (id === 1) {
          ring = [x, y]
          rings.push(ring)
        } else ring?.push(x, y)
      }
    } else if (id === 7 && ring) ring.push(ring[0], ring[1])
  }
  return rings
}

function decodeFeature(r: Reader, end: number, keys: string[], values: Value[]): Feature {
  let type = 0
  let tags: number[] = []
  let geom: number[] = []
  while (r.pos < end) {
    const tag = r.varint()
    const f = tag >> 3
    if (f === 2) tags = r.packed()
    else if (f === 3) type = r.varint()
    else if (f === 4) geom = r.packed()
    else r.skip(tag & 7)
  }
  const props: Props = {}
  for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]]
  return { type, props, rings: decodeGeometry(geom) }
}

function decodeTile(buf: ArrayBuffer, wanted: Set<string>): Map<string, Layer> {
  const bytes = new Uint8Array(buf)
  const view = new DataView(buf)
  const r = new Reader(bytes, view)
  const out = new Map<string, Layer>()
  while (r.pos < bytes.length) {
    const tag = r.varint()
    if (tag >> 3 !== 3 || (tag & 7) !== 2) { r.skip(tag & 7); continue }
    const len = r.varint()
    const end = r.pos + len
    let name = ''
    let extent = 4096
    const keys: string[] = []
    const values: Value[] = []
    const raw: [number, number][] = []
    while (r.pos < end) {
      const t = r.varint()
      const f = t >> 3
      if (f === 1) name = r.string()
      else if (f === 2) { const l = r.varint(); raw.push([r.pos, r.pos + l]); r.pos += l }
      else if (f === 3) keys.push(r.string())
      else if (f === 4) { const l = r.varint(); const e = r.pos + l; values.push(readValue(r, e)); r.pos = e }
      else if (f === 5) extent = r.varint()
      else r.skip(t & 7)
    }
    r.pos = end
    if (!wanted.has(name)) continue
    out.set(name, { extent, features: raw.map(([s, e]) => decodeFeature(new Reader(bytes, view, s), e, keys, values)) })
  }
  return out
}

const LAYERS = new Set(['landuse', 'landcover', 'park', 'water', 'waterway', 'building', 'aeroway', 'transportation', 'boundary', 'water_name', 'transportation_name', 'mountain_peak', 'place'])
const URBAN = new Set(['residential', 'commercial', 'industrial', 'retail', 'military', 'hospital', 'school', 'university', 'college'])
const GREEN = new Set(['wood', 'grass', 'farmland', 'wetland', 'scrub'])
const MINOR_PLACES = new Set(['village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'locality'])
const FAMILY = '"Noto Sans", "Segoe UI", Arial, sans-serif'

function zw(stops: [number, number][], z: number): number {
  if (z <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [z1, v1] = stops[i]
    if (z <= z1) {
      const [z0, v0] = stops[i - 1]
      const t = (1.5 ** (z - z0) - 1) / (1.5 ** (z1 - z0) - 1)
      return v0 + (v1 - v0) * t
    }
  }
  return stops[stops.length - 1][1]
}

interface View {
  ctx: Ctx
  z: number
  r: number
  size: number
  dz: number
  sx: number
  sy: number
}

function projector(v: View, extent: number): (x: number, y: number) => [number, number] {
  const k = (v.size * 2 ** v.dz) / extent
  const tx = -v.sx * v.size
  const ty = -v.sy * v.size
  return (x, y) => [x * k + tx, y * k + ty]
}

function trace(v: View, extent: number, rings: number[][]): void {
  const k = (v.size * 2 ** v.dz) / extent
  const tx = -v.sx * v.size
  const ty = -v.sy * v.size
  for (const ring of rings) {
    v.ctx.moveTo(ring[0] * k + tx, ring[1] * k + ty)
    for (let i = 2; i < ring.length; i += 2) v.ctx.lineTo(ring[i] * k + tx, ring[i + 1] * k + ty)
  }
}

const cls = (f: Feature) => String(f.props.class ?? '')

function fillLayer(v: View, layer: Layer | undefined, pick: (f: Feature) => [string, number] | null): void {
  if (!layer) return
  const groups = new Map<string, { color: string; alpha: number; fs: Feature[] }>()
  for (const f of layer.features) {
    if (f.type !== 3) continue
    const style = pick(f)
    if (!style) continue
    const key = `${style[0]}|${style[1]}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { color: style[0], alpha: style[1], fs: [] }))
    g.fs.push(f)
  }
  for (const g of groups.values()) {
    v.ctx.beginPath()
    for (const f of g.fs) trace(v, layer.extent, f.rings)
    v.ctx.globalAlpha = g.alpha
    v.ctx.fillStyle = g.color
    v.ctx.fill()
  }
  v.ctx.globalAlpha = 1
}

interface Stroke { color: string; width: number; dash?: number[]; round?: boolean }

function strokeLayer(v: View, layer: Layer | undefined, pick: (f: Feature) => Stroke | null, type = 2): void {
  if (!layer) return
  const groups = new Map<string, { s: Stroke; fs: Feature[] }>()
  for (const f of layer.features) {
    if (f.type !== type) continue
    const s = pick(f)
    if (!s || s.width <= 0) continue
    const key = `${s.color}|${s.width}|${s.dash?.join(',') ?? ''}|${s.round ? 1 : 0}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { s, fs: [] }))
    g.fs.push(f)
  }
  const { ctx } = v
  for (const { s, fs } of groups.values()) {
    const w = s.width * v.r
    ctx.beginPath()
    for (const f of fs) trace(v, layer.extent, f.rings)
    ctx.lineWidth = w
    ctx.strokeStyle = s.color
    ctx.setLineDash(s.dash ? s.dash.map(d => d * w) : [])
    ctx.lineCap = s.round ? 'round' : 'butt'
    ctx.lineJoin = s.round ? 'round' : 'miter'
    ctx.stroke()
  }
  ctx.setLineDash([])
}

function drawBase(v: View, tile: Map<string, Layer>, p: BakePalette, hidden: Set<string>): void {
  const { z } = v
  if (!hidden.has('landcover')) {
    fillLayer(v, tile.get('landuse'), f => (URBAN.has(cls(f)) ? [p.urban, 1] : null))
    fillLayer(v, tile.get('landcover'), f => (GREEN.has(cls(f)) ? [p.green, cls(f) === 'wood' ? 0.9 : 0.5] : null))
    fillLayer(v, tile.get('park'), () => [p.green, 0.8])
  }
  if (!hidden.has('water')) {
    fillLayer(v, tile.get('water'), () => [p.water, 1])
    strokeLayer(v, tile.get('waterway'), () => ({ color: p.water, width: zw([[8, 0.5], [14, 2], [18, 6]], z) }))
  }
  if (!hidden.has('buildings') && z >= 13) {
    fillLayer(v, tile.get('building'), () => [p.building, 1])
    strokeLayer(v, tile.get('building'), () => ({ color: p.buildingLine, width: 1 / v.r }), 3)
  }
  if (!hidden.has('roads')) {
    const roads = tile.get('transportation')
    strokeLayer(v, tile.get('aeroway'), () => ({ color: p.major, width: zw([[11, 1], [16, 24]], z) }))
    if (z >= 13) strokeLayer(v, roads, f => (cls(f) === 'path' || cls(f) === 'track' ? { color: p.minor, width: zw([[13, 0.6], [18, 2]], z), dash: [2, 1.5] } : null))
    strokeLayer(v, roads, f => (cls(f) === 'rail' ? { color: p.major, width: zw([[10, 0.6], [18, 2]], z), dash: [3, 2] } : null))
    if (z >= 11) strokeLayer(v, roads, f => (cls(f) === 'minor' || cls(f) === 'service' ? { color: p.minor, width: zw([[12, 0.5], [14, 1.5], [18, 10]], z), round: true } : null))
    strokeLayer(v, roads, f => (['primary', 'secondary', 'tertiary'].includes(cls(f)) ? { color: p.major, width: zw([[8, 0.5], [12, 1.5], [18, 16]], z), round: true } : null))
    strokeLayer(v, roads, f => (cls(f) === 'motorway' || cls(f) === 'trunk' ? { color: p.highway, width: zw([[5, 0.6], [10, 1.6], [18, 20]], z), round: true } : null))
  }
  strokeLayer(v, tile.get('boundary'), f => {
    const level = Number(f.props.admin_level ?? 99)
    if (level > 4 || Number(f.props.maritime ?? 0) === 1) return null
    return { color: p.major, width: level === 2 ? 1.4 : 0.8, dash: [3, 2] }
  })
}

interface Box { x0: number; y0: number; x1: number; y1: number }
interface LabelStyle { size: number; weight: 'normal' | 'bold'; italic?: boolean; color: string; halo: string; haloWidth: number; maxWidthEm?: number }

const nameOf = (f: Feature) => String(f.props['name:en'] ?? f.props['name:latin'] ?? f.props.name ?? '')

function fits(v: View, placed: Box[], b: Box): boolean {
  if (b.x0 < 0 || b.y0 < 0 || b.x1 > v.size || b.y1 > v.size) return false
  for (const o of placed) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return false
  return true
}

function setFont(v: View, s: LabelStyle): number {
  const px = s.size * v.r
  v.ctx.font = `${s.italic ? 'italic ' : ''}${s.weight} ${px}px ${FAMILY}`
  v.ctx.lineJoin = 'round'
  v.ctx.lineWidth = s.haloWidth * 2 * v.r
  v.ctx.strokeStyle = s.halo
  v.ctx.fillStyle = s.color
  return px
}

function wrap(ctx: Ctx, text: string, maxPx: number | undefined): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (!maxPx) { out.push(para); continue }
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && ctx.measureText(next).width > maxPx) { out.push(line); line = word } else line = next
    }
    if (line) out.push(line)
  }
  return out
}

function pointLabel(v: View, placed: Box[], extent: number, f: Feature, text: string, s: LabelStyle): void {
  const ring = f.rings[0]
  if (!ring || !text) return
  const [x, y] = projector(v, extent)(ring[0], ring[1])
  const px = setFont(v, s)
  const lines = wrap(v.ctx, text, s.maxWidthEm ? s.maxWidthEm * px : undefined)
  const lh = px * 1.2
  const w = Math.max(...lines.map(l => v.ctx.measureText(l).width))
  const h = lh * lines.length
  const pad = 2 * v.r
  const box = { x0: x - w / 2 - pad, y0: y - h / 2 - pad, x1: x + w / 2 + pad, y1: y + h / 2 + pad }
  if (!fits(v, placed, box)) return
  placed.push(box)
  v.ctx.textAlign = 'center'
  v.ctx.textBaseline = 'middle'
  lines.forEach((l, i) => {
    const ly = y - h / 2 + lh * (i + 0.5)
    v.ctx.strokeText(l, x, ly)
    v.ctx.fillText(l, x, ly)
  })
}

const lineSeen = new Map<string, [number, number][]>()

function lineLabel(v: View, placed: Box[], extent: number, f: Feature, text: string, s: LabelStyle): void {
  if (!text) return
  const project = projector(v, extent)
  let best: { ax: number; ay: number; bx: number; by: number; len: number } | null = null
  for (const ring of f.rings) {
    for (let i = 2; i < ring.length; i += 2) {
      const [ax, ay] = project(ring[i - 2], ring[i - 1])
      const [bx, by] = project(ring[i], ring[i + 1])
      const len = Math.hypot(bx - ax, by - ay)
      if (!best || len > best.len) best = { ax, ay, bx, by, len }
    }
  }
  if (!best) return
  const px = setFont(v, s)
  const w = v.ctx.measureText(text).width
  if (best.len < w + 8 * v.r) return
  let angle = Math.atan2(best.by - best.ay, best.bx - best.ax)
  if (angle > Math.PI / 2) angle -= Math.PI
  else if (angle < -Math.PI / 2) angle += Math.PI
  const cx = (best.ax + best.bx) / 2
  const cy = (best.ay + best.by) / 2
  const seen = lineSeen.get(text)
  const spacing = 256 * v.r
  if (seen?.some(([sx, sy]) => Math.hypot(sx - cx, sy - cy) < spacing)) return
  const hw = w / 2 + 2 * v.r
  const hh = px * 0.6
  const c = Math.abs(Math.cos(angle))
  const sn = Math.abs(Math.sin(angle))
  const ex = c * hw + sn * hh
  const ey = sn * hw + c * hh
  const box = { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey }
  if (!fits(v, placed, box)) return
  placed.push(box)
  if (seen) seen.push([cx, cy])
  else lineSeen.set(text, [[cx, cy]])
  v.ctx.save()
  v.ctx.translate(cx, cy)
  v.ctx.rotate(angle)
  v.ctx.textAlign = 'center'
  v.ctx.textBaseline = 'middle'
  v.ctx.strokeText(text, 0, 0)
  v.ctx.fillText(text, 0, 0)
  v.ctx.restore()
}

function byRank(features: Feature[]): Feature[] {
  return [...features].sort((a, b) => Number(a.props.rank ?? 99) - Number(b.props.rank ?? 99))
}

function drawLabels(v: View, tile: Map<string, Layer>, p: BakePalette, hidden: Set<string>): void {
  const { z } = v
  const placed: Box[] = []
  lineSeen.clear()
  const place = tile.get('place')
  if (place) {
    const ranked = byRank(place.features.filter(f => f.type === 1))
    const tiers: [(c: string) => boolean, LabelStyle, number][] = [
      [c => c === 'city', { size: zw([[5, 12], [12, 20]], z), weight: 'bold', color: p.text, halo: p.halo, haloWidth: 1.6, maxWidthEm: 8 }, 0],
      [c => c === 'town', { size: zw([[8, 11], [14, 16]], z), weight: 'bold', color: p.text, halo: p.halo, haloWidth: 1.6, maxWidthEm: 8 }, 0],
      [c => MINOR_PLACES.has(c), { size: zw([[11, 11], [16, 14]], z), weight: 'normal', color: p.textSoft, halo: p.halo, haloWidth: 1.4, maxWidthEm: 8 }, 11],
    ]
    for (const [match, style, minZ] of tiers) {
      if (z < minZ) continue
      for (const f of ranked) if (match(cls(f))) pointLabel(v, placed, place.extent, f, nameOf(f), style)
    }
  }
  const peaks = tile.get('mountain_peak')
  if (peaks && z >= 11) {
    const style: LabelStyle = { size: 11, weight: 'normal', color: p.textSoft, halo: p.halo, haloWidth: 1.4 }
    for (const f of byRank(peaks.features)) {
      const ele = f.props.ele
      pointLabel(v, placed, peaks.extent, f, ele != null ? `${nameOf(f)}\n${String(ele)} m` : nameOf(f), style)
    }
  }
  if (!hidden.has('water')) {
    const waterStyle: LabelStyle = { size: 12, weight: 'normal', italic: true, color: p.waterText, halo: p.halo, haloWidth: 1.2 }
    const names = tile.get('water_name')
    if (names) {
      for (const f of names.features) {
        if (f.type === 1) pointLabel(v, placed, names.extent, f, nameOf(f), waterStyle)
        else if (f.type === 2) lineLabel(v, placed, names.extent, f, nameOf(f), waterStyle)
      }
    }
    const ways = tile.get('waterway')
    if (ways && z >= 13) {
      const style = { ...waterStyle, size: 11 }
      for (const f of ways.features) if (f.type === 2) lineLabel(v, placed, ways.extent, f, nameOf(f), style)
    }
  }
  const roadNames = tile.get('transportation_name')
  if (roadNames && z >= 13 && !hidden.has('roads')) {
    const style: LabelStyle = { size: zw([[13, 10], [18, 14]], z), weight: 'normal', color: p.textSoft, halo: p.halo, haloWidth: 1.4 }
    for (const f of roadNames.features) if (f.type === 2) lineLabel(v, placed, roadNames.extent, f, nameOf(f), style)
  }
}

function render(req: BakeRequest): ImageBitmap {
  const canvas = new OffscreenCanvas(req.size, req.size)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  const v: View = { ctx, z: req.z, r: req.size / 512, size: req.size, dz: req.dz, sx: req.sx, sy: req.sy }
  const hidden = new Set(req.hidden)
  if (!req.labelsOnly) {
    ctx.fillStyle = req.palette.background
    ctx.fillRect(0, 0, req.size, req.size)
  }
  const tile = req.buf.byteLength ? decodeTile(req.buf, LAYERS) : new Map<string, Layer>()
  if (!req.labelsOnly) drawBase(v, tile, req.palette, hidden)
  drawLabels(v, tile, req.palette, hidden)
  return canvas.transferToImageBitmap()
}

self.addEventListener('message', (event: MessageEvent<BakeRequest>) => {
  const { id } = event.data
  try {
    const bitmap = render(event.data)
    self.postMessage({ id, bitmap } satisfies BakeResponse, [bitmap])
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) } satisfies BakeResponse)
  }
})
