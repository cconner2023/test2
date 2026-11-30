/**
 * MGRSGridLayer — Leaflet GridLayer that draws UTM/MGRS grid lines on canvas tiles.
 *
 * Single-tier interval per zoom (no major/minor split — minor dashed lines were
 * unreadable). Labels are NOT drawn here; the peripheral label overlay
 * (MGRSGridLabels) renders eastings along the top edge and northings along
 * the right edge of the map container.
 *
 *   zoom ≤ 8   → 100 km
 *   zoom 9-11  → 10 km
 *   zoom 12-14 → 1 km
 *   zoom 15+   → 100 m
 */
import { latLngToUTM, utmToLatLng, utmZone } from './utmProjection'
import type { ThemeName, ThemeMode } from '../../Utilities/ThemeContext'

export interface GridTheme {
  lineColor: string
  lineColorMajor: string
  labelColor: string
  labelBg: string
}

const GRID_THEMES: Record<`${ThemeName}-${ThemeMode}`, GridTheme> = {
  'default-light':    { lineColor: 'rgba(0,66,92,0.75)',       lineColorMajor: 'rgba(0,66,92,0.95)',       labelColor: '#00425C', labelBg: 'rgba(240,242,245,0.9)' },
  'default-dark':     { lineColor: 'rgba(129,161,181,0.75)',   lineColorMajor: 'rgba(129,161,181,0.95)',   labelColor: '#81A1B5', labelBg: 'rgba(24,31,38,0.9)' },

  'ironclad-light':   { lineColor: 'rgba(160,100,20,0.80)',    lineColorMajor: 'rgba(160,100,20,1.00)',    labelColor: '#8B6010', labelBg: 'rgba(248,242,225,0.9)' },
  'ironclad-dark':    { lineColor: 'rgba(218,140,38,0.75)',    lineColorMajor: 'rgba(218,140,38,0.95)',    labelColor: '#C8901A', labelBg: 'rgba(30,26,20,0.9)' },

  'void-light':       { lineColor: 'rgba(0,110,148,0.78)',     lineColorMajor: 'rgba(0,110,148,1.00)',     labelColor: '#006E94', labelBg: 'rgba(238,242,248,0.9)' },
  'void-dark':        { lineColor: 'rgba(0,164,190,0.75)',     lineColorMajor: 'rgba(0,164,190,0.95)',     labelColor: '#00A4BE', labelBg: 'rgba(26,30,39,0.9)' },

  'slipstream-light': { lineColor: 'rgba(48,100,88,0.78)',     lineColorMajor: 'rgba(48,100,88,1.00)',     labelColor: '#306458', labelBg: 'rgba(242,244,240,0.9)' },
  'slipstream-dark':  { lineColor: 'rgba(90,142,130,0.75)',    lineColorMajor: 'rgba(90,142,130,0.95)',    labelColor: '#5A8E82', labelBg: 'rgba(20,32,36,0.9)' },

  'topo-light':       { lineColor: 'rgba(96,88,36,0.80)',      lineColorMajor: 'rgba(96,88,36,1.00)',      labelColor: '#605824', labelBg: 'rgba(241,234,211,0.9)' },
  'topo-dark':        { lineColor: 'rgba(164,148,76,0.75)',    lineColorMajor: 'rgba(164,148,76,0.95)',    labelColor: '#A4944C', labelBg: 'rgba(27,32,23,0.9)' },

  'violet-light':     { lineColor: 'rgba(100,60,160,0.78)',    lineColorMajor: 'rgba(100,60,160,1.00)',    labelColor: '#643CA0', labelBg: 'rgba(250,247,253,0.9)' },
  'violet-dark':      { lineColor: 'rgba(170,136,230,0.75)',   lineColorMajor: 'rgba(170,136,230,0.95)',   labelColor: '#AA88E6', labelBg: 'rgba(31,28,38,0.9)' },
}

export function getGridTheme(name: ThemeName, mode: ThemeMode): GridTheme {
  return GRID_THEMES[`${name}-${mode}`] ?? GRID_THEMES[`default-${mode}`]
}

export const GRID_THEME_LIGHT: GridTheme = GRID_THEMES['default-light']
export const GRID_THEME_DARK: GridTheme  = GRID_THEMES['default-dark']

export function gridIntervalMeters(zoom: number): number {
  if (zoom <= 8) return 100000
  if (zoom <= 11) return 10000
  if (zoom <= 14) return 1000
  return 100
}

export function formatGridLabel(value: number, interval: number): string {
  if (interval >= 100000) return `${Math.round(value / 100000)}`
  if (interval >= 10000) return `${Math.round((value % 100000) / 10000)}`
  if (interval >= 1000) return `${String(Math.round((value % 100000) / 1000)).padStart(2, '0')}`
  return `${String(Math.round((value % 100000) / 100)).padStart(3, '0')}`
}

