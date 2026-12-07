import { create, type StateCreator } from 'zustand'
import { isTrackingEvent, type CalendarEvent, type CategoryColorMap } from '../Types/CalendarTypes'
import type { SubClusterFilter } from '../Utilities/subCluster'
import { putCalendarEvent, deleteCalendarEvent, addCalendarTombstone } from '../lib/calendarEventStore'
import { createLogger } from '../Utilities/Logger'
import { toDateKey } from '../Utilities/dates'

const logger = createLogger('CalendarPersist')

type CalendarViewMode = 'month' | 'day' | 'troops'

interface CalendarState {
  currentView: CalendarViewMode
  selectedDate: string
  selectedEventId: string | null
  editingEventId: string | null
  showEventForm: boolean
  clusterFilter: string[] | null
  trackingClusterFilter: string[] | null
  subClusterFilter: SubClusterFilter
  events: CalendarEvent[]
  tracking: CalendarEvent[]
  rosterSearchQuery: string
  showRosterMobile: boolean
  personnelFilter: string[]
  monthLabel: string
  clinicCategoryColors: CategoryColorMap
  hydrated: boolean
  vaultReplayDone: boolean
  hydrationError: boolean
  fullReplayLiveIds: string[] | null
}

interface CalendarActions {
  setView: (view: CalendarViewMode) => void
  setSelectedDate: (date: string) => void
  selectEvent: (id: string | null) => void
  setEditingEvent: (id: string | null) => void
  setShowEventForm: (show: boolean) => void
  setClusterFilter: (clinicIds: string[] | null) => void
  setTrackingClusterFilter: (clinicIds: string[] | null) => void
  setSubClusterFilter: (filter: SubClusterFilter) => void
  addEvent: (event: CalendarEvent) => void
  updateEvent: (id: string, updates: Partial<CalendarEvent>) => void
  removeEvent: (id: string) => void
  moveEvent: (id: string, daysDelta: number, newStartTime?: string) => void
  setEvents: (events: CalendarEvent[]) => void
  assignPersonnel: (eventId: string, userId: string) => void
  unassignPersonnel: (eventId: string, userId: string) => void
  setRosterSearchQuery: (query: string) => void
  setShowRosterMobile: (show: boolean) => void
  togglePersonnelFilter: (userId: string) => void
  togglePersonnelGroup: (userIds: string[]) => void
  clearPersonnelFilter: () => void
  setMonthLabel: (label: string) => void
  setHydrated: (h: boolean) => void
  setVaultReplayDone: (done: boolean) => void
  clearHydrationError: () => void
  setFullReplayLiveIds: (ids: string[] | null) => void
  appendFullReplayLiveIds: (ids: string[]) => void
  setClinicCategoryColors: (colors: CategoryColorMap) => void
}

export type CalendarStore = CalendarState & CalendarActions

const calendarPersist = (
  creator: StateCreator<CalendarStore>,
): StateCreator<CalendarStore> => (set, get, api) => {
  const store = creator(set, get, api)

  const persistPut = (id: string) => {
    if (!get().hydrated) return
    const event = get().events.find(e => e.id === id) ?? get().tracking.find(e => e.id === id)
    if (event) putCalendarEvent(event).catch(e => logger.warn('IDB put failed:', e))
  }

  const persistDelete = (id: string) => {
    if (!get().hydrated) return
    deleteCalendarEvent(id).catch(e => logger.warn('IDB delete failed:', e))
    addCalendarTombstone(id).catch(e => logger.warn('IDB tombstone failed:', e))
  }

  return {
    ...store,
    addEvent: (event) => {
      store.addEvent(event)
      if (get().hydrated) putCalendarEvent(event).catch(e => logger.warn('IDB put failed:', e))
    },
    updateEvent: (id, updates) => {
      store.updateEvent(id, updates)
      persistPut(id)
    },
    removeEvent: (id) => {
      store.removeEvent(id)
      persistDelete(id)
    },
    moveEvent: (id, daysDelta, newStartTime) => {
      store.moveEvent(id, daysDelta, newStartTime)
      persistPut(id)
    },
    assignPersonnel: (eventId, userId) => {
      store.assignPersonnel(eventId, userId)
      persistPut(eventId)
    },
    unassignPersonnel: (eventId, userId) => {
      store.unassignPersonnel(eventId, userId)
      persistPut(eventId)
    },
  }
}

