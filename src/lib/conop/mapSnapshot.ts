import { getTileSource, getTileFromCache, getTileMeta, computeOverlayBbox } from '../mapTileService'
import type { TileTheme } from '../../Components/MapOverlay/ThemedTileLayer'
import { waypointIconSvg } from '../../Components/MapOverlay/WaypointIcon'
import { resolveColor, type OverlayFeature } from '../../Types/MapOverlayTypes'

type RecolorFn = (data: Uint8ClampedArray, theme: TileTheme) => void

const TILE_PX = 256
const STREET_ZOOM = 17

export function lngToWorldX(lng: number, z: number): number {
  return ((lng + 180) / 360) * Math.pow(2, z) * TILE_PX
}

export function latToWorldY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180
  const n = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
  return n * Math.pow(2, z) * TILE_PX
}

export function fitZoom(
  bbox: [number, number, number, number],
  w: number,
  h: number,
  maxZoom: number,
  minZoom = 0,
): number {
  const [west, south, east, north] = bbox
  for (let z = maxZoom; z >= minZoom; z--) {
    const spanX = lngToWorldX(east, z) - lngToWorldX(west, z)
    const spanY = latToWorldY(south, z) - latToWorldY(north, z)
    if (spanX <= w && spanY <= h) return z
  }
  return minZoom
}

export function padBbox(
  bbox: [number, number, number, number],
  frac: number,
): [number, number, number, number] {
  const [west, south, east, north] = bbox
  const dx = (east - west) * frac
  const dy = (north - south) * frac
  return [
    Math.max(-180, west - dx),
    Math.max(-85, south - dy),
    Math.min(180, east + dx),
    Math.min(85, north + dy),
  ]
}

export interface ConopSnapshotOptions {
  features: OverlayFeature[]
  overlayId?: string
  overlayIds?: string[]
  basemapId?: string
  theme: TileTheme
  width: number
  height: number
  padFrac?: number
}

export interface ConopSnapshotResult {
  pngBytes: Uint8Array
  width: number
  height: number
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

async function resolveTileUrl(
  source: ReturnType<typeof getTileSource>,
  overlayIds: string[],
  basemapId: string | undefined,
  z: number,
  x: number,
  y: number,
): Promise<{ url: string; revoke: boolean; dz: number } | null> {
  for (const overlayId of overlayIds) {
    const cached = await getTileFromCache(overlayId, z, x, y, basemapId)
    if (cached) return { url: URL.createObjectURL(cached), revoke: true, dz: 0 }
  }
  if (source.getBlob) {
    const blob = await source.getBlob(z, x, y)
    return blob ? { url: URL.createObjectURL(blob), revoke: true, dz: 0 } : null
  }
  try {
    const res = await fetch(source.url(z, x, y))
    if (res.ok) return { url: URL.createObjectURL(await res.blob()), revoke: true, dz: 0 }
  } catch {
  }
  for (let dz = 1; z - dz >= source.cacheZoomMin; dz++) {
    for (const overlayId of overlayIds) {
      const parent = await getTileFromCache(overlayId, z - dz, x >> dz, y >> dz, basemapId)
      if (parent) return { url: URL.createObjectURL(parent), revoke: true, dz }
    }
  }
  return null
}

async function drawTile(
  ctx: CanvasRenderingContext2D,
  source: ReturnType<typeof getTileSource>,
  overlayIds: string[],
  basemapId: string | undefined,
  theme: TileTheme,
  recolor: RecolorFn,
  z: number,
  x: number,
  y: number,
  destX: number,
  destY: number,
): Promise<void> {
  const resolved = await resolveTileUrl(source, overlayIds, basemapId, z, x, y)
  if (!resolved) return
  try {
    const img = await loadImage(resolved.url)
    const scratch = document.createElement('canvas')
    scratch.width = TILE_PX
    scratch.height = TILE_PX
    const sctx = scratch.getContext('2d')
    if (!sctx) return
    const parts = 2 ** resolved.dz
    const sw = img.width / parts
    const sh = img.height / parts
    sctx.drawImage(img, (x % parts) * sw, (y % parts) * sh, sw, sh, 0, 0, TILE_PX, TILE_PX)
    if (source.category === 'street') {
      try {
        const data = sctx.getImageData(0, 0, TILE_PX, TILE_PX)
        recolor(data.data, theme)
        sctx.putImageData(data, 0, 0)
      } catch {
      }
    }
    ctx.drawImage(scratch, destX, destY)
  } finally {
    if (resolved.revoke) URL.revokeObjectURL(resolved.url)
  }
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, topY: number): void {
  if (!text) return
  const fontPx = 13
  ctx.font = `600 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`
  const padX = 6
  const padY = 3
  const w = ctx.measureText(text).width + padX * 2
  const h = fontPx + padY * 2
  const x = cx - w / 2
  const y = topY - h
  const r = 4
  ctx.fillStyle = 'rgba(0,0,0,0.62)'
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(text, cx, y + h / 2 + 0.5)
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('Snapshot canvas produced no PNG blob'))
        return
      }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/png')
  })
}

