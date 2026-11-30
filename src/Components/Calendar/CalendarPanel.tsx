import { useState, useCallback, useMemo, useRef, useEffect, type MutableRefObject } from 'react'
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import { Clock, Users2, CalendarDays, X, Check, CalendarPlus, CalendarOff, Square, Columns3, ListChecks, Grid2x2, CalendarRange, SlidersHorizontal, ChevronLeft, MoreHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { buildEventMenuItems, buildEventStatusReactions } from './eventMenu'
import { exportEventConop, gatherLinkedGeometry } from '../../lib/conop/exportEventConop'
import { getTileTheme } from '../MapOverlay/ThemedTileLayer'
import { useTheme } from '../../Utilities/ThemeContext'
import { useMapOverlaysStore } from '../../stores/useMapOverlaysStore'
import { useShallow } from 'zustand/react/shallow'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { EventForm } from './EventForm'
import type { EventFormHandle } from './EventForm'
import { EventDetailPanel } from './EventDetailPanel'
import { DayView } from './DayView'
import { TripleDayView } from './TripleDayView'
import { DaySummaryView } from './DaySummaryView'
import { TroopsToTaskView } from './TroopsToTaskView'
import { InfiniteScrollCalendar } from './InfiniteScrollCalendar'
import { useShareToChat } from '../Messages/ShareToChatPicker'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { PaneCard, type PaneCardProps } from '@/Components/primitives/PaneCard'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { Sheet } from '@/Components/primitives/Sheet'
import { useStack } from '@/Components/primitives/useStack'
import { StackNavContext } from '../stackNav'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { AddFab } from '@/Components/primitives/AddFab'
import { CalendarCSVImport } from './CalendarCSVImportDrawer'
import { useAuthStore } from '../../stores/useAuthStore'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { useCalendarStore } from '../../stores/useCalendarStore'
import { createAssignment, updateAssignmentCalendarOriginId } from '../../lib/trainingService'
import { useDispatchCalendarEvents, DISPATCH_CAL_ID_PREFIX } from '../../Hooks/useDispatchCalendarEvents'
import { DispatchExpiryDetail } from './DispatchExpiryDetail'
import { useNavigationStore } from '../../stores/useNavigationStore'
import type { CalendarPrefill } from '../../stores/useNavigationStore'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import { useClinicGroupedMedics } from '../../Hooks/useClinicGroupedMedics'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useCalendarSync } from '../../Hooks/useCalendarSync'
import { useCalendarWrite } from '../../Hooks/useCalendarWrite'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { useAuth } from '../../Hooks/useAuth'
import { getOverlays } from '../../lib/mapOverlayService'
import { useMapOverlayWrite } from '../../Hooks/useMapOverlayWrite'
import type { OverlayOption } from './EventForm'
import { getInitials } from '../../Utilities/nameUtils'
import type { CalendarEvent, EventFormData, EventStatus } from '../../Types/CalendarTypes'
import {
  eventToFormData, toDateKey, eventFallsOnDate, generateId, createEmptyFormData,
  isEventEditable, toLocalISOString,
} from '../../Types/CalendarTypes'
import { useClinicCategoryColorsSync } from '../../Hooks/useClinicCategoryColors'
import { shareCalendar, shareTroopsToTaskCsv, shareSingleEvent } from '../../lib/calendarExport'

type PanelView = 'calendar' | 'detail' | 'form' | 'import' | 'dispatch'
type DayDrawerView = 'detail' | 'edit' | 'create'

function compactAnchorRect(r: DOMRect, w: number, h: number): DOMRect {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - w - 12))
  const top = Math.max(12, Math.min(r.top, vh - h - 80))
  return { x: left, y: top, left, top, width: w, height: h, right: left + w, bottom: top + h, toJSON() {} } as DOMRect
}

function cloneTime(event: CalendarEvent): string {
  const day = new Date(event.start_time).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (event.all_day) return `${day} · All day`
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  return `${day} · ${fmt(event.start_time)} – ${fmt(event.end_time)}`
}

/**
 * Lift anchor for an EVENT peek. The clone is a faithful copy of the tapped row
 * (its real on-screen size/position), so we anchor off the real rect and only
 * clamp it on-screen.
 */
function eventLiftAnchor(r: DOMRect): DOMRect {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = r.width
  const height = r.height
  const rawLeft = r.left
  const left = Math.max(12, Math.min(rawLeft, vw - width - 12))
  const top = Math.max(12, Math.min(r.top, vh - height - 80))
  return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() {} } as DOMRect
}

