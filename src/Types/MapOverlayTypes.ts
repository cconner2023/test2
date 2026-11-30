export type WaypointType =
  | 'circle' | 'cross' | 'triangle'
  | 'friendly' | 'enemy' | 'neutral'
  | 'lz' | 'pz' | 'dz'
  | 'ccp' | 'axp' | 'obj' | 'rally'
  | 'hazard' | 'target' | 'supply' | 'vehicle' | 'medic' | 'comms'

export type FeatureType = 'waypoint' | 'route' | 'area'

export type DrawMode = 'pan' | 'pin' | 'route' | 'area' | 'drag' | 'measure' | 'track'

export interface FeatureStyle {
  color: string
  weight?: number
  dash?: string
  opacity?: number
}

export interface OverlayFeature {
  id: string
  overlay_id: string
  type: FeatureType
  geometry: [number, number][]
  label: string
  style: FeatureStyle
  waypoint_type?: WaypointType
  mgrs?: string
  notes?: string
  created_at: string
  updated_at: string
  recorded?: boolean
  recorded_started_at?: string
  recorded_ended_at?: string
  tracking?: boolean
}

export interface MapOverlay {
  id: string
  clinic_id: string
  name: string
  description?: string
  center: [number, number]
  zoom: number
  features: OverlayFeature[]
  created_by: string
  created_at: string
  updated_at: string
  originId?: string
  target_clinic_ids?: string[]
}

export interface LocalMapOverlay extends MapOverlay {
  _sync_status: 'pending' | 'synced' | 'error'
  _sync_retry_count: number
  _last_sync_error: string | null
  _last_sync_error_message: string | null
  _feature_origin_ids?: Record<string, string>
}

export const WAYPOINT_LABELS: Record<WaypointType, string> = {
  circle: 'Point',
  cross: 'Cross',
  triangle: 'Triangle',
  friendly: 'Friendly',
  enemy: 'Enemy',
  neutral: 'Neutral',
  lz: 'LZ',
  pz: 'PZ',
  dz: 'DZ',
  ccp: 'CCP',
  axp: 'AXP',
  obj: 'OBJ',
  rally: 'Rally',
  hazard: 'Hazard',
  target: 'Target',
  supply: 'Supply',
  vehicle: 'Vehicle',
  medic: 'Medic',
  comms: 'Comms',
}

export const WAYPOINT_CATEGORIES: { id: string; label: string; types: WaypointType[] }[] = [
  { id: 'basic', label: 'Basic', types: ['circle', 'cross', 'triangle'] },
  { id: 'forces', label: 'Forces', types: ['friendly', 'enemy', 'neutral'] },
  { id: 'zones', label: 'Zones', types: ['lz', 'pz', 'dz', 'rally'] },
  { id: 'mission', label: 'Mission', types: ['obj', 'ccp', 'axp', 'target'] },
  { id: 'assets', label: 'Assets', types: ['supply', 'vehicle', 'medic', 'comms'] },
  { id: 'caution', label: 'Caution', types: ['hazard'] },
]

export const PIN_GLYPHS: WaypointType[] = [
  'circle', 'cross', 'triangle',
  'lz', 'pz', 'dz', 'rally',
  'obj', 'ccp', 'axp', 'target',
]

export const TACTICAL_COLORS = [
  { name: 'Blue', hex: 'var(--color-themeblue2)' },
  { name: 'Red', hex: 'var(--color-themeredred)' },
  { name: 'Green', hex: 'var(--color-themegreen)' },
  { name: 'Yellow', hex: 'var(--color-themeyellow)' },
  { name: 'Purple', hex: 'var(--color-themepurple)' },
] as const

export type TacticalColor = typeof TACTICAL_COLORS[number]

export const DEFAULT_FEATURE_STYLE: FeatureStyle = {
  color: 'var(--color-themeblue2)',
  weight: 3,
  opacity: 1,
}

export function resolveColor(color: string): string {
  if (typeof window === 'undefined' || !color.startsWith('var(')) return color
  const match = color.match(/var\(([^),]+)/)
  if (!match) return color
  const resolved = getComputedStyle(document.documentElement)
    .getPropertyValue(match[1].trim())
    .trim()
  return resolved || color
}
