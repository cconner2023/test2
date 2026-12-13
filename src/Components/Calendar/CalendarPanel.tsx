import { useState, useCallback, useMemo, useRef, useEffect, type MutableRefObject } from 'react'
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import { Clock, Users2, CalendarDays, X, Check, CalendarPlus, ChevronLeft, MoreHorizontal } from 'lucide-react'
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
import { DaySummaryView } from './DaySummaryView'
import { TroopsToTaskView } from './TroopsToTaskView'
import { InfiniteScrollCalendar } from './InfiniteScrollCalendar'
import { useShareToChat } from '../Messages/ChatSendPicker'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { PaneCard, type PaneCardProps } from '@/Components/primitives/PaneCard'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { Sheet } from '@/Components/primitives/Sheet'
import { useStack } from '@/Components/primitives/useStack'
import { StackNavContext } from '../stackNav'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { StackBodyPad } from '@/Components/primitives/PaneStack'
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

function DayClone({ dateKey }: { dateKey: string }) {
  const label = new Date(dateKey + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return (
    <div className="w-full rounded-xl border border-primary/10 bg-themewhite px-3 py-2.5 flex items-center gap-2">
      <CalendarDays size={14} className="text-tertiary shrink-0" />
      <span className="text-sm font-semibold text-primary truncate">{label}</span>
    </div>
  )
}

interface CalendarPanelProps {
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

export function CalendarPanel({ scrollNonce, onOpenControls, actionsRef }: CalendarPanelProps) {
  const isMobile = useIsMobile()
  const [panelView, setPanelView] = useState<PanelView>('calendar')
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)

  const calendarDrawerEventId = useNavigationStore(s => s.calendarDrawerEventId)
  const calendarDrawerEventEditMode = useNavigationStore(s => s.calendarDrawerEventEditMode)
  const clearCalendarDrawerEventId = useNavigationStore(s => s.clearCalendarDrawerEventId)
  const pendingCalendarAction = useNavigationStore(s => s.pendingCalendarAction)
  const clearPendingCalendarAction = useNavigationStore(s => s.clearPendingCalendarAction)
  const clearCalendarPrefill = useNavigationStore(s => s.clearCalendarPrefill)
  const returnFromCalendar = useNavigationStore(s => s.returnFromCalendar)

  const eventFormRef = useRef<EventFormHandle>(null)
  const [formTitle, setFormTitle] = useState('')

  const { clinicId, surrogateClinicIds, supervisingClinicId, profile, user } = useAuth()
  const activeClinicId = supervisingClinicId ?? clinicId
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
  const savingRef = useRef(false)

  useCalendarSync()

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
    clusterFilter: s.clusterFilter,
  })))

  const handleEventStatusChange = useCallback(async (id: string, next: import('../../Types/CalendarTypes').EventStatus) => {
    const event = events.find(e => e.id === id)
    if (!event) return
    await writeEvent({ ...event, status: next, updated_at: new Date().toISOString() })
  }, [events, writeEvent])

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

  const userId = user?.id ?? null
  const reachableClinicIds = useMemo(() => {
    const set = new Set<string>()
    if (clinicId) set.add(clinicId)
    for (const id of surrogateClinicIds) set.add(id)
    return set
  }, [clinicId, surrogateClinicIds])
  const dispatchCalEvents = useDispatchCalendarEvents(clinicId)
  const [dispatchDetail, setDispatchDetail] = useState<{ dispatchId: string; subjectId: string } | null>(null)
  const filteredEvents = useMemo(() => {
    let out = events
    if (reachableClinicIds.size > 0) {
      out = out.filter(e =>
        reachableClinicIds.has(e.clinic_id) ||
        (userId !== null && e.assigned_to.includes(userId)) ||
        (e.target_clinic_ids?.some(c => reachableClinicIds.has(c)) ?? false)
      )
    }
    if (clusterFilter !== null && clusterFilter.length > 0) {
      out = out.filter(e =>
        clusterFilter.includes(e.clinic_id) ||
        (e.target_clinic_ids?.some(c => clusterFilter.includes(c)) ?? false)
      )
    }
    if (personnelFilter.length > 0) {
      out = out.filter(e =>
        e.assigned_to.length === 0 || e.assigned_to.some(id => personnelFilter.includes(id))
      )
    }
    return dispatchCalEvents.length ? [...out, ...dispatchCalEvents] : out
  }, [events, personnelFilter, clusterFilter, clinicId, reachableClinicIds, userId, ownClinicMedics, dispatchCalEvents])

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

  const selectView = useCallback((v: 'month' | 'day' | 'troops') => {
    if (viewMode !== v) setViewMode(v)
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

  const handleCloseDispatchDetail = useCallback(() => {
    setDispatchDetail(null)
    setPanelView(v => (v === 'dispatch' ? 'calendar' : v))
  }, [])

  const handleSelectEvent = useCallback((id: string) => {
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

  useEffect(() => {
    if (pendingCalendarAction !== 'new') return
    const prefill = useNavigationStore.getState().calendarPrefill
    const dateKey = prefill?.startISO ? prefill.startISO.slice(0, 10) : undefined
    handleNewEvent(dateKey, prefill)
    clearPendingCalendarAction()
    clearCalendarPrefill()
  }, [pendingCalendarAction, handleNewEvent, clearPendingCalendarAction, clearCalendarPrefill])

  const newEventInitialData = useMemo(() => {
    const defaultSubCluster = (activeClinicId ?? clinicId) === clinicId ? (profile.subClusterId ?? null) : null
    let base = { ...createEmptyFormData(newEventDateKey), clinic_id: activeClinicId ?? null, room_id: null, sub_cluster_id: defaultSubCluster }
    if (newEventPrefill) {
      if (newEventPrefill.title) base = { ...base, title: newEventPrefill.title }
      if (newEventPrefill.category) base = { ...base, category: newEventPrefill.category }
      if (newEventPrefill.notes) base = { ...base, description: newEventPrefill.notes }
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
      if (newEventPrefill.trainingItemId) {
        const day = (newEventPrefill.startISO?.slice(0, 10)) ?? base.start_time.slice(0, 10)
        base = { ...base, all_day: true, start_time: `${day}T00:00`, end_time: `${day}T23:59` }
      }
    }
    return base
  }, [newEventDateKey, newEventPrefill, activeClinicId, clinicId, profile.subClusterId])

  const subClusterApplicable = (editingEvent ? editingEvent.clinic_id : (activeClinicId ?? clinicId)) === clinicId

  const formKey = editingEvent
    ? `edit-${editingEvent.id}`
    : `new-${newEventDateKey ?? ''}-${newEventPrefill?.startISO ?? ''}-${newEventPrefill?.title ?? ''}-${newEventPrefill?.encounterAlgorithmId ?? ''}-${newEventPrefill?.trainingItemId ?? ''}`

  const handleEditEvent = useCallback((id: string) => {
    const event = events.find(e => e.id === id)
    if (event && isEventEditable(event, isSupervisor)) {
      setEditingEvent(event)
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
          clinic_id: data.clinic_id ?? activeClinicId ?? '',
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
      selectEvent(createdEventId)
      if (isMobile) {
        setDayDrawerEventId(createdEventId)
        setDayDrawerView('detail')
        setShowDayDrawer(true)
        setPanelView('calendar')
      } else {
        setPanelView('detail')
      }
    } else {
      setPanelView('calendar')
    }
    returnFromCalendar()
  }, [editingEvent, writeEvent, activeClinicId, user, profile.subClusterId, returnFromCalendar, newEventPrefill, isMobile, selectEvent])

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

  const enterMoveMode = useCallback((eventId: string) => {
    setContextMenu(null)
    setMoveModeEventId(eventId)
    setViewMode('month')
  }, [setViewMode])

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

  const handleDayDrawerCreateCancel = useCallback(() => {
    setEditingEvent(null)
    setShowDayDrawer(false)
    setDayDrawerEventId(null)
    setDayDrawerView('detail')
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

  const [detailMoreMenu, setDetailMoreMenu] = useState<DOMRect | null>(null)
  const detailMoreBtnRef = useRef<HTMLDivElement>(null)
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

  const showImportDrawer = isMobile && panelView === 'import'
  const showDesktopPanel = !isMobile && (panelView === 'detail' || panelView === 'form' || panelView === 'import' || (panelView === 'dispatch' && !!dispatchDetail))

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
  useEscBackout(showDesktopPanel, () => {
    if (isDesktopFormView && formStack.canBack) formStack.nav.pop()
    else handleDetailBack()
  })

  const closeToCalendar = () => setPanelView('calendar')
  const desktopCardChrome: Pick<PaneCardProps, 'title' | 'onClose' | 'onBack' | 'leading' | 'actions' | 'rightContent' | 'hideClose' | 'header' | 'selfScroll'> =
    panelView === 'form' ? (
      formStack.canBack
        ? { title: formStack.title ?? '', onClose: handleDetailBack, onBack: formStack.onBack, rightContent: formStack.rightFooter, hideClose: true }
        : {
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

            {viewMode === 'day' && (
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
                date={selectedDate}
                events={filteredEvents}
                medics={scopedMedics}
                onSelectEvent={handleSelectEvent}
                onEventContextMenu={handleEventContextMenu}
                onAssign={assignPersonnel}
                onUnassign={unassignPersonnel}
                onDateChange={setSelectedDate}
              />
            )}
          </div>

          <BottomIsland
            glass
            z="z-20"
            ariaLabel="Calendar view"
            activeId={viewMode}
            onSelect={(id) => selectView(id as 'month' | 'day' | 'troops')}
            stops={[
              { id: 'month', title: 'Month', icon: <CalendarDays className="w-5 h-5" /> },
              { id: 'day', title: 'Day', icon: <Clock className="w-5 h-5" /> },
              { id: 'troops', title: 'Troops to Task', icon: <Users2 className="w-5 h-5" /> },
            ]}
            fab={isMobile ? (
              <AddFab
                label="Add event"
                onClick={() => handleNewEvent()}
                className="absolute right-4"
              />
            ) : undefined}
          />

          {
}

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

          {
}
          <Sheet
            isOpen={showDayDrawer && (dayDrawerView === 'detail' || dayDrawerView === 'edit' || dayDrawerView === 'create')}
            onClose={dayDrawerView === 'edit' ? handleDayDrawerEditCancel : dayDrawerView === 'create' ? handleDayDrawerCreateCancel : handleDayDrawerDetailBack}
            maxHeight={60}
            backdrop="block"
            zIndex={1200}
            hideClose
            draggable={dayDrawerView === 'detail'}
            loading={(dayDrawerView === 'edit' || dayDrawerView === 'create') && (isFormPending || isWriting)}
            title={
              isMobileFormView && formStack.canBack
                ? formStack.title
                : dayDrawerView === 'detail'
                  ? (dayDrawerEvent?.title || 'Event')
                  : (formTitle.trim() || (editingEvent ? 'Edit Event' : 'New Event'))
            }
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
            {
}
            {isMobileFormView && (
              <StackNavContext.Provider value={formStack.nav}>
                <StackBodyPad surface="sheet">
                  <LayeredStackBody frames={formStack.frames} searchPlaceholder={formStack.searchPlaceholder} />
                </StackBodyPad>
              </StackNavContext.Provider>
            )}
          </Sheet>

          {
}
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

          {
}
          {isMobile && dispatchDetail && clinicId && (
            <Sheet
              isOpen
              onClose={handleCloseDispatchDetail}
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

        {
}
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
                  <StackBodyPad>
                    <LayeredStackBody frames={formStack.frames} searchPlaceholder={formStack.searchPlaceholder} />
                  </StackBodyPad>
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
        const ctxCanExportConop = gatherLinkedGeometry(ctxEvent, overlaysCache).features.length > 0
        const statusReactions = buildEventStatusReactions(
          ctxEvent,
          ctxEditable ? applyCloneStatus : undefined,
        )
        const editItems = buildEventMenuItems({
          onEdit: ctxEditable ? () => handleEditEvent(contextMenu.eventId) : undefined,
          onMove: ctxEditable ? () => enterMoveMode(contextMenu.eventId) : undefined,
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

      {shareToChatPicker}
    </>
  )
}