// Lat/lng graticule interval in decimal degrees, chosen by zoom.
export function llGridInterval(zoom: number): number {
  if (zoom <= 3) return 10
  if (zoom <= 5) return 5
  if (zoom <= 7) return 1
  if (zoom <= 9) return 0.5
  if (zoom <= 11) return 0.1
  if (zoom <= 13) return 0.05
  if (zoom <= 15) return 0.01
  return 0.005
}

export function formatLLLabel(value: number, interval: number): string {
  const digits = interval >= 1 ? 0 : interval >= 0.1 ? 1 : interval >= 0.01 ? 2 : 3
  return `${value.toFixed(digits)}°`
}

export interface GridBounds {
  west: number
  south: number
  east: number
  north: number
}

type LineFeature = { type: 'Feature'; properties: { axis: 'x' | 'y'; value: number }; geometry: { type: 'LineString'; coordinates: [number, number][] } }
export type GridCollection = { type: 'FeatureCollection'; interval: number; features: LineFeature[] }

const MAX_LINES = 160
const MGRS_STEPS = [100, 1000, 10000, 100000]
const LL_STEPS = [0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 10]

function coarsen(steps: number[], start: number, count: (iv: number) => number): number | null {
  for (let i = Math.max(0, steps.indexOf(start)); i < steps.length; i++) {
    if (count(steps[i]) <= MAX_LINES) return steps[i]
  }
  return null
}

function line(coords: [number, number][], axis: 'x' | 'y', value: number): LineFeature {
  return { type: 'Feature', properties: { axis, value }, geometry: { type: 'LineString', coordinates: coords } }
}

export function buildMGRSGrid(b: GridBounds, zoom: number): GridCollection {
  const features: LineFeature[] = []
  const zone = utmZone((b.west + b.east) / 2)
  const northern = (b.south + b.north) / 2 >= 0
  const corners = [
    latLngToUTM(b.north, b.west, zone), latLngToUTM(b.north, b.east, zone),
    latLngToUTM(b.south, b.east, zone), latLngToUTM(b.south, b.west, zone),
  ]
  const minE = Math.min(...corners.map(c => c.easting))
  const maxE = Math.max(...corners.map(c => c.easting))
  const minN = Math.min(...corners.map(c => c.northing))
  const maxN = Math.max(...corners.map(c => c.northing))
  const base = gridIntervalMeters(Math.floor(zoom))
  const interval = coarsen(MGRS_STEPS, base, iv => (maxE - Math.floor(minE / iv) * iv) / iv + (maxN - Math.floor(minN / iv) * iv) / iv)
  if (interval == null) return { type: 'FeatureCollection', interval: base, features }
  const startE = Math.floor(minE / interval) * interval
  const startN = Math.floor(minN / interval) * interval
  const steps = 24
  const toLngLat = (e: number, n: number): [number, number] | null => {
    const [lat, lng] = utmToLatLng(e, n, zone, northern)
    return lat < -85 || lat > 85 ? null : [lng, lat]
  }
  for (let e = startE; e <= maxE + interval; e += interval) {
    const coords: [number, number][] = []
    for (let i = 0; i <= steps; i++) { const p = toLngLat(e, startN + (maxN + interval - startN) * (i / steps)); if (p) coords.push(p) }
    if (coords.length > 1) features.push(line(coords, 'x', e))
  }
  for (let n = startN; n <= maxN + interval; n += interval) {
    const coords: [number, number][] = []
    for (let i = 0; i <= steps; i++) { const p = toLngLat(startE + (maxE + interval - startE) * (i / steps), n); if (p) coords.push(p) }
    if (coords.length > 1) features.push(line(coords, 'y', n))
  }
  return { type: 'FeatureCollection', interval, features }
}

export function buildLLGrid(b: GridBounds, zoom: number): GridCollection {
  const features: LineFeature[] = []
  const base = llGridInterval(Math.floor(zoom))
  const interval = coarsen(LL_STEPS, base, iv => (b.east - Math.floor(b.west / iv) * iv) / iv + (b.north - Math.floor(b.south / iv) * iv) / iv)
  if (interval == null) return { type: 'FeatureCollection', interval: base, features }
  const startLat = Math.floor(b.south / interval) * interval
  const startLng = Math.floor(b.west / interval) * interval
  for (let lng = startLng; lng <= b.east + interval; lng += interval) {
    features.push(line([[lng, Math.max(-85, b.south - interval)], [lng, Math.min(85, b.north + interval)]], 'x', lng))
  }
  for (let lat = startLat; lat <= b.north + interval; lat += interval) {
    if (lat < -85 || lat > 85) continue
    const coords: [number, number][] = []
    for (let lng = startLng - interval; lng <= b.east + interval; lng += interval) coords.push([lng, lat])
    features.push(line(coords, 'y', lat))
  }
  return { type: 'FeatureCollection', interval, features }
}