export const useCalendarStore = create<CalendarStore>()(calendarPersist((set) => ({
  currentView: 'month',
  selectedDate: toDateKey(new Date()),
  selectedEventId: null,
  editingEventId: null,
  showEventForm: false,
  clusterFilter: null,
  trackingClusterFilter: null,
  subClusterFilter: null,
  events: [],
  tracking: [],
  rosterSearchQuery: '',
  showRosterMobile: false,
  personnelFilter: [],
  monthLabel: new Date().toLocaleDateString('en-US', { month: 'long' }),
  clinicCategoryColors: {},
  hydrated: false,
  vaultReplayDone: false,
  hydrationError: false,
  fullReplayLiveIds: null,

  setView: (view) => set({ currentView: view }),
  setSelectedDate: (date) => set({ selectedDate: date }),
  selectEvent: (id) => set({ selectedEventId: id }),
  setEditingEvent: (id) => set({ editingEventId: id, showEventForm: !!id }),
  setShowEventForm: (show) => set({ showEventForm: show, editingEventId: show ? undefined : null }),
  setClusterFilter: (clinicIds) => set({ clusterFilter: clinicIds }),
  setTrackingClusterFilter: (clinicIds) => set({ trackingClusterFilter: clinicIds }),
  setSubClusterFilter: (filter) => set({ subClusterFilter: filter }),
  setRosterSearchQuery: (query) => set({ rosterSearchQuery: query }),
  setShowRosterMobile: (show) => set({ showRosterMobile: show }),

  addEvent: (event) => set((s) => {
    if (s.events.some(e => e.id === event.id) || s.tracking.some(e => e.id === event.id)) return s
    return isTrackingEvent(event) ? { tracking: [...s.tracking, event] } : { events: [...s.events, event] }
  }),
  updateEvent: (id, updates) => set((s) => {
    const patch = (e: CalendarEvent) => e.id === id ? { ...e, ...updates, updated_at: new Date().toISOString() } : e
    return s.tracking.some(e => e.id === id)
      ? { tracking: s.tracking.map(patch) }
      : { events: s.events.map(patch) }
  }),
  removeEvent: (id) => set((s) => ({
    events: s.events.filter(e => e.id !== id),
    tracking: s.tracking.filter(e => e.id !== id),
    selectedEventId: s.selectedEventId === id ? null : s.selectedEventId,
  })),
  moveEvent: (id, daysDelta, newStartTime) => set((s) => ({
    events: s.events.map(e => {
      if (e.id !== id) return e
      const now = new Date().toISOString()
      if (newStartTime) {
        const originalStart = new Date(e.start_time).getTime()
        const originalEnd = new Date(e.end_time).getTime()
        const duration = originalEnd - originalStart
        const newEnd = new Date(new Date(newStartTime).getTime() + duration).toISOString()
        return { ...e, start_time: newStartTime, end_time: newEnd, updated_at: now }
      }
      const msPerDay = 24 * 60 * 60 * 1000
      const newStart = new Date(new Date(e.start_time).getTime() + daysDelta * msPerDay).toISOString()
      const newEnd = new Date(new Date(e.end_time).getTime() + daysDelta * msPerDay).toISOString()
      return { ...e, start_time: newStart, end_time: newEnd, updated_at: now }
    }),
  })),
  setEvents: (events) => set({
    events: events.filter(e => !isTrackingEvent(e)),
    tracking: events.filter(isTrackingEvent),
  }),

  assignPersonnel: (eventId, userId) => set((s) => ({
    events: s.events.map(e =>
      e.id === eventId && !e.assigned_to.includes(userId)
        ? { ...e, assigned_to: [...e.assigned_to, userId], updated_at: new Date().toISOString() }
        : e
    ),
  })),
  unassignPersonnel: (eventId, userId) => set((s) => ({
    events: s.events.map(e =>
      e.id === eventId
        ? { ...e, assigned_to: e.assigned_to.filter(id => id !== userId), updated_at: new Date().toISOString() }
        : e
    ),
  })),

  togglePersonnelFilter: (userId) => set((s) => ({
    personnelFilter: s.personnelFilter.includes(userId)
      ? s.personnelFilter.filter(id => id !== userId)
      : [...s.personnelFilter, userId],
  })),
  togglePersonnelGroup: (userIds) => set((s) => {
    const allOn = userIds.length > 0 && userIds.every(id => s.personnelFilter.includes(id))
    if (allOn) {
      const remove = new Set(userIds)
      return { personnelFilter: s.personnelFilter.filter(id => !remove.has(id)) }
    }
    return { personnelFilter: [...new Set([...s.personnelFilter, ...userIds])] }
  }),
  clearPersonnelFilter: () => set({ personnelFilter: [] }),
  setMonthLabel: (label) => set({ monthLabel: label }),
  setHydrated: (h) => set({ hydrated: h }),
  setVaultReplayDone: (done) => set({ vaultReplayDone: done }),
  clearHydrationError: () => set({ hydrationError: false }),
  setFullReplayLiveIds: (ids) => set({ fullReplayLiveIds: ids }),
  appendFullReplayLiveIds: (ids) => set((s) => (
    s.fullReplayLiveIds === null ? {} : { fullReplayLiveIds: [...s.fullReplayLiveIds, ...ids] }
  )),
  setClinicCategoryColors: (colors) => set({ clinicCategoryColors: colors }),
})))

export function allCalendarStoreEvents(): CalendarEvent[] {
  const s = useCalendarStore.getState()
  return [...s.events, ...s.tracking]
}