export async function renderConopMapSnapshot(
  opts: ConopSnapshotOptions,
): Promise<ConopSnapshotResult | null> {
  const { features, overlayId, overlayIds, basemapId, theme, width, height, padFrac = 0.15 } = opts

  const backingOverlayIds = overlayIds?.length ? overlayIds : overlayId ? [overlayId] : []

  const drawable = features.filter((f) => f.geometry && f.geometry.length > 0)
  const rawBbox = computeOverlayBbox(drawable, 0)
  if (!rawBbox) return null
  const bbox = padBbox(rawBbox, padFrac)

  let effectiveBasemap = basemapId
  for (const oid of backingOverlayIds) {
    const meta = await getTileMeta(oid)
    if (!meta) continue
    if (!effectiveBasemap && meta.sourceId) effectiveBasemap = meta.sourceId
  }

  const source = getTileSource(effectiveBasemap)
  const maxZoom = Math.min(source.maxZoom, STREET_ZOOM)
  const z = fitZoom(bbox, width, height, maxZoom, source.minZoom)
  const { recolorPixels } = await import('../../Components/MapOverlay/ThemedTileLayer')

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const [br, bg, bb] = theme.background
  ctx.fillStyle = `rgb(${br},${bg},${bb})`
  ctx.fillRect(0, 0, width, height)

  const cxWorld = (lngToWorldX(bbox[0], z) + lngToWorldX(bbox[2], z)) / 2
  const cyWorld = (latToWorldY(bbox[3], z) + latToWorldY(bbox[1], z)) / 2
  const originX = cxWorld - width / 2
  const originY = cyWorld - height / 2

  const toPx = (lat: number, lng: number): [number, number] => [
    lngToWorldX(lng, z) - originX,
    latToWorldY(lat, z) - originY,
  ]

  const tileXMin = Math.floor(originX / TILE_PX)
  const tileXMax = Math.floor((originX + width) / TILE_PX)
  const tileYMin = Math.floor(originY / TILE_PX)
  const tileYMax = Math.floor((originY + height) / TILE_PX)
  const nTiles = Math.pow(2, z)

  const tileJobs: Promise<void>[] = []
  for (let tx = tileXMin; tx <= tileXMax; tx++) {
    for (let ty = tileYMin; ty <= tileYMax; ty++) {
      if (tx < 0 || ty < 0 || tx >= nTiles || ty >= nTiles) continue
      const destX = tx * TILE_PX - originX
      const destY = ty * TILE_PX - originY
      tileJobs.push(drawTile(ctx, source, backingOverlayIds, effectiveBasemap, theme, recolorPixels, z, tx, ty, destX, destY))
    }
  }
  await Promise.all(tileJobs)

  for (const f of drawable) {
    if (f.type !== 'area' || f.geometry.length < 3) continue
    const color = resolveColor(f.style?.color ?? 'var(--color-themeblue2)')
    ctx.beginPath()
    f.geometry.forEach(([lat, lng], i) => {
      const [px, py] = toPx(lat, lng)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.closePath()
    ctx.globalAlpha = 0.18
    ctx.fillStyle = color
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.lineWidth = (f.style?.weight ?? 2) + 0.5
    ctx.strokeStyle = color
    ctx.stroke()
  }

  for (const f of drawable) {
    if (f.type !== 'route' || f.geometry.length < 2) continue
    const color = resolveColor(f.style?.color ?? 'var(--color-themeblue2)')
    ctx.beginPath()
    f.geometry.forEach(([lat, lng], i) => {
      const [px, py] = toPx(lat, lng)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.lineWidth = (f.style?.weight ?? 2.5) + 0.5
    ctx.strokeStyle = color
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  const GLYPH = 26
  for (const f of drawable) {
    if (f.type !== 'waypoint' || f.geometry.length === 0) continue
    const [lat, lng] = f.geometry[0]
    const [px, py] = toPx(lat, lng)
    const color = resolveColor(f.style?.color ?? 'var(--color-themeblue2)')
    const svg = waypointIconSvg(f.waypoint_type, color, GLYPH, false)
    try {
      const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
      ctx.drawImage(img, px - GLYPH / 2, py - GLYPH / 2, GLYPH, GLYPH)
    } catch {
    }
  }

  for (const f of drawable) {
    if (!f.label) continue
    if (f.type === 'waypoint' && f.geometry.length > 0) {
      const [px, py] = toPx(f.geometry[0][0], f.geometry[0][1])
      drawLabel(ctx, f.label, px, py - GLYPH / 2 - 2)
    } else if ((f.type === 'route' || f.type === 'area') && f.geometry.length > 0) {
      let sx = 0
      let sy = 0
      for (const [lat, lng] of f.geometry) {
        const [px, py] = toPx(lat, lng)
        sx += px
        sy += py
      }
      const cx = sx / f.geometry.length
      const cy = sy / f.geometry.length
      drawLabel(ctx, f.label, cx, cy)
    }
  }

  const pngBytes = await canvasToPng(canvas)
  return { pngBytes, width, height }
}
