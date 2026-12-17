import { getDb, type TileMetadata } from './offlineDb'
import { OFM_MAX_ZOOM, ofmTileUrl } from './openFreeMap'

export type { TileMetadata }

const BUFFER_DEG = 0.05
const CONCURRENCY = 4


export interface TileSourcePolicy {
  allowBulkCache: boolean
  rateLimitMs?: number
}

export type TileSourceCategory = 'street' | 'imagery' | 'topo'

export interface TileSource {
  id: string
  name: string
  url: (z: number, x: number, y: number) => string
  getBlob?: (z: number, x: number, y: number) => Promise<Blob | null>
  attribution: string
  minZoom: number
  maxZoom: number
  cacheZoomMin: number
  cacheZoomMax: number
  policy: TileSourcePolicy
  category: TileSourceCategory
  description?: string
  imported?: boolean
  vector?: VectorTileSpec
  labels?: VectorTileSpec
}

export interface VectorTileSpec {
  cacheId: string
  url: (z: number, x: number, y: number) => Promise<string>
  maxZoom: number
  cacheZoomMin: number
  cacheZoomMax: number
}

const OSM_SUBDOMAINS = ['a', 'b', 'c'] as const
const OFM_VECTOR: VectorTileSpec = { cacheId: 'osm-v', url: ofmTileUrl, maxZoom: OFM_MAX_ZOOM, cacheZoomMin: 8, cacheZoomMax: 14 }

export const TILE_SOURCES: Record<string, TileSource> = {
  osm: {
    id: 'osm',
    name: 'OpenStreetMap',
    url: (z, x, y) => {
      const sub = OSM_SUBDOMAINS[Math.abs(x + y) % OSM_SUBDOMAINS.length]
      return `https://${sub}.tile.openstreetmap.org/${z}/${x}/${y}.png`
    },
    attribution: 'OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',
    minZoom: 0,
    maxZoom: 19,
    cacheZoomMin: 8,
    cacheZoomMax: 13,
    policy: { allowBulkCache: true, rateLimitMs: 0 },
    category: 'street',
    vector: OFM_VECTOR,
    description: 'Default street map — themed to match the app.',
  },
  'esri-imagery': {
    id: 'esri-imagery',
    name: 'Satellite (Esri)',
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    minZoom: 0,
    maxZoom: 19,
    cacheZoomMin: 8,
    cacheZoomMax: 14,
    policy: { allowBulkCache: true, rateLimitMs: 50 },
    category: 'imagery',
    labels: OFM_VECTOR,
    description: 'Aerial / satellite imagery worldwide.',
  },
}

export const DEFAULT_SOURCE_ID = 'osm'

export function getTileSource(sourceId: string = DEFAULT_SOURCE_ID): TileSource {
  return TILE_SOURCES[sourceId] ?? TILE_SOURCES[DEFAULT_SOURCE_ID]
}

export function registerTileSource(source: TileSource): void {
  TILE_SOURCES[source.id] = source
}


function lngToTileX(lng: number, zoom: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, zoom))
}

function latToTileY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom),
  )
}


export function computeOverlayBbox(
  features: Array<{ geometry: [number, number][] }>,
  bufferDeg: number = BUFFER_DEG,
): [number, number, number, number] | null {
  let minLat = Infinity, maxLat = -Infinity
  let minLng = Infinity, maxLng = -Infinity
  let hasPoints = false

  for (const f of features) {
    for (const [lat, lng] of f.geometry) {
      hasPoints = true
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
      if (lng < minLng) minLng = lng
      if (lng > maxLng) maxLng = lng
    }
  }

  if (!hasPoints) return null

  return [
    Math.max(-180, minLng - bufferDeg),
    Math.max(-90,  minLat - bufferDeg),
    Math.min(180,  maxLng + bufferDeg),
    Math.min(90,   maxLat + bufferDeg),
  ]
}

export function countTilesForBbox(
  bbox: [number, number, number, number],
  sourceId: string = DEFAULT_SOURCE_ID,
): number {
  const src = getTileSource(sourceId)
  let count = countRange(bbox, src.cacheZoomMin, src.cacheZoomMax)
  const vec = src.vector ?? src.labels
  if (vec) count += countRange(bbox, vec.cacheZoomMin, vec.cacheZoomMax)
  return count
}

function countRange(bbox: [number, number, number, number], zMin: number, zMax: number): number {
  const [west, south, east, north] = bbox
  let count = 0
  for (let zoom = zMin; zoom <= zMax; zoom++) {
    const xMin = lngToTileX(west, zoom)
    const xMax = lngToTileX(east, zoom)
    const yMin = latToTileY(north, zoom)
    const yMax = latToTileY(south, zoom)
    count += (xMax - xMin + 1) * (yMax - yMin + 1)
  }
  return count
}

