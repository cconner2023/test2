import { useEffect, useMemo, useState } from 'react'
import { getLocalPropertyLocations } from '../lib/offlineDb'
import { useInvalidation } from '../stores/useInvalidationStore'
import type { CalendarEvent } from '../Types/CalendarTypes'
import { useVehicleDispatches } from './useVehicleDispatches'

export const DISPATCH_CAL_ID_PREFIX = 'dispatch-exp:'

export function useDispatchCalendarEvents(clinicId: string | null): CalendarEvent[] {
  const dispatches = useVehicleDispatches(clinicId)
  const propGen = useInvalidation('properties')
  const [names, setNames] = useState<Map<string, string>>(() => new Map())

  useEffect(() => {
    if (!clinicId) { setNames(new Map()); return }
    let cancelled = false
    getLocalPropertyLocations(clinicId)
      .then((locs) => { if (!cancelled) setNames(new Map(locs.map((l) => [l.id, l.name]))) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [clinicId, propGen])

  return useMemo(() => {
    if (!clinicId || dispatches.size === 0) return []
    const out: CalendarEvent[] = []
    for (const [locId, d] of dispatches) {
      const name = names.get(locId) ?? 'Vehicle'
      const at = `${d.expDate}T00:00`
      out.push({
        id: `${DISPATCH_CAL_ID_PREFIX}${d.dispatchId}`,
        clinic_id: clinicId,
        title: d.status === 'expired' ? `${name} — dispatch expired` : `${name} — dispatch expires`,
        description: null,
        category: 'other',
        status: 'pending',
        start_time: at,
        end_time: at,
        all_day: true,
        location: null,
        opord_notes: null,
        uniform: null,
        report_time: null,
        assigned_to: [],
        property_item_ids: [],
        room_id: locId,
        target_clinic_ids: [clinicId],
        created_by: '',
        created_at: at,
        updated_at: at,
      })
    }
    return out
  }, [clinicId, dispatches, names])
}
