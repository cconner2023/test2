import type { CalendarEvent } from '../Types/CalendarTypes'

export type OverlayLinkState = 'full' | 'partial' | 'none'

export function resolveOverlayLink(event: CalendarEvent, overlayId: string): OverlayLinkState {
  if (event.linked_overlays?.includes(overlayId)) return 'full'
  if (event.linked_features?.some(f => f.overlay_id === overlayId)) return 'partial'
  return 'none'
}

export function isFeatureLinked(event: CalendarEvent, overlayId: string, featureId: string): boolean {
  if (event.linked_overlays?.includes(overlayId)) return true
  return event.linked_features?.some(f => f.overlay_id === overlayId && f.feature_id === featureId) ?? false
}

export function explicitlyLinkedFeatureIds(event: CalendarEvent, overlayId: string): string[] {
  return (event.linked_features ?? [])
    .filter(f => f.overlay_id === overlayId)
    .map(f => f.feature_id)
}
