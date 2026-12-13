
import { useEffect } from 'react'
import { useCalendarStore, allCalendarStoreEvents } from '../stores/useCalendarStore'
import { loadCalendarEvents, clearExpiredTombstones, saveCalendarEvents } from '../lib/calendarEventStore'
import { initCalendarTombstones, getTombstones } from '../lib/calendarRouting'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('CalendarSync')

export function useCalendarSync() {
  const hydrated = useCalendarStore(s => s.hydrated)
  const vaultReplayDone = useCalendarStore(s => s.vaultReplayDone)
  const setEvents = useCalendarStore(s => s.setEvents)
  const setHydrated = useCalendarStore(s => s.setHydrated)

  useEffect(() => {
    if (hydrated) return
    let cancelled = false
    ;(async () => {
      try {
        await initCalendarTombstones()
        clearExpiredTombstones().catch(() => {})

        const idbEvents = await loadCalendarEvents()
        if (cancelled) return

        const tomb = getTombstones()
        const byId = new Map(allCalendarStoreEvents().map(e => [e.id, e]))
        for (const e of idbEvents) {
          if (tomb.has(e.id)) continue
          if (!byId.has(e.id)) byId.set(e.id, e)
        }
        setEvents(Array.from(byId.values()))
      } catch (e) {
        logger.warn('Cache-first calendar paint failed:', e)
      } finally {
        if (!cancelled) setHydrated(true)
      }
    })()
    return () => { cancelled = true }
  }, [hydrated, setEvents, setHydrated])

  useEffect(() => {
    if (!vaultReplayDone) return
    const liveIds = useCalendarStore.getState().fullReplayLiveIds
    if (liveIds === null) return

    const live = new Set(liveIds)
    const tomb = getTombstones()
    const events = allCalendarStoreEvents()
    const pruned = events.filter(e => {
      if (tomb.has(e.id)) return false
      return live.has(e.id) || !e.originId
    })

    if (pruned.length !== events.length) {
      setEvents(pruned)
      saveCalendarEvents(pruned).catch(() => {})
    }
    useCalendarStore.getState().setFullReplayLiveIds(null)
  }, [vaultReplayDone, setEvents])
}
