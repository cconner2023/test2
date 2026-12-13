export type EventCategory =
  | 'training' | 'duty' | 'range' | 'appointment' | 'mission' | 'medevac' | 'leave' | 'other'

export type EventStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled'

import type { LinkedFeatureRef, StructuredLocation } from './MissionTypes'
import type { MedevacRequest } from './MedevacTypes'
import type { TrackingData } from './TrackingTypes'
import { toDateKey, toLocalISOString } from '../Utilities/dates'

export { toDateKey, toLocalISOString, militaryToHHMM, hhmmToMilitary } from '../Utilities/dates'
export type { LinkedFeatureRef, StructuredLocation } from './MissionTypes'

export const isTrackingEvent = (e: Pick<CalendarEvent, 'tracking_data'>): boolean => !!e.tracking_data

export interface CalendarEvent {
  id: string
  clinic_id: string
  title: string
  description: string | null
  category: EventCategory
  color?: CategorySwatchId | null
  status: EventStatus
  start_time: string
  end_time: string
  all_day: boolean
  location: string | null
  opord_notes: string | null
  uniform: string | null
  report_time: string | null
  assigned_to: string[]
  property_item_ids: string[]
  room_id?: string | null
  structured_location?: StructuredLocation | null
  linked_overlays?: string[] | null
  linked_features?: LinkedFeatureRef[] | null
  created_by: string
  created_at: string
  updated_at: string
  originId?: string
  target_clinic_ids?: string[]
  sub_cluster_id?: string | null
  field_positions?: Record<string, FieldPosition> | null
  medevac_data?: MedevacRequest | null
  intake_id?: string
  encounter_algorithm_id?: string | null
  tracking_data?: TrackingData | null
}

export interface FieldPosition {
  lat: number
  lng: number
  mgrs: string
  timestamp: string
}

export interface EventFormData {
  title: string
  description: string
  category: EventCategory
  color: CategorySwatchId | null
  status: EventStatus
  start_time: string
  end_time: string
  all_day: boolean
  location: string
  uniform: string
  report_time: string
  assigned_to: string[]
  property_item_ids: string[]
  room_id?: string | null
  structured_location?: StructuredLocation | null
  linked_overlays?: string[] | null
  linked_features?: LinkedFeatureRef[] | null
  medevac_data?: MedevacRequest | null
  clinic_id?: string | null
  sub_cluster_id?: string | null
  encounter_algorithm_id?: string | null
}

export const EVENT_CATEGORIES: { value: EventCategory; label: string; color: string; solidColor: string }[] = [
  { value: 'training',    label: 'Training',    color: 'bg-themeblue3/20',  solidColor: 'bg-themeblue3' },
  { value: 'duty',        label: 'Duty',        color: 'bg-themeblue3/20',  solidColor: 'bg-themeblue3' },
  { value: 'range',       label: 'Range',       color: 'bg-themeblue3/20',  solidColor: 'bg-themeblue3' },
  { value: 'appointment', label: 'Appointment', color: 'bg-themeblue3/20',  solidColor: 'bg-themeblue3' },
  { value: 'mission',     label: 'Mission',     color: 'bg-tertiary/20',    solidColor: 'bg-tertiary' },
  { value: 'medevac',     label: 'MEDEVAC',     color: 'bg-tertiary/20',    solidColor: 'bg-tertiary' },
  { value: 'leave',       label: 'Leave',       color: 'bg-tertiary/15',    solidColor: 'bg-tertiary' },
  { value: 'other',       label: 'Other',       color: 'bg-tertiary/20',    solidColor: 'bg-tertiary' },
]

export const CATEGORY_BG_MAP: Record<EventCategory, string> = {
  training: 'bg-themeblue3/20 border-themeblue3/30 text-primary',
  duty: 'bg-themeblue3/20 border-themeblue3/30 text-primary',
  range: 'bg-themeblue3/20 border-themeblue3/30 text-primary',
  appointment: 'bg-themeblue3/20 border-themeblue3/30 text-primary',
  mission: 'bg-tertiary/20 border-tertiary/20 text-secondary',
  medevac: 'bg-tertiary/20 border-tertiary/20 text-secondary',
  leave: 'bg-tertiary/10 border-tertiary/20 text-tertiary',
  other: 'bg-tertiary/20 border-tertiary/20 text-secondary',
}

export function getCategoryMeta(category: EventCategory) {
  return EVENT_CATEGORIES.find(c => c.value === category) ?? EVENT_CATEGORIES.find(c => c.value === 'other')!
}

export type CategorySwatchId = 'blue' | 'green' | 'amber' | 'red' | 'purple'