/** Generic lifted-row clone for a day cell — a date chip. */
function DayClone({ dateKey }: { dateKey: string }) {
  const label = new Date(dateKey + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return (
    <div className="w-full rounded-xl border border-primary/10 bg-themewhite px-3 py-2.5 flex items-center gap-2">
      <CalendarDays size={14} className="text-tertiary shrink-0" />
      <span className="text-sm font-semibold text-primary truncate">{label}</span>
    </div>
  )
}

/** One labeled icon-toggle row inside the view-config popover. Mirrors the
 *  CalendarDrawer settings idiom (label + ActionPill of icon options) so the
 *  controls read identically wherever they surface. */
function ConfigRow<T extends string | number | boolean>({ label, options, current, onPick }: {
  label: string
  options: { value: T; icon: LucideIcon; ariaLabel: string; text: string }[]
  current: T
  onPick: (v: T) => void
}) {
  const selected = options.find(o => o.value === current)
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-primary">{label}</p>
        {selected && <p className="text-[10pt] text-tertiary truncate">{selected.text}</p>}
      </div>
      <ActionPill shadow="sm" className="shrink-0">
        {options.map(opt => {
          const isActive = current === opt.value
          const Icon = opt.icon
          return (
            <button
              key={String(opt.value)}
              onClick={() => onPick(opt.value)}
              aria-label={opt.ariaLabel}
              aria-pressed={isActive}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                isActive ? 'bg-themeblue2 text-white' : 'bg-themeblue2/8 text-primary'
              }`}
            >
              <Icon size={16} />
            </button>
          )
        })}
      </ActionPill>
    </div>
  )
}

interface CalendarPanelProps {
  onBack: () => void
  scrollNonce?: number
  onOpenControls?: () => void
  actionsRef?: MutableRefObject<CalendarPanelActions | null>
}

export interface CalendarPanelActions {
  newEvent: () => void
  openImport: () => void
  exportIcs: () => void
  exportTroopsToTask: () => void
}

export function CalendarPanel({ onBack, scrollNonce, onOpenControls, actionsRef }: CalendarPanelProps) {
  const isMobile = useIsMobile()
  const [panelView, setPanelView] = useState<PanelView>('calendar')
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)
  // View-config popover — opened by the island's leading "view options" button.
  // Holds the active view's layout/sub-scope options so they live on the island
  // instead of buried in the settings drawer.
  const [showViewConfig, setShowViewConfig] = useState(false)

  const calendarDrawerEventId = useNavigationStore(s => s.calendarDrawerEventId)
  const calendarDrawerEventEditMode = useNavigationStore(s => s.calendarDrawerEventEditMode)
  const clearCalendarDrawerEventId = useNavigationStore(s => s.clearCalendarDrawerEventId)
  const pendingCalendarAction = useNavigationStore(s => s.pendingCalendarAction)
  const clearPendingCalendarAction = useNavigationStore(s => s.clearPendingCalendarAction)
  const clearCalendarPrefill = useNavigationStore(s => s.clearCalendarPrefill)
  const returnFromCalendar = useNavigationStore(s => s.returnFromCalendar)

  const eventFormRef = useRef<EventFormHandle>(null)
  // Live title mirrored up from the open EventForm so the drawer/sheet/desktop
  // headers can show it (map-overlay-style title-in-header). EventForm reports
  // it on mount + every keystroke; empty falls back to "New/Edit Event".
  const [formTitle, setFormTitle] = useState('')

  const { clinicId, surrogateClinicIds, supervisingClinicId, profile, user } = useAuth()
  // Active operating-as clinic — the single source of truth for clinic-scoped
  // sub-fetches and the default clinic_id on
  // new events. supervisingClinicId falls back to home on fresh sessions.
  const activeClinicId = supervisingClinicId ?? clinicId
  // Clinic options for the EventForm picker. Includes every active loan; the
  // form hides the picker entirely when length < 2.
  const clusterDirectory = useClusterDirectoryVersion()
  const clinicFormOptions = useMemo(() => {
    const opts: { id: string; name: string }[] = []
    if (clinicId) opts.push({ id: clinicId, name: clusterLabel(clinicId, profile.clinicName) || 'Assigned' })
    const loans = profile.surrogateClinics ?? []
    for (const id of surrogateClinicIds) {
      opts.push({ id, name: clusterLabel(id, loans.find((c) => c.id === id)?.name) || 'Surrogate' })
    }
    return opts
  }, [clinicId, surrogateClinicIds, profile.clinicName, profile.surrogateClinics, clusterDirectory])
  const { writeEvent, vaultUpdate, deleteEvent: calendarDeleteEvent, isWriting } = useCalendarWrite()
  const { writeOverlay } = useMapOverlayWrite()
  useClinicCategoryColorsSync(activeClinicId)
  const [isFormPending, setIsFormPending] = useState(false)
  // Re-entrancy guard for the save handlers. The Save pill lives in the drawer/
  // sheet header on mobile — OUTSIDE the LoadingOverlay's relative container —
  // so the opaque HUD doesn't cover it and a second tap during the awaited vault
  // fanout would mint a duplicate event (new events use a fresh generateId).
  // A synchronous ref (state is a render behind) makes any re-entry a no-op.
  const savingRef = useRef(false)

  // Kick off IDB hydration + vault subscription
  useCalendarSync()

  // Load overlay options for the event form — scoped to operating-as clinic
  useEffect(() => {
    if (!activeClinicId) return
    getOverlays(activeClinicId).then(result => {
      if (result.ok) {
        setOverlayOptions(result.data.map(o => ({
          id: o.id,
          name: o.name,
          center: o.center,
          features: o.features.map(f => ({
            id: f.id,
            label: f.label || '(unnamed)',
            type: f.type,
            lat: f.geometry[0]?.[0],
            lng: f.geometry[0]?.[1],
          })),
        })))
      }
    }).catch(() => {})
  }, [activeClinicId])

  const [overlayOptions, setOverlayOptions] = useState<OverlayOption[]>([])

  // Footer Add action for the Location picker — creates a new overlay with
  // the supplied name (falls back to a date-stamped placeholder when blank).
  const handleCreateOverlayForEvent = useCallback(async (rawName: string): Promise<string | null> => {
    if (!activeClinicId || !user) return null
    const overlayId = crypto.randomUUID()
    const today = toDateKey(new Date())
    const name = rawName.trim() || `Field map · ${today}`
    const saved = await writeOverlay({
      overlayId,
      clinicId: activeClinicId,
      name,
      center: [0, 0],
      zoom: 13,
      features: [],
    })
    if (!saved) return null
    setOverlayOptions(prev => [...prev, { id: overlayId, name, features: [] }])
    return overlayId
  }, [activeClinicId, user, writeOverlay])

  const isSupervisor = useAuthStore(s => s.isSupervisorRole)

  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ eventId: string; rect: DOMRect; html: string } | null>(null)
  const [dayContextMenu, setDayContextMenu] = useState<{ dateKey: string; rect: DOMRect } | null>(null)
  const [moveModeEventId, setMoveModeEventId] = useState<string | null>(null)
  const moveToDateRef = useRef<(eventId: string, targetDateKey: string) => void>(() => {})
  const { share: shareToChat, picker: shareToChatPicker } = useShareToChat()
  const [newEventDateKey, setNewEventDateKey] = useState<string | undefined>(undefined)
  const [newEventPrefill, setNewEventPrefill] = useState<CalendarPrefill | null>(null)

  const [showDayDrawer, setShowDayDrawer] = useState(false)
  const [dayDrawerView, setDayDrawerView] = useState<DayDrawerView>('detail')
  const [dayDrawerEventId, setDayDrawerEventId] = useState<string | null>(null)

  const { medics: allMedics } = useClinicMedics()
  const { ownClinicMedics } = useClinicGroupedMedics(allMedics)
  // Medic name resolver — shared across detail panel and form
  const medicLookup = useMemo(() => {
    const map = new Map<string, { id: string; initials: string; name: string; credential?: string; avatarId?: string | null; firstName?: string | null; lastName?: string | null }>()
    for (const m of ownClinicMedics) {
      const rank = m.rank ? m.rank + ' ' : ''
      const last = m.lastName ?? ''
      const first = m.firstName ? ', ' + m.firstName.charAt(0) + '.' : ''
      map.set(m.id, {
        id: m.id,
        initials: getInitials(m.firstName, m.lastName),
        name: rank + last + first,
        credential: m.credential ?? undefined,
        avatarId: m.avatarId,
        firstName: m.firstName,
        lastName: m.lastName,
      })
    }
    return map
  }, [ownClinicMedics])

  const medicList = useMemo(() => Array.from(medicLookup.values()), [medicLookup])

  const propertyStoreItems = usePropertyStore(s => s.items)
  // CONOP export inputs — overlays cache (geometry source) + active tile theme.
  // Shared with EventDetailPanel so both surfaces export an identical CONOP.
  const overlaysCache = useMapOverlaysStore(s => s.overlays)
  const { theme, themeName } = useTheme()
  const propertyItems = useMemo(() =>
    propertyStoreItems.filter(i => !i.parent_item_id).map(i => ({
      id: i.id,
      name: i.name,
      nsn: i.nsn,
      serial_number: i.serial_number,
    })),
    [propertyStoreItems]
  )

  const resolveAssigned = useCallback((ids: string[]) =>
    ids.map(id => medicLookup.get(id) ?? { id, initials: '?', name: 'Unknown' }),
    [medicLookup]
  )

  const resolvePropertyItems = useCallback((ids: string[]) =>
    ids.map(id => {
      const item = propertyStoreItems.find(i => i.id === id)
      return item ? { id: item.id, name: item.name, nsn: item.nsn } : { id, name: 'Unknown Item', nsn: null }
    }),
    [propertyStoreItems]
  )

  const {
    viewMode, setViewMode,
    events,
    selectedEventId, selectEvent,
    assignPersonnel, unassignPersonnel,
    personnelFilter,
    setMonthLabel,
    selectedDateStr, storeSetSelectedDate,
    vaultReplayDone,
    hydrationError, clearHydrationError,
    daySpan, setDaySpan,
    hideWeekends, setHideWeekends,
    t2tZoom, setT2TZoom,
    clusterFilter,
  } = useCalendarStore(useShallow(s => ({
    viewMode: s.currentView,
    setViewMode: s.setView,
    events: s.events,
    selectedEventId: s.selectedEventId,
    selectEvent: s.selectEvent,
    assignPersonnel: s.assignPersonnel,
    unassignPersonnel: s.unassignPersonnel,
    personnelFilter: s.personnelFilter,
    setMonthLabel: s.setMonthLabel,
    selectedDateStr: s.selectedDate,
    storeSetSelectedDate: s.setSelectedDate,
    vaultReplayDone: s.vaultReplayDone,
    hydrationError: s.hydrationError,
    clearHydrationError: s.clearHydrationError,
    daySpan: s.daySpan,
    setDaySpan: s.setDaySpan,
    hideWeekends: s.hideWeekends,
    setHideWeekends: s.setHideWeekends,
    t2tZoom: s.t2tZoom,
    setT2TZoom: s.setT2TZoom,
    clusterFilter: s.clusterFilter,
  })))

  const handleEventStatusChange = useCallback(async (id: string, next: import('../../Types/CalendarTypes').EventStatus) => {
    const event = events.find(e => e.id === id)
    if (!event) return
    await writeEvent({ ...event, status: next, updated_at: new Date().toISOString() })
  }, [events, writeEvent])

  // Deep-link from external sources (e.g. Mission Board) — open specific event in detail or edit view
  useEffect(() => {
    if (!calendarDrawerEventId) return
    const eventId = calendarDrawerEventId
    const editMode = calendarDrawerEventEditMode
    selectEvent(eventId)
    if (editMode) {
      const ev = useCalendarStore.getState().events.find(e => e.id === eventId)
      if (ev && isEventEditable(ev, isSupervisor)) {
        setEditingEvent(ev)
        if (isMobile) {
          setDayDrawerEventId(eventId)
          setDayDrawerView('edit')
          setShowDayDrawer(true)
        } else {
          setPanelView('form')
        }
        clearCalendarDrawerEventId()
        return
      }
    }
    if (isMobile) {
      setDayDrawerEventId(eventId)
      setDayDrawerView('detail')
      setShowDayDrawer(true)
    } else {
      setPanelView('detail')
    }
    clearCalendarDrawerEventId()
  }, [calendarDrawerEventId]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectedDate = useMemo(() => new Date(selectedDateStr + 'T00:00:00'), [selectedDateStr])
  const setSelectedDate = useCallback((d: Date) => storeSetSelectedDate(toDateKey(d)), [storeSetSelectedDate])

  const selectedDateKey = toDateKey(selectedDate)

  // Cluster scope: a loaned user can reach their home clinic plus every
  // active loan, so events from any of those clinics render regardless of
  // the operating-as toggle. The assigned_to clause is the safety net for
  // legacy / mis-tagged events that don't carry a reachable clinic_id.
  const userId = user?.id ?? null
  const reachableClinicIds = useMemo(() => {
    const set = new Set<string>()
    if (clinicId) set.add(clinicId)
    for (const id of surrogateClinicIds) set.add(id)
    return set
  }, [clinicId, surrogateClinicIds])
  // Derived dispatch-expiry entries (vehicles on dispatch). Merged in below AFTER
  // all filters so they always surface. Not store events, so the calendar's own
  // edit/move/delete can't act on them — selecting one opens the dispatch detail
  // instead (handleSelectEvent). See useDispatchCalendarEvents.
  const dispatchCalEvents = useDispatchCalendarEvents(clinicId)
  // The tapped dispatch-expiry entry, resolved to the audit event behind it. Its
  // detail is a right-pane view (desktop, panelView 'dispatch') or its own Sheet
  // (mobile) — NOT the event detail panel, which only speaks store events.
  const [dispatchDetail, setDispatchDetail] = useState<{ dispatchId: string; subjectId: string } | null>(null)
  const filteredEvents = useMemo(() => {
    let out = events
    if (reachableClinicIds.size > 0) {
      out = out.filter(e =>
        reachableClinicIds.has(e.clinic_id) ||
        (userId !== null && e.assigned_to.includes(userId)) ||
        // Cross-cluster: an event distributed to any clinic I reach (its
        // assignee is loaned into / a home member of one of my clinics) is
        // mine to see, even though its authoring clinic_id is foreign. Mirrors
        // the fan-out target set so distribution and visibility stay symmetric.
        (e.target_clinic_ids?.some(c => reachableClinicIds.has(c)) ?? false)
      )
    }
    // Render-only cluster narrowing (loaned users). null = all reachable.
    // An event belongs to a cluster if it was authored there or fanned there.
    if (clusterFilter !== null && clusterFilter.length > 0) {
      out = out.filter(e =>
        clusterFilter.includes(e.clinic_id) ||
        (e.target_clinic_ids?.some(c => clusterFilter.includes(c)) ?? false)
      )
    }
    // Sub-cluster (platoon/squad) narrowing is now driven entirely by the grouped
    // personnel tree → personnelFilter (tapping a sub-unit header selects all its
    // members). The old standalone subClusterFilter lens was removed as a duplicate.
    if (personnelFilter.length > 0) {
      out = out.filter(e =>
        e.assigned_to.length === 0 || e.assigned_to.some(id => personnelFilter.includes(id))
      )
    }
    // Append derived dispatch-expiry entries last so they always show regardless
    // of personnel/cluster filters (ops-critical, not assignable).
    return dispatchCalEvents.length ? [...out, ...dispatchCalEvents] : out
  }, [events, personnelFilter, clusterFilter, clinicId, reachableClinicIds, userId, ownClinicMedics, dispatchCalEvents])

  // Troops-to-Task roster tracks the grouped personnel tree: with an active
  // personnel filter the grid shows exactly the selected people (the viewer is
  // always kept so they never lose their own lane); otherwise the full clinic
  // roster. NOT applied to medicList (the EventForm assignee picker) — assignment
  // must still reach the whole clinic regardless of the view filter.
  const scopedMedics = useMemo(() => {
    if (personnelFilter.length === 0) return ownClinicMedics
    const sel = new Set(personnelFilter)
    return ownClinicMedics.filter(m => sel.has(m.id) || m.id === userId)
  }, [ownClinicMedics, personnelFilter, userId])

  const dayEvents = useMemo(() =>
    filteredEvents
      .filter(e => eventFallsOnDate(e, selectedDateKey))
      .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [filteredEvents, selectedDateKey]
  )

  const selectedEvent = useMemo(() =>
    selectedEventId ? events.find(e => e.id === selectedEventId) ?? null : null,
    [events, selectedEventId]
  )

  // ── Date selection ──

  const handleSelectDate = useCallback((date: Date) => {
    if (moveModeEventId) {
      moveToDateRef.current(moveModeEventId, toDateKey(date))
      setMoveModeEventId(null)
      return
    }
    setSelectedDate(date)
    if (viewMode === 'month') {
      setViewMode('day')
    }
  }, [viewMode, moveModeEventId, setSelectedDate, setViewMode])

  // View pills only switch the view now — the sub-scope options live behind the
  // island's dedicated "view options" button (setShowViewConfig). Switching view
  // closes any open config so the popover never shows a stale view's options.
  const selectView = useCallback((v: 'month' | 'day' | 'troops') => {
    if (viewMode !== v) {
      setViewMode(v)
      setShowViewConfig(false)
    }
  }, [viewMode, setViewMode])

  const handlePrevDay = useCallback(() => {
    const prev = new Date(selectedDate)
    prev.setDate(prev.getDate() - 1)
    setSelectedDate(prev)
  }, [selectedDate, setSelectedDate])

  const handleNextDay = useCallback(() => {
    const next = new Date(selectedDate)
    next.setDate(next.getDate() + 1)
    setSelectedDate(next)
  }, [selectedDate, setSelectedDate])

  // ── Event CRUD ──

  const handleCloseDispatchDetail = useCallback(() => {
    setDispatchDetail(null)
    setPanelView(v => (v === 'dispatch' ? 'calendar' : v))
  }, [])

  const handleSelectEvent = useCallback((id: string) => {
    // A derived dispatch-expiry entry has no store event to select — resolve it to
    // the dispatch.opened audit event it was synthesized from (its subject is the
    // vehicle carried on room_id) and open the dispatch detail instead.
    if (id.startsWith(DISPATCH_CAL_ID_PREFIX)) {
      const subjectId = dispatchCalEvents.find(e => e.id === id)?.room_id
      if (!subjectId) return
      setDispatchDetail({ dispatchId: id.slice(DISPATCH_CAL_ID_PREFIX.length), subjectId })
      if (!isMobile) setPanelView('dispatch')
      return
    }
    setDispatchDetail(null)
    if (isMobile) {
      setDayDrawerEventId(id)
      setDayDrawerView('detail')
      setShowDayDrawer(true)
    } else {
      selectEvent(id)
      setPanelView('detail')
    }
  }, [isMobile, selectEvent, dispatchCalEvents])

  const handleNewEvent = useCallback((forDateKey?: string, prefill?: CalendarPrefill | null) => {
    setDispatchDetail(null)
    setEditingEvent(null)
    setNewEventDateKey(forDateKey ?? selectedDateStr)
    setNewEventPrefill(prefill ?? null)
    // Mobile create reuses the edit PRIMITIVE — the day-drawer Sheet in 'create'
    // mode (save → loading morph → new event's detail view) — instead of the old
    // fullscreen BaseDrawer. Desktop keeps the right-panel form (its edit surface).
    if (isMobile) {
      setDayDrawerEventId(null)
      setDayDrawerView('create')
      setShowDayDrawer(true)
    } else {
      setPanelView('form')
    }
  }, [selectedDateStr, isMobile])

  useEffect(() => {
    if (!actionsRef) return
    actionsRef.current = {
      newEvent: () => handleNewEvent(),
      openImport: () => setPanelView('import'),
      exportIcs: () => { shareCalendar(events).catch(() => {}) },
      exportTroopsToTask: () => { shareTroopsToTaskCsv(events, { medics: ownClinicMedics }).catch(() => {}) },
    }
  })

  // Deep-link from external sources (Mission Board "+", a detected date in a
  // message, etc.) — open the new-event form on mount, applying any prefill.
  useEffect(() => {
    if (pendingCalendarAction !== 'new') return
    const prefill = useNavigationStore.getState().calendarPrefill
    const dateKey = prefill?.startISO ? prefill.startISO.slice(0, 10) : undefined
    handleNewEvent(dateKey, prefill)
    clearPendingCalendarAction()
    clearCalendarPrefill()
  }, [pendingCalendarAction, handleNewEvent, clearPendingCalendarAction, clearCalendarPrefill])

  /** Initial form data for a NEW event.
   *  clinic_id defaults to the active (operating-as) clinic so a supervisor or
   *  loaned medic creating an event lands it in the cluster they're currently
   *  viewing. EventForm picker may override per-event on dual-membership users. */
  const newEventInitialData = useMemo(() => {
    // Default the event's sub-cluster to the author's squad ONLY when the event
    // lands in the user's primary clinic (sub-clusters are primary-clinic-scoped).
    // A surrogate/loaned-clinic event starts HQ/common (null) — the picker is hidden there.
    const defaultSubCluster = (activeClinicId ?? clinicId) === clinicId ? (profile.subClusterId ?? null) : null
    let base = { ...createEmptyFormData(newEventDateKey), clinic_id: activeClinicId ?? null, room_id: null, sub_cluster_id: defaultSubCluster }
    // Prefill from a deep-link (e.g. a detected date in a message). Seeds the
    // title and pins start_time to the parsed datetime; end defaults to +1h.
    if (newEventPrefill) {
      if (newEventPrefill.title) base = { ...base, title: newEventPrefill.title }
      if (newEventPrefill.category) base = { ...base, category: newEventPrefill.category }
      if (newEventPrefill.notes) base = { ...base, description: newEventPrefill.notes }
      // Tag the scheduled event with its ADTMC algorithm so it rolls up as an
      // algorithm encounter (no STP cascade — completion logs the algorithm only).
      if (newEventPrefill.encounterAlgorithmId) {
        base = { ...base, encounter_algorithm_id: newEventPrefill.encounterAlgorithmId }
      }
      if (newEventPrefill.assignedTo && newEventPrefill.assignedTo.length > 0) {
        base = { ...base, assigned_to: newEventPrefill.assignedTo }
      }
      if (newEventPrefill.startISO) {
        const start = new Date(newEventPrefill.startISO)
        if (!Number.isNaN(start.getTime())) {
          const end = new Date(start)
          end.setHours(end.getHours() + 1)
          base = { ...base, start_time: toLocalISOString(start), end_time: toLocalISOString(end) }
        }
      }
      // A supervisor task-assignment is due-date shaped: pin it all-day so it
      // reads like homework, not a timed block (the save path derives the
      // assignment dueDate from start_time — the supervisor sets the real date
      // in the calendar). Defaults to the form's date; wins over startISO.
      if (newEventPrefill.trainingItemId) {
        const day = (newEventPrefill.startISO?.slice(0, 10)) ?? base.start_time.slice(0, 10)
        base = { ...base, all_day: true, start_time: `${day}T00:00`, end_time: `${day}T23:59` }
      }
    }
    return base
  }, [newEventDateKey, newEventPrefill, activeClinicId, clinicId, profile.subClusterId])

  // Sub-cluster (platoon/squad) picker applies only when the event lives in the
  // user's PRIMARY clinic (sub-clusters are primary-clinic-scoped). For a new
  // event that's the operating-as clinic; for an edit it's the event's clinic.
  const subClusterApplicable = (editingEvent ? editingEvent.clinic_id : (activeClinicId ?? clinicId)) === clinicId

  // Force EventForm to remount whenever the form session changes. EventForm
  // seeds its internal state from initialData ONCE (useState), so a prefill that
  // lands a tick after the form first mounts (e.g. the deep-link "new event"
  // effect setting newEventPrefill, or a message-detected date) would otherwise
  // never reach the inputs — the form would render blank. Keying by the data
  // identity guarantees a clean remount with the current initialData; it only
  // changes when a new session opens, so it never clobbers in-progress edits.
  const formKey = editingEvent
    ? `edit-${editingEvent.id}`
    : `new-${newEventDateKey ?? ''}-${newEventPrefill?.startISO ?? ''}-${newEventPrefill?.title ?? ''}-${newEventPrefill?.encounterAlgorithmId ?? ''}-${newEventPrefill?.trainingItemId ?? ''}`

  const handleEditEvent = useCallback((id: string) => {
    const event = events.find(e => e.id === id)
    if (event && isEventEditable(event, isSupervisor)) {
      setEditingEvent(event)
      // Mobile edits live in the day-drawer Sheet's 'edit' mode (the shared
      // edit PRIMITIVE) — the fullscreen mobile form was removed, so
      // panelView='form' renders nothing on mobile. Called from the lifted-row
      // peek the Sheet may be closed, so open it and pin it to this event
      // (handleDayDrawerEdit alone assumes the Sheet is already open in detail).
      if (isMobile) {
        setDayDrawerEventId(id)
        setDayDrawerView('edit')
        setShowDayDrawer(true)
      } else {
        setPanelView('form')
      }
    }
  }, [events, isSupervisor, isMobile])

  const handleSaveEvent = useCallback(async (data: EventFormData) => {
    if (savingRef.current) return
    savingRef.current = true
    const now = new Date().toISOString()
    let createdEventId: string | null = null
    setIsFormPending(true)
    try {
      if (editingEvent) {
        const updatedEvent: CalendarEvent = {
          ...editingEvent,
          title: data.title,
          description: data.description || null,
          category: data.category,
          color: data.color ?? null,
          status: data.status,
          start_time: data.start_time,
          end_time: data.end_time,
          all_day: data.all_day,
          location: data.location || null,
          uniform: data.uniform || null,
          report_time: data.report_time || null,
          assigned_to: data.assigned_to,
          property_item_ids: data.property_item_ids,
          structured_location: data.structured_location ?? null,
          linked_overlays: data.linked_overlays ?? null,
          linked_features: data.linked_features ?? null,
          room_id: data.room_id ?? null,
          sub_cluster_id: data.sub_cluster_id ?? null,
          updated_at: now,
        }
        await writeEvent(updatedEvent)
      } else {
        const newEvent: CalendarEvent = {
          id: generateId(),
          // Form supplies clinic_id when the user has a surrogate (picker shown);
          // otherwise falls back to the active operating-as clinic.
          clinic_id: data.clinic_id ?? activeClinicId ?? '',
          // Sub-cluster from the form (Sub-unit picker) — defaults to the author's
          // squad, author may retarget or set HQ/common (null). Render-only.
          sub_cluster_id: data.sub_cluster_id ?? null,
          title: data.title,
          description: data.description || null,
          category: data.category,
          color: data.color ?? null,
          status: 'pending',
          start_time: data.start_time,
          end_time: data.end_time,
          all_day: data.all_day,
          location: data.location || null,
          opord_notes: null,
          uniform: data.uniform || null,
          report_time: data.report_time || null,
          assigned_to: data.assigned_to,
          property_item_ids: data.property_item_ids,
          structured_location: data.structured_location ?? null,
          linked_overlays: data.linked_overlays ?? null,
          linked_features: data.linked_features ?? null,
          room_id: data.room_id ?? null,
          encounter_algorithm_id: data.encounter_algorithm_id ?? null,
          created_by: user?.id ?? '',
          created_at: now,
          updated_at: now,
        }
        await writeEvent(newEvent)
        createdEventId = newEvent.id

        // Supervisor task-assignment handoff (from the Supervisor drawer): the
        // prefill carries the STP task id, so the SAVE — not the drawer — mints
        // the training assignment row(s) and links each to this event's vault
        // origin. One assignment per assignee, dueDate derived from the event's
        // (possibly edited) start. Keeps desktop + mobile on one pathway.
        const trainingItemId = newEventPrefill?.trainingItemId
        if (trainingItemId && user && data.assigned_to.length > 0) {
          const stored = useCalendarStore.getState().events.find(e => e.id === newEvent.id)
          const dueDate = data.start_time.slice(0, 10)
          for (const medicId of data.assigned_to) {
            const saved = await createAssignment({
              medicUserId: medicId,
              trainingItemId,
              supervisorId: user.id,
              dueDate,
              supervisorNotes: data.description || undefined,
            }).catch(() => null)
            if (saved?.success && stored?.originId) {
              await updateAssignmentCalendarOriginId(saved.completion.id, user.id, stored.originId).catch(() => {})
            }
          }
        }
      }
    } finally {
      setIsFormPending(false)
      savingRef.current = false
    }
    setEditingEvent(null)
    if (createdEventId) {
      // Match the edit primitive: a fresh create lands on the new event's
      // detail view (the loading HUD above already covered the vault write),
      // rather than dumping back to the bare calendar. Mirrors the deep-link
      // select routing — mobile → day-drawer detail Sheet, desktop → right panel.
      selectEvent(createdEventId)
      if (isMobile) {
        setDayDrawerEventId(createdEventId)
        setDayDrawerView('detail')
        setShowDayDrawer(true)
        setPanelView('calendar') // close the fullscreen form drawer
      } else {
        setPanelView('detail')
      }
    } else {
      setPanelView('calendar')
    }
    // If this form was opened from a chat message (detected date), hop back to
    // that message; no-op otherwise (and it overrides the detail routing above).
    returnFromCalendar()
  }, [editingEvent, writeEvent, activeClinicId, user, profile.subClusterId, returnFromCalendar, newEventPrefill, isMobile, selectEvent])

  const handleMoveEvent = useCallback((eventId: string, newStartTime: string) => {
    const events = useCalendarStore.getState().events
    const event = events.find(e => e.id === eventId)
    if (!event) return
    if (!isEventEditable(event, isSupervisor)) return
    const originalStart = new Date(event.start_time)
    const originalEnd = new Date(event.end_time)
    const durationMs = originalEnd.getTime() - originalStart.getTime()
    const newStart = new Date(newStartTime)
    const newEnd = new Date(newStart.getTime() + durationMs)
    const movedEvent: CalendarEvent = {
      ...event,
      start_time: newStartTime,
      end_time: newEnd.toISOString().slice(0, 16),
      updated_at: new Date().toISOString(),
    }
    useCalendarStore.getState().updateEvent(eventId, movedEvent)
    vaultUpdate(movedEvent)
  }, [vaultUpdate, isSupervisor])

  const handleMoveEventToDate = useCallback((eventId: string, targetDateKey: string) => {
    const events = useCalendarStore.getState().events
    const event = events.find(e => e.id === eventId)
    if (!event) return
    if (!isEventEditable(event, isSupervisor)) return
    const originalStart = new Date(event.start_time)
    const originalEnd = new Date(event.end_time)
    const durationMs = originalEnd.getTime() - originalStart.getTime()
    const [y, m, d] = targetDateKey.split('-').map(Number)
    const newStart = new Date(originalStart)
    newStart.setFullYear(y, m - 1, d)
    const newEnd = new Date(newStart.getTime() + durationMs)
    const movedEvent: CalendarEvent = {
      ...event,
      start_time: toLocalISOString(newStart),
      end_time: toLocalISOString(newEnd),
      updated_at: new Date().toISOString(),
    }
    useCalendarStore.getState().updateEvent(eventId, movedEvent)
    vaultUpdate(movedEvent)
  }, [vaultUpdate, isSupervisor])

  // handleSelectDate (declared earlier) reaches move-to-date through this ref to
  // avoid a temporal-dead-zone reference to the later-defined callback.
  moveToDateRef.current = handleMoveEventToDate

  const handleDeleteEvent = useCallback(async (id: string) => {
    await calendarDeleteEvent(id)
    setPanelView('calendar')
    setShowDayDrawer(false)
    setDayDrawerEventId(null)
    setDayDrawerView('detail')
  }, [calendarDeleteEvent])

  const handleFormCancel = useCallback(() => {
    setEditingEvent(null)
    setPanelView(selectedEventId ? 'detail' : 'calendar')
    // Cancelling a message-originated event still returns to that message.
    returnFromCalendar()
  }, [selectedEventId, returnFromCalendar])

  const handleDetailBack = useCallback(() => {
    selectEvent(null)
    setPanelView('calendar')
  }, [selectEvent])

  const handleStatusChange = useCallback((eventId: string, status: EventStatus) => {
    const event = useCalendarStore.getState().events.find(e => e.id === eventId)
    if (!event) return
    if (!isEventEditable(event, isSupervisor)) return
    const updatedEvent: CalendarEvent = { ...event, status, updated_at: new Date().toISOString() }
    useCalendarStore.getState().updateEvent(eventId, updatedEvent)
    vaultUpdate(updatedEvent)
    setContextMenu(null)
  }, [vaultUpdate, isSupervisor])

  const handleEventContextMenu = useCallback((eventId: string, rect: DOMRect, html: string) => {
    setContextMenu({ eventId, rect: eventLiftAnchor(rect), html })
  }, [])

  const handleDayContextMenu = useCallback((dateKey: string, rect: DOMRect) => {
    setDayContextMenu({ dateKey, rect: compactAnchorRect(rect, 200, 44) })
  }, [])

  // "Move" from the event menu: enter move mode and drop to the month grid so the
  // next day tap relocates the event (replaces touch drag-to-reschedule).
  const enterMoveMode = useCallback((eventId: string) => {
    setContextMenu(null)
    setMoveModeEventId(eventId)
    setViewMode('month')
  }, [setViewMode])

  // ── Day drawer handlers (mobile) ──

  const handleDayDrawerClose = useCallback(() => {
    setShowDayDrawer(false)
    setDayDrawerEventId(null)
    setDayDrawerView('detail')
  }, [])

  const handleDayDrawerEdit = useCallback((id: string) => {
    const event = events.find(e => e.id === id)
    if (event) {
      setEditingEvent(event)
      setDayDrawerView('edit')
    }
  }, [events])

  const handleDayDrawerSave = useCallback(async (data: EventFormData) => {
    if (!editingEvent) return
    if (savingRef.current) return
    savingRef.current = true
    const now = new Date().toISOString()
    const updatedEvent: CalendarEvent = {
      ...editingEvent,
      title: data.title,
      description: data.description || null,
      category: data.category,
      color: data.color ?? null,
      status: data.status,
      start_time: data.start_time,
      end_time: data.end_time,
      all_day: data.all_day,
      location: data.location || null,
      uniform: data.uniform || null,
      report_time: data.report_time || null,
      assigned_to: data.assigned_to,
      property_item_ids: data.property_item_ids,
      structured_location: data.structured_location ?? null,
      linked_overlays: data.linked_overlays ?? null,
      linked_features: data.linked_features ?? null,
      updated_at: now,
    }
    setIsFormPending(true)
    try {
      await writeEvent(updatedEvent)
    } finally {
      setIsFormPending(false)
      savingRef.current = false
    }
    setEditingEvent(null)
    setDayDrawerView('detail')
  }, [editingEvent, writeEvent])

  const handleDayDrawerEditCancel = useCallback(() => {
    setEditingEvent(null)
    setDayDrawerView('detail')
  }, [])

  // Cancel a mobile create-in-Sheet: there is no prior detail to fall back to,
  // so close the Sheet entirely (mirrors handleFormCancel for the old drawer).
  const handleDayDrawerCreateCancel = useCallback(() => {
    setEditingEvent(null)
    setShowDayDrawer(false)
    setDayDrawerEventId(null)
    setDayDrawerView('detail')
    // A create opened from a chat message still returns to that message.
    returnFromCalendar()
  }, [returnFromCalendar])

  const handleDayDrawerDetailBack = useCallback(() => {
    setShowDayDrawer(false)
    setDayDrawerEventId(null)
    setDayDrawerView('detail')
  }, [])

  const dayDrawerEvent = useMemo(() =>
    dayDrawerEventId ? events.find(e => e.id === dayDrawerEventId) ?? null : null,
    [events, dayDrawerEventId]
  )

  // ── Mobile event Sheet: read-mode header menu ──
  // The Sheet primitive owns the header in EVERY mode (detail / edit / create) so
  // the row's geometry can't change on the swap — the read view used to render its
  // own header inside the body, which made the chrome jump on entering edit. That
  // moves the read-mode ellipsis here; same shared builders as the lifted-row peek.
  const [detailMoreMenu, setDetailMoreMenu] = useState<DOMRect | null>(null)
  const detailMoreBtnRef = useRef<HTMLDivElement>(null)
  // Desktop's floating detail card uses the same header-owned menu.
  const detailMenu = (() => {
    const ev = isMobile ? dayDrawerEvent : (panelView === 'detail' ? selectedEvent : null)
    if (!ev) return null
    const editable = isEventEditable(ev, isSupervisor)
    const canConop = gatherLinkedGeometry(ev, overlaysCache).features.length > 0
    const reactions = buildEventStatusReactions(
      ev,
      editable ? (status: EventStatus) => handleEventStatusChange(ev.id, status) : undefined,
    )
    const items = buildEventMenuItems({
      onEdit: editable ? () => (isMobile ? handleDayDrawerEdit(ev.id) : handleEditEvent(ev.id)) : undefined,
      onMove: editable ? () => { if (isMobile) handleDayDrawerClose(); enterMoveMode(ev.id) } : undefined,
      onShareToChat: () => shareToChat(
        { type: 'shared_ref', refKind: 'calendar-event', refId: ev.id, label: ev.title || 'Event', subLabel: cloneTime(ev) },
        { kind: 'calendar-event', event: ev },
      ),
      onAddToPhoneCalendar: () => { shareSingleEvent(ev).catch(() => {}) },
      onExportConop: canConop ? () => {
        exportEventConop({
          event: ev,
          assignedNames: resolveAssigned(ev.assigned_to).map(a => a.name),
          overlays: overlaysCache,
          tileTheme: getTileTheme(themeName, theme),
        }).catch(() => {})
      } : undefined,
      onDelete: () => setConfirmDeleteEvent(ev.id),
    })
    return { reactions, items, hasMenu: items.length > 0 || reactions.length > 0 }
  })()

  // ── Sub-views (form / detail) — desktop: full panel replacement ──

  // ConfirmDialog must render in every branch — extract as a shared element.
  // Delete is triggered from inside the mobile event Sheet (zIndex 1200), but
  // this dialog is a JSX sibling of that Sheet, so OverlayStackContext gives it
  // ceiling=0 and it would default to Z.MODAL (70) — buried under the Sheet.
  // Explicit z-floor 1300 clears the Sheet (same fix as MapOverlayPanel's
  // SubDrawer confirms). Harmless on desktop, where nothing competes at 1200.
  const deleteConfirmDialog = (
    <ConfirmDialog
      visible={!!confirmDeleteEvent}
      title="Delete event?"
      subtitle="Permanent. Removed for all cluster members."
      confirmLabel="Delete"
      variant="danger"
      zIndex={1300}
      onConfirm={() => {
        if (confirmDeleteEvent) {
          const id = confirmDeleteEvent
          setConfirmDeleteEvent(null)
          setEditingEvent(null)
          handleDeleteEvent(id)
        }
      }}
      onCancel={() => setConfirmDeleteEvent(null)}
    />
  )

  // ── Calendar views ──

  const showImportDrawer = isMobile && panelView === 'import'
  const showDesktopPanel = !isMobile && (panelView === 'detail' || panelView === 'form' || panelView === 'import' || (panelView === 'dispatch' && !!dispatchDetail))

  // ── Edit/create surface = a MOUNT-PRESERVING drill stack (mobile Sheet + desktop card) ──
  // The host surface holds EventForm as the stack's ROOT frame; its selectors
  // (category, cluster, sub-unit, times, room) drill IN-PLACE via the
  // shared morph engine instead of stacking their own nested overlays. The form
  // frame stays MOUNTED under a drilled selector (LayeredStackBody), so in-progress
  // edits survive the drill — the reason this uses the layered body, not StackBody.
  const isMobileFormView = showDayDrawer && (dayDrawerView === 'edit' || dayDrawerView === 'create')
  const isDesktopFormView = !isMobile && panelView === 'form'
  const formStack = useStack({
    isOpen: isMobileFormView || isDesktopFormView,
    initial: { key: 'form' },
    screens: {
      form: {
        render: () =>
          isDesktopFormView ? (
            <EventForm
              key={formKey}
              ref={eventFormRef}
              initialData={editingEvent ? eventToFormData(editingEvent) : newEventInitialData}
              onSave={handleSaveEvent}
              isEditing={!!editingEvent}
              subClusterApplicable={subClusterApplicable}
              medics={medicList}
              propertyItems={propertyItems}
              overlayOptions={overlayOptions}
              clinicOptions={clinicFormOptions}
              onCreateOverlay={handleCreateOverlayForEvent}
              onTitleChange={setFormTitle}
            />
          ) : dayDrawerView === 'edit' && editingEvent ? (
            <EventForm
              ref={eventFormRef}
              initialData={eventToFormData(editingEvent)}
              onSave={handleDayDrawerSave}
              isEditing
              subClusterApplicable={subClusterApplicable}
              medics={medicList}
              propertyItems={propertyItems}
              overlayOptions={overlayOptions}
              clinicOptions={clinicFormOptions}
              onCreateOverlay={handleCreateOverlayForEvent}
              onTitleChange={setFormTitle}
            />
          ) : dayDrawerView === 'create' ? (
            // Keyed by formKey so a late-landing prefill (deep-link "new",
            // detected date) remounts the form with the current initialData.
            <EventForm
              key={formKey}
              ref={eventFormRef}
              initialData={newEventInitialData}
              onSave={handleSaveEvent}
              isEditing={false}
              subClusterApplicable={subClusterApplicable}
              medics={medicList}
              propertyItems={propertyItems}
              overlayOptions={overlayOptions}
              clinicOptions={clinicFormOptions}
              onCreateOverlay={handleCreateOverlayForEvent}
              onTitleChange={setFormTitle}
            />
          ) : null,
      },
    },
  })
  // Desktop Esc: pop a drilled form selector first, then close the card before the drawer.
  useEscBackout(showDesktopPanel, () => {
    if (isDesktopFormView && formStack.canBack) formStack.nav.pop()
    else handleDetailBack()
  })

  // Desktop card chrome per mode — formStack drill > form root > detail > tools.
  const closeToCalendar = () => setPanelView('calendar')
  const desktopCardChrome: Pick<PaneCardProps, 'title' | 'onClose' | 'onBack' | 'leading' | 'actions' | 'rightContent' | 'hideClose' | 'header' | 'selfScroll'> =
    panelView === 'form' ? (
      formStack.canBack
        ? { title: formStack.title ?? '', onClose: handleDetailBack, onBack: formStack.onBack, rightContent: formStack.rightFooter, hideClose: true }
        : {
            // Edit header mirrors the map FeatureEditor pattern: LEFT = Back
            // (→ read detail, or close on create); RIGHT = Save + Close. Delete
            // lives in the read-mode ellipsis, not here.
            title: formTitle.trim() || (editingEvent ? 'Edit Event' : 'New Event'),
            onClose: handleDetailBack,
            onBack: handleFormCancel,
            actions: (
              <PillButton
                icon={Check}
                iconSize={18}
                accent="success"
                onClick={() => eventFormRef.current?.submit()}
                label="Save"
              />
            ),
          }
    ) : panelView === 'detail' ? {
      title: selectedEvent?.title || 'Event',
      onClose: handleDetailBack,
      leading: detailMenu?.hasMenu ? (
        <HeaderPill>
          <div ref={detailMoreBtnRef}>
            <PillButton
              icon={MoreHorizontal}
              iconSize={18}
              onClick={() => {
                const rect = detailMoreBtnRef.current?.getBoundingClientRect()
                if (rect) setDetailMoreMenu(rect)
              }}
              label="More actions"
            />
          </div>
        </HeaderPill>
      ) : undefined,
    } : panelView === 'import' ? {
      title: 'Import Calendar CSV',
      onClose: closeToCalendar,
    } : panelView === 'dispatch' ? {
      title: 'Dispatch',
      onClose: handleCloseDispatchDetail,
      header: false,
      selfScroll: true,
    } : { title: 'Calendar', onClose: closeToCalendar }

  return (
    <>
      <div className="relative h-full flex">
        {!vaultReplayDone && (
          <ErrorDisplay type="sync" strip message="Syncing calendar…" className="absolute top-0 inset-x-0 z-30" />
        )}
        {hydrationError && (
          <ErrorDisplay
            type="warning"
            strip
            message="Some calendar events could not be decrypted. They may appear after the next sync."
            onDismiss={clearHydrationError}
            className="absolute top-0 inset-x-0 z-30"
          />
        )}
        {/* Move-mode banner — tap a day to relocate the chosen event */}
        {moveModeEventId && (() => {
          const mv = events.find(e => e.id === moveModeEventId)
          return (
            <ErrorDisplay
              type="info"
              strip
              icon={null}
              message={<span className="block truncate">Tap a day to move{mv ? ` “${mv.title}”` : ' the event'}</span>}
              action={
                <button onClick={() => setMoveModeEventId(null)} className="text-themeblue2 hover:text-themeblue1 font-semibold">
                  Cancel
                </button>
              }
              className="absolute top-0 inset-x-0 z-30"
            />
          )
        })()}
        {/* Calendar — always visible */}
        <div className="flex-1 min-w-0 relative">
          <div className="absolute inset-0 flex flex-col">
            {viewMode === 'month' && (
              <InfiniteScrollCalendar
                events={filteredEvents}
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                onMonthChange={setMonthLabel}
                onMoveEvent={handleMoveEventToDate}
                onSelectEvent={handleSelectEvent}
                onEventContextMenu={handleEventContextMenu}
                onDayContextMenu={handleDayContextMenu}
                scrollTargetDate={selectedDateStr}
                scrollNonce={scrollNonce}
              />
            )}

            {viewMode === 'day' && daySpan === 1 && (
              <DayView
                date={selectedDate}
                events={dayEvents}
                onSelectEvent={handleSelectEvent}
                onMoveEvent={handleMoveEvent}
                onEventContextMenu={handleEventContextMenu}
                onDayContextMenu={handleDayContextMenu}
                {...(isMobile ? {
                  onPrevDay: handlePrevDay,
                  onNextDay: handleNextDay,
                  onDateTap: onOpenControls,
                } : {})}
              />
            )}

            {viewMode === 'day' && daySpan === 3 && (
              <TripleDayView
                date={selectedDate}
                events={filteredEvents}
                onSelectEvent={handleSelectEvent}
                onEventContextMenu={handleEventContextMenu}
                onDayContextMenu={handleDayContextMenu}
                {...(isMobile ? {
                  onPrevDay: handlePrevDay,
                  onNextDay: handleNextDay,
                  onDateTap: onOpenControls,
                } : {})}
              />
            )}

            {viewMode === 'day' && daySpan === 'summary' && (
              <DaySummaryView
                date={selectedDate}
                events={dayEvents}
                resolveAssigned={resolveAssigned}
                onSelectEvent={handleSelectEvent}
                onEventContextMenu={handleEventContextMenu}
                onDayContextMenu={handleDayContextMenu}
                {...(isMobile ? {
                  onPrevDay: handlePrevDay,
                  onNextDay: handleNextDay,
                  onDateTap: onOpenControls,
                } : {})}
              />
            )}

            {viewMode === 'troops' && (
              <TroopsToTaskView
                key={`t2t-${t2tZoom}`}
                date={selectedDate}
                events={filteredEvents}
                medics={scopedMedics}
                zoom={t2tZoom}
                onSelectEvent={handleSelectEvent}
                onEventContextMenu={handleEventContextMenu}
                onAssign={assignPersonnel}
                onUnassign={unassignPersonnel}
                onDateChange={setSelectedDate}
              />
            )}
          </div>

          {/* View-config popover — floats above the island, centered. Holds the
              active view's sub-scope options; opened by the island "View options"
              icon (the rail's last stop). Offset tracks the rail height (40px)
              plus the island's bottom inset. */}
          {/* No backdrop — the popover is non-blocking: the calendar stays live and
              scrollable underneath. Dismiss by re-tapping the options button. */}
          {showViewConfig && (
              <div className="absolute bottom-[4rem] inset-x-0 z-50 flex items-end justify-center px-4 pb-[max(0rem,var(--sab,0px))] pointer-events-none">
                <div className="pointer-events-auto w-full max-w-xs rounded-2xl bg-themewhite shadow-lg border border-tertiary/15 p-3 space-y-2.5 animate-fadeIn">
                  {viewMode === 'month' && (
                    <ConfigRow<boolean>
                      label="Weekends"
                      options={[
                        { value: false, icon: CalendarDays, ariaLabel: 'Show weekends', text: 'Shown' },
                        { value: true, icon: CalendarOff, ariaLabel: 'Hide weekends', text: 'Hidden' },
                      ]}
                      current={hideWeekends}
                      onPick={setHideWeekends}
                    />
                  )}
                  {viewMode === 'day' && (
                    <ConfigRow<typeof daySpan>
                      label="Layout"
                      options={[
                        { value: 1, icon: Square, ariaLabel: 'Single day', text: 'Single day' },
                        { value: 3, icon: Columns3, ariaLabel: 'Triple day', text: 'Triple day' },
                        { value: 'summary', icon: ListChecks, ariaLabel: 'Summary', text: 'Summary' },
                      ]}
                      current={daySpan}
                      onPick={setDaySpan}
                    />
                  )}
                  {viewMode === 'troops' && (
                    <ConfigRow<typeof t2tZoom>
                      label="Cells"
                      options={[
                        { value: 'hour', icon: Clock, ariaLabel: 'Hourly cells', text: 'Hourly' },
                        { value: 'expanded', icon: Grid2x2, ariaLabel: '20-minute cells', text: '20-minute' },
                        { value: 'day', icon: CalendarRange, ariaLabel: 'Daily cells', text: 'Daily' },
                      ]}
                      current={t2tZoom}
                      onPick={setT2TZoom}
                    />
                  )}
                </div>
              </div>
          )}

          {/* View switcher rail. The options toggle rides the same rail as a
              momentary stop past a hairline, so a drag sweeping across it cannot
              pop the panel open — only a tap or a release on it can. While the
              panel is open the thumb parks there; picking a view closes it so the
              thumb always sits on what is actually showing. */}
          <BottomIsland
            glass
            z="z-20"
            ariaLabel="Calendar view"
            activeId={showViewConfig ? 'options' : viewMode}
            onSelect={(id) => {
              if (id === 'options') { setShowViewConfig(o => !o); return }
              setShowViewConfig(false)
              selectView(id as 'month' | 'day' | 'troops')
            }}
            stops={[
              { id: 'month', title: 'Month', icon: <CalendarDays className="w-5 h-5" /> },
              { id: 'day', title: 'Day', icon: <Clock className="w-5 h-5" /> },
              { id: 'troops', title: 'Troops to Task', icon: <Users2 className="w-5 h-5" /> },
              { id: 'options', title: 'View options', icon: <SlidersHorizontal className="w-5 h-5" />, momentary: true, dividerBefore: true },
            ]}
            fab={isMobile ? (
              <AddFab
                label="Add event"
                onClick={() => handleNewEvent()}
                className="absolute right-4"
              />
            ) : undefined}
          />

          {/* Mobile create/edit now live in the day-drawer Sheet below (the edit
              PRIMITIVE) — the old fullscreen create BaseDrawer was removed. */}

          {/* Mobile CSV import drawer */}
          {activeClinicId && user && (
            <Sheet
              isOpen={showImportDrawer}
              onClose={() => setPanelView('calendar')}
              title="Import Calendar CSV"
              maxHeight={85}
            >
              <div className="px-4 pt-1 pb-6">
                <CalendarCSVImport
                  clinicId={activeClinicId}
                  userId={user.id}
                  onClose={() => setPanelView('calendar')}
                />
              </div>
            </Sheet>
          )}

          {/* Mobile event detail + edit — ONE Sheet, mirroring the map feature
              editor (FeatureEditor): read and edit share a single surface and
              the header pills swap by mode, rather than the edit being a separate
              drawer. The Sheet's own header serves all three modes — only the
              slots change (detail: ellipsis-left / close-right; edit+create: back
              or cancel plus Save) — so the row never changes shape on a swap.
              Edit/create disable drag-dismiss so a stray drag can't discard form
              input; the grab strip still occupies its space (see Sheet.tsx).
              backdrop="block" dims the day drawer underneath so the sheet reads as
              distinct from it (their themewhite backgrounds are identical).
              Cancel is an EXPLICIT header pill (not the Sheet's built-in Close):
              it flips dayDrawerView back to 'detail' while showDayDrawer stays
              true, so the Sheet must NOT run its slide-down/unmount close path —
              that would set isMounted=false while isOpen stays true, desyncing the
              [isOpen]-keyed mount effect and stranding the sheet off-screen (which
              also froze further event selection). hideClose stays on in both modes. */}
          <Sheet
            isOpen={showDayDrawer && (dayDrawerView === 'detail' || dayDrawerView === 'edit' || dayDrawerView === 'create')}
            onClose={dayDrawerView === 'edit' ? handleDayDrawerEditCancel : dayDrawerView === 'create' ? handleDayDrawerCreateCancel : handleDayDrawerDetailBack}
            height="fit"
            maxHeight={60}
            backdrop="block"
            zIndex={1200}
            hideClose
            draggable={dayDrawerView === 'detail'}
            // Save-in-flight uses the Sheet's native loading morph (collapse to a
            // HUD puck, hold through the vault write, expand into the updated
            // detail view) — the sheet counterpart to the drawer/panel
            // LoadingOverlay. Gated to the form modes so a detail-mode status
            // write (which also flips isWriting) can't collapse the read view.
            // On create, handleSaveEvent then flips this Sheet to 'detail' on the
            // new event → the morph expands straight into its detail view.
            loading={(dayDrawerView === 'edit' || dayDrawerView === 'create') && (isFormPending || isWriting)}
            // Drilled into a form selector → the Sheet header borrows the stack's
            // screen title (e.g. "Category"); at the form root it shows the event
            // title. Detail mode titles with the event itself — the Sheet's header
            // is the ONE header across detail / edit / create so the row keeps its
            // padding, type scale and pill treatment through every swap.
            title={
              isMobileFormView && formStack.canBack
                ? formStack.title
                : dayDrawerView === 'detail'
                  ? (dayDrawerEvent?.title || 'Event')
                  : (formTitle.trim() || (editingEvent ? 'Edit Event' : 'New Event'))
            }
            // Edit-mode header mirrors the map FeatureEditor pattern (2026-07-02):
            // LEFT = bare ChevronLeft Back (exit edit → read detail, pure content
            // swap, hideClose stays on so no Sheet desync); RIGHT = Save + Close.
            // Delete is NOT in the edit header — it's an independent action already
            // in the read-mode ellipsis menu (EventDetailPanel onDelete).
            // Drilled → the header LEFT becomes a Back that POPS the selector (not
            // an exit-edit), and the Save/Cancel pills give way to the selector's
            // own footer (usually none — single-select pops on tap).
            leftContent={
              isMobileFormView && formStack.canBack ? (
                <button
                  type="button"
                  onClick={() => formStack.nav.pop()}
                  aria-label="Back"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <ChevronLeft size={20} />
                </button>
              ) : dayDrawerView === 'edit' && editingEvent ? (
                <button
                  type="button"
                  onClick={handleDayDrawerEditCancel}
                  aria-label="Back"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <ChevronLeft size={20} />
                </button>
              ) : dayDrawerView === 'detail' && detailMenu?.hasMenu ? (
                <HeaderPill>
                  <div ref={detailMoreBtnRef}>
                    <PillButton
                      icon={MoreHorizontal}
                      iconSize={18}
                      onClick={() => {
                        const rect = detailMoreBtnRef.current?.getBoundingClientRect()
                        if (rect) setDetailMoreMenu(rect)
                      }}
                      label="More actions"
                    />
                  </div>
                </HeaderPill>
              ) : undefined
            }
            rightContent={
              isMobileFormView && formStack.canBack ? (
                formStack.rightFooter
              ) : dayDrawerView === 'detail' ? (
                <HeaderPill>
                  <PillButton icon={X} iconSize={18} onClick={handleDayDrawerDetailBack} label="Close" />
                </HeaderPill>
              ) : dayDrawerView === 'edit' && editingEvent ? (
              <HeaderPill>
                <PillButton
                  icon={Check}
                  iconSize={18}
                  accent="success"
                  onClick={() => eventFormRef.current?.submit()}
                  label="Save"
                />
                <PillButton icon={X} iconSize={18} onClick={handleDayDrawerDetailBack} label="Close" />
              </HeaderPill>
            ) : dayDrawerView === 'create' ? (
              <HeaderPill>
                <PillButton icon={X} iconSize={18} onClick={handleDayDrawerCreateCancel} label="Cancel" />
                <PillButton
                  icon={Check}
                  iconSize={18}
                  accent="success"
                  onClick={() => eventFormRef.current?.submit()}
                  label="Save"
                />
              </HeaderPill>
            ) : undefined}
          >
            {dayDrawerView === 'detail' && dayDrawerEvent && (
              <EventDetailPanel
                event={dayDrawerEvent}
                onClose={handleDayDrawerDetailBack}
                onEdit={handleDayDrawerEdit}
                onMove={(id) => { handleDayDrawerClose(); enterMoveMode(id) }}
                onDelete={(id) => setConfirmDeleteEvent(id)}
                onStatusChange={handleEventStatusChange}
                assignedNames={resolveAssigned(dayDrawerEvent.assigned_to)}
                linkedPropertyItems={resolvePropertyItems(dayDrawerEvent.property_item_ids ?? [])}
                overlayOptions={overlayOptions}
                inSheet
              />
            )}
            {/* Edit + create render through the mount-preserving drill stack: the
                EventForm root frame stays mounted (state intact) while a selector
                morphs the Sheet body on top. StackNavContext lets EventForm's
                PickerInputs drill here instead of opening nested overlays. */}
            {isMobileFormView && (
              <StackNavContext.Provider value={formStack.nav}>
                <LayeredStackBody frames={formStack.frames} searchPlaceholder={formStack.searchPlaceholder} />
              </StackNavContext.Provider>
            )}
          </Sheet>

          {/* Read-mode ellipsis menu for the Sheet header. A JSX sibling of the
              Sheet is fine here (unlike the delete confirm): AnchoredMenu portals
              at a fixed z far above the sheet's 1200. */}
          {detailMoreMenu && detailMenu && (
            <AnchoredMenu
              isOpen
              anchorRect={detailMoreMenu}
              onClose={() => setDetailMoreMenu(null)}
              layout="list"
              align="left"
              reactions={detailMenu.reactions}
              items={detailMenu.items}
            />
          )}

          {/* Mobile dispatch-expiry detail — its own Sheet rather than a day-drawer
              view: the detail's read/edit swap is internal to the pane component, so
              it carries its own header row here (hideClose, no Sheet title) instead
              of driving the shared detail/edit/create header above. Same z as that
              sheet; selecting a real event clears this one, so only ever one is up. */}
          {isMobile && dispatchDetail && clinicId && (
            <Sheet
              isOpen
              onClose={handleCloseDispatchDetail}
              height="fit"
              maxHeight={70}
              backdrop="block"
              zIndex={1200}
              hideClose
            >
              <DispatchExpiryDetail
                dispatchId={dispatchDetail.dispatchId}
                subjectId={dispatchDetail.subjectId}
                clinicId={clinicId}
                onClose={handleCloseDispatchDetail}
              />
            </Sheet>
          )}

        </div>

        {/* Desktop details float in a PaneCard over the schedule (map/property
            detail-card idiom) — no right pane, so the rail and grid keep their width.
            ONE card instance across detail ↔ edit: the header slots swap and the body
            swaps, so the surface never remounts or re-animates on the mode change.
            EventForm's selectors drill INSIDE the card via formStack (same mount-
            preserving morph as the mobile Sheet). Dispatch owns its header + scroller.
            z-40: above the banners (z-30) and island (z-20), below the view-options
            popover (z-50); menus, confirms and share pickers portal far above it.
            Esc is the host's (drill-back first), so the card's own is off. */}
        <PaneCard
          isOpen={showDesktopPanel}
          zIndex={40}
          closeOnEsc={false}
          {...desktopCardChrome}
        >
            {panelView === 'form' ? (
              <>
                <LoadingOverlay visible={isFormPending || isWriting} />
                <StackNavContext.Provider value={formStack.nav}>
                  <LayeredStackBody frames={formStack.frames} searchPlaceholder={formStack.searchPlaceholder} />
                </StackNavContext.Provider>
              </>
            ) : panelView === 'detail' && selectedEvent ? (
              <EventDetailPanel
                event={selectedEvent}
                onClose={handleDetailBack}
                onEdit={handleEditEvent}
                onMove={enterMoveMode}
                onDelete={(id) => setConfirmDeleteEvent(id)}
                onStatusChange={handleEventStatusChange}
                assignedNames={resolveAssigned(selectedEvent.assigned_to)}
                linkedPropertyItems={resolvePropertyItems(selectedEvent.property_item_ids ?? [])}
                overlayOptions={overlayOptions}
                inSheet
              />
            ) : panelView === 'dispatch' && dispatchDetail && clinicId ? (
              /* Derived dispatch-expiry entry — owns its header + scroller (selfScroll). */
              <DispatchExpiryDetail
                dispatchId={dispatchDetail.dispatchId}
                subjectId={dispatchDetail.subjectId}
                clinicId={clinicId}
                onClose={handleCloseDispatchDetail}
              />
            ) : panelView === 'import' && activeClinicId && user ? (
              <div className="px-4 py-4 pb-8">
                <CalendarCSVImport
                  clinicId={activeClinicId}
                  userId={user.id}
                  onClose={() => setPanelView('calendar')}
                />
              </div>
            ) : null}
        </PaneCard>
      </div>

      {deleteConfirmDialog}
      {contextMenu && (() => {
        const ctxEvent = events.find(e => e.id === contextMenu.eventId)
        if (!ctxEvent) return null
        const ctxEditable = isEventEditable(ctxEvent, isSupervisor)
        const applyCloneStatus = (status: EventStatus) => handleStatusChange(contextMenu.eventId, status)
        // SHARED event-menu builder — same source of truth as EventDetailPanel's
        // ellipsis (eventMenu.tsx) so the lifted-row peek offers the SAME actions:
        // status strip · Edit · Move · Share to chat · Add to phone calendar ·
        // CONOP PDF · Delete, gated by this event's caps.
        const ctxCanExportConop = gatherLinkedGeometry(ctxEvent, overlaysCache).features.length > 0
        const statusReactions = buildEventStatusReactions(
          ctxEvent,
          ctxEditable ? applyCloneStatus : undefined,
        )
        const editItems = buildEventMenuItems({
          onEdit: ctxEditable ? () => handleEditEvent(contextMenu.eventId) : undefined,
          onMove: ctxEditable ? () => enterMoveMode(contextMenu.eventId) : undefined,
          // Share is read-only — available on any event. Reuses the same live-ref
          // share as the EventDetailPanel "Share to chat".
          onShareToChat: () => shareToChat(
            { type: 'shared_ref', refKind: 'calendar-event', refId: ctxEvent.id, label: ctxEvent.title || 'Event', subLabel: cloneTime(ctxEvent) },
            { kind: 'calendar-event', event: ctxEvent },
          ),
          onAddToPhoneCalendar: () => { shareSingleEvent(ctxEvent).catch(() => {}) },
          onExportConop: ctxCanExportConop ? () => {
            exportEventConop({
              event: ctxEvent,
              assignedNames: resolveAssigned(ctxEvent.assigned_to).map(a => a.name),
              overlays: overlaysCache,
              tileTheme: getTileTheme(themeName, theme),
            }).catch(() => {})
          } : undefined,
          onDelete: () => setConfirmDeleteEvent(contextMenu.eventId),
        })
        return (
          <AnchoredMenu
            isOpen
            anchorRect={contextMenu.rect}
            // Faithful clone of the tapped row (its own markup).
            row={<div dangerouslySetInnerHTML={{ __html: contextMenu.html }} />}
            layout="list"
            reactions={statusReactions}
            items={editItems}
            onClose={() => setContextMenu(null)}
          />
        )
      })()}

      {dayContextMenu && (
        <AnchoredMenu
          isOpen
          anchorRect={dayContextMenu.rect}
          row={<DayClone dateKey={dayContextMenu.dateKey} />}
          layout="list"
          items={[
            { key: 'add', label: 'Add Event', icon: CalendarPlus, onAction: () => handleNewEvent(dayContextMenu.dateKey) },
          ]}
          onClose={() => setDayContextMenu(null)}
        />
      )}

      {/* Share to chat: live deep-link ref (same flow as EventDetailPanel) */}
      {shareToChatPicker}
    </>
  )
}
