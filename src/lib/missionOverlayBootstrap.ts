
import type { CalendarEvent } from '../Types/CalendarTypes'
import type { WriteOverlayParams, UseMapOverlayWriteResult } from '../Hooks/useMapOverlayWrite'

export type FieldEventCategory = 'mission' | 'training' | 'range'

const FIELD_EVENT_CATEGORIES: ReadonlySet<string> = new Set<FieldEventCategory>([
  'mission',
  'training',
  'range',
])

export function isFieldEvent(event: Pick<CalendarEvent, 'category'>): boolean {
  return FIELD_EVENT_CATEGORIES.has(event.category)
}

export interface EnsureOverlayArgs {
  event: CalendarEvent
  userId: string
  fallbackCenter: [number, number]
  defaultZoom?: number
  writeOverlay: UseMapOverlayWriteResult['writeOverlay']
}

export interface EnsureOverlayResult {
  overlayId: string
  created: boolean
  error?: string
}

export async function ensureMissionOverlay(args: EnsureOverlayArgs): Promise<EnsureOverlayResult> {
  const { event, fallbackCenter, defaultZoom = 13, writeOverlay } = args

  if (!isFieldEvent(event)) {
    return { overlayId: '', created: false, error: 'Event is not a field-type category' }
  }

  const existing = event.structured_location?.overlay_id
  if (existing) return { overlayId: existing, created: false }

  const overlayId = crypto.randomUUID()
  const name = overlayName(event)

  const params: WriteOverlayParams = {
    overlayId,
    clinicId: event.clinic_id,
    name,
    center: fallbackCenter,
    zoom: defaultZoom,
    features: [],
  }
  const result = await writeOverlay(params)
  if (!result) {
    return { overlayId: '', created: false, error: 'Failed to create overlay' }
  }
  return { overlayId, created: true }
}

function overlayName(event: CalendarEvent): string {
  const date = event.start_time.slice(0, 10)
  const trimmed = (event.title || '').trim()
  if (!trimmed) return `${event.category[0].toUpperCase() + event.category.slice(1)} · ${date}`
  return `${trimmed} · ${date}`
}