export const DEFAULT_SWATCH: CategorySwatchId = 'blue'

export interface CategorySwatch {
  id: CategorySwatchId
  label: string
  dot: string
  solid: string
  bg: string
}

export const CATEGORY_SWATCHES: Record<CategorySwatchId, CategorySwatch> = {
  blue:   { id: 'blue',   label: 'Blue',   dot: 'bg-themeblue3/20',  solid: 'bg-themeblue3',  bg: 'bg-themeblue3/20 border-themeblue3/30 text-primary' },
  green:  { id: 'green',  label: 'Green',  dot: 'bg-themegreen/20',  solid: 'bg-themegreen',  bg: 'bg-themegreen/20 border-themegreen/30 text-primary' },
  amber:  { id: 'amber',  label: 'Amber',  dot: 'bg-themeyellow/20', solid: 'bg-themeyellow', bg: 'bg-themeyellow/20 border-themeyellow/30 text-primary' },
  red:    { id: 'red',    label: 'Red',    dot: 'bg-themered/20',    solid: 'bg-themered',    bg: 'bg-themered/20 border-themered/30 text-primary' },
  purple: { id: 'purple', label: 'Purple', dot: 'bg-themepurple/20', solid: 'bg-themepurple', bg: 'bg-themepurple/20 border-themepurple/30 text-primary' },
}

export const CATEGORY_SWATCH_IDS: CategorySwatchId[] = ['blue', 'green', 'amber', 'red', 'purple']

export type CategoryColorMap = Partial<Record<EventCategory, CategorySwatchId>>

export function isEventEditable(_event: Pick<CalendarEvent, 'category'>, _isSupervisor: boolean): boolean {
  return true
}

export function createEmptyFormData(forDateKey?: string): EventFormData {
  const now = new Date()
  const start = new Date(now)
  start.setMinutes(0, 0, 0)
  start.setHours(start.getHours() + 1)

  if (forDateKey && forDateKey !== toDateKey(now)) {
    const [y, m, d] = forDateKey.split('-').map(Number)
    start.setFullYear(y, m - 1, d)
    start.setHours(8, 0, 0, 0)
  }

  const end = new Date(start)
  end.setHours(end.getHours() + 1)

  return {
    title: '',
    description: '',
    category: 'other',
    color: null,
    status: 'pending',
    start_time: toLocalISOString(start),
    end_time: toLocalISOString(end),
    all_day: false,
    location: '',
    uniform: '',
    report_time: '',
    assigned_to: [],
    property_item_ids: [],
    room_id: null,
    structured_location: null,
    linked_overlays: null,
    linked_features: null,
    medevac_data: null,
    encounter_algorithm_id: null,
  }
}

export function eventToFormData(event: CalendarEvent): EventFormData {
  return {
    title: event.title,
    description: event.description ?? '',
    category: event.category,
    color: event.color ?? null,
    status: event.status,
    start_time: event.start_time.slice(0, 16),
    end_time: event.end_time.slice(0, 16),
    all_day: event.all_day,
    location: event.location ?? '',
    uniform: event.uniform ?? '',
    report_time: event.report_time ?? '',
    assigned_to: event.assigned_to ?? [],
    property_item_ids: event.property_item_ids ?? [],
    room_id: event.room_id ?? null,
    structured_location: event.structured_location ?? null,
    linked_overlays: event.linked_overlays ?? null,
    linked_features: event.linked_features ?? null,
    medevac_data: event.medevac_data ?? null,
    encounter_algorithm_id: event.encounter_algorithm_id ?? null,
    sub_cluster_id: event.sub_cluster_id ?? null,
  }
}

export const MILITARY_TIME_OPTIONS: readonly string[] = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0')
  const m = i % 2 === 0 ? '00' : '30'
  return `${h}${m}`
})

export function formatShortDayLabel(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export function eventFallsOnDate(event: CalendarEvent, dateKey: string): boolean {
  const start = event.start_time.slice(0, 10)
  const end = event.end_time.slice(0, 10)
  return dateKey >= start && dateKey <= end
}

export function generateId(): string {
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export const STATUS_META: Record<EventStatus, { opacity: string; pulse: boolean; strikethrough: boolean }> = {
  pending:     { opacity: '',            pulse: false, strikethrough: false },
  in_progress: { opacity: '',            pulse: true,  strikethrough: false },
  completed:   { opacity: 'opacity-50',  pulse: false, strikethrough: true  },
  cancelled:   { opacity: 'opacity-40',  pulse: false, strikethrough: true  },
}

export const DAY_START_HOUR = 0
export const DAY_END_HOUR = 24
export const HOUR_HEIGHT_PX = 60
