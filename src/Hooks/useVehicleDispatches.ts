import { useEffect, useMemo, useState } from 'react'
import { foldOpenDispatches, type OpenDispatch } from '../lib/dispatchFold'
import { toDateKey } from '../Utilities/dates'
import { usePropertyAuditEvents } from './usePropertyAuditEvents'

const DAY_WATCH_MS = 60_000
const NO_DISPATCHES: Map<string, OpenDispatch> = new Map()

export function useVehicleDispatches(clinicId: string | null): Map<string, OpenDispatch> {
  const events = usePropertyAuditEvents(clinicId)
  const [dayTick, setDayTick] = useState(0)

  useEffect(() => {
    let dayKey = toDateKey(new Date())
    const watch = setInterval(() => {
      const nextKey = toDateKey(new Date())
      if (nextKey === dayKey) return
      dayKey = nextKey
      setDayTick((t) => t + 1)
    }, DAY_WATCH_MS)
    return () => clearInterval(watch)
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps -- dayTick is the recompute trigger for the Date.now() read
  return useMemo(() => {
    if (!clinicId || events.length === 0) return NO_DISPATCHES
    return foldOpenDispatches(events, Date.now())
  }, [clinicId, events, dayTick])
}
