/** Geo-binding stored on the CalendarEvent. */
export interface StructuredLocation {
  overlay_id: string
  primary_waypoint_id?: string
}

/** Anchor for a single linked feature stored on CalendarEvent.linked_features. */
export interface LinkedFeatureRef {
  overlay_id: string
  feature_id: string
}