function* enumerateTiles(
  bbox: [number, number, number, number],
  zMin: number,
  zMax: number,
): Generator<{ z: number; x: number; y: number }> {
  const [west, south, east, north] = bbox
  for (let zoom = zMin; zoom <= zMax; zoom++) {
    const xMin = lngToTileX(west, zoom)
    const xMax = lngToTileX(east, zoom)
    const yMin = latToTileY(north, zoom)
    const yMax = latToTileY(south, zoom)
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        yield { z: zoom, x, y }
      }
    }
  }
}


function cacheKey(overlayId: string, sourceId: string, z: number, x: number, y: number): string {
  return `${overlayId}/${sourceId}/${z}/${x}/${y}`
}

function legacyCacheKey(overlayId: string, z: number, x: number, y: number): string {
  return `${overlayId}/${z}/${x}/${y}`
}


async function fetchTileBlob(url: string | Promise<string>): Promise<Blob | null> {
  try {
    const res = await fetch(await url)
    if (!res.ok) return null
    return await res.blob()
  } catch {
    return null
  }
}


export async function getTileFromCache(
  overlayId: string,
  z: number,
  x: number,
  y: number,
  sourceId: string = DEFAULT_SOURCE_ID,
): Promise<Blob | null> {
  try {
    const db = await getDb()
    const entry = await db.get('cachedTiles', cacheKey(overlayId, sourceId, z, x, y))
    if (entry?.data) return entry.data
    if (sourceId === DEFAULT_SOURCE_ID) {
      const legacy = await db.get('cachedTiles', legacyCacheKey(overlayId, z, x, y))
      return legacy?.data ?? null
    }
    return null
  } catch {
    return null
  }
}

export async function getTileMeta(overlayId: string): Promise<TileMetadata | null> {
  try {
    const db = await getDb()
    return (await db.get('tileMetadata', overlayId)) ?? null
  } catch {
    return null
  }
}

export async function getAllTileMeta(): Promise<Map<string, TileMetadata>> {
  try {
    const db = await getDb()
    const all = await db.getAll('tileMetadata')
    return new Map(all.map((m) => [m.overlayId, m]))
  } catch {
    return new Map()
  }
}


export async function downloadTilesForOverlay(
  overlayId: string,
  features: Array<{ geometry: [number, number][] }>,
  onProgress: (done: number, total: number) => void,
  sourceId: string = DEFAULT_SOURCE_ID,
): Promise<TileMetadata | null> {
  const source = getTileSource(sourceId)
  if (!source.policy.allowBulkCache) return null

  const bbox = computeOverlayBbox(features)
  if (!bbox) return null

  type Job = { z: number; x: number; y: number; cacheId: string; url: () => string | Promise<string> }
  const tiles: Job[] = [...enumerateTiles(bbox, source.cacheZoomMin, source.cacheZoomMax)]
    .map(t => ({ ...t, cacheId: source.id, url: () => source.url(t.z, t.x, t.y) }))
  const vector = source.vector ?? source.labels
  if (vector) {
    for (const t of enumerateTiles(bbox, vector.cacheZoomMin, vector.cacheZoomMax)) {
      tiles.push({ ...t, cacheId: vector.cacheId, url: () => vector.url(t.z, t.x, t.y) })
    }
  }
  const total = tiles.length
  let done = 0
  let sizeBytes = 0

  const db = await getDb()
  const queue = [...tiles]
  const rateLimitMs = source.policy.rateLimitMs ?? 0

  const worker = async () => {
    while (queue.length > 0) {
      const tile = queue.shift()
      if (!tile) break
      const blob = await fetchTileBlob(tile.url())
      if (blob) {
        await db.put('cachedTiles', {
          key: cacheKey(overlayId, tile.cacheId, tile.z, tile.x, tile.y),
          data: blob,
        })
        sizeBytes += blob.size
      }
      done++
      onProgress(done, total)
      if (rateLimitMs > 0) await new Promise(r => setTimeout(r, rateLimitMs))
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  const meta: TileMetadata = {
    overlayId,
    bbox,
    tileCount: total,
    sizeBytes,
    cachedAt: new Date().toISOString(),
    zoomMin: source.cacheZoomMin,
    zoomMax: source.cacheZoomMax,
    sourceId: source.id,
  }
  await db.put('tileMetadata', meta)
  return meta
}


export async function evictOverlayTiles(overlayId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['cachedTiles', 'tileMetadata'], 'readwrite')
  const tilesStore = tx.objectStore('cachedTiles')

  let cursor = await tilesStore.openCursor()
  while (cursor) {
    if ((cursor.key as string).startsWith(`${overlayId}/`)) {
      await cursor.delete()
    }
    cursor = await cursor.continue()
  }

  await tx.objectStore('tileMetadata').delete(overlayId)
  await tx.done
}


export function formatTileBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
