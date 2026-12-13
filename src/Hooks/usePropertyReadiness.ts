import { useEffect, useMemo, useState } from 'react'
import { getLocalPropertyItems, getLocalPropertyLocations } from '../lib/offlineDb'
import { isLiveVehicle } from '../Types/PropertyTypes'
import { computeShortages } from '../Utilities/propertyShortage'
import { useInvalidation } from '../stores/useInvalidationStore'
import { useVehicleDispatches } from './useVehicleDispatches'
import { useVehicleFaults } from './useVehicleFaults'

export interface PropertyReadiness {
  shortLines: number
  expiringVehicleIds: string[]
  faultVehicleIds: string[]
}

const NO_VEHICLES: Set<string> = new Set()

export function usePropertyReadiness(clinicId: string | null): PropertyReadiness {
  const [shortLines, setShortLines] = useState(0)
  const [vehicleIds, setVehicleIds] = useState<Set<string>>(NO_VEHICLES)
  const propGen = useInvalidation('properties')
  const dispatches = useVehicleDispatches(clinicId)
  const faults = useVehicleFaults(clinicId)

  useEffect(() => {
    if (!clinicId) { setShortLines(0); setVehicleIds(NO_VEHICLES); return }
    let cancelled = false
    ;(async () => {
      const [items, locations] = await Promise.all([
        getLocalPropertyItems(clinicId).catch(() => []),
        getLocalPropertyLocations(clinicId).catch(() => []),
      ])
      if (cancelled) return
      setShortLines(computeShortages(items).lines.length)
      const vehicles = new Set<string>()
      for (const loc of locations) {
        if (isLiveVehicle(loc)) vehicles.add(loc.id)
      }
      setVehicleIds(vehicles.size > 0 ? vehicles : NO_VEHICLES)
    })()
    return () => { cancelled = true }
  }, [clinicId, propGen])

  const expiringVehicleIds = useMemo(() => {
    const ids: string[] = []
    for (const [locationId, d] of dispatches) {
      if (!vehicleIds.has(locationId)) continue
      if (d.status === 'expiring' || d.status === 'expired') ids.push(locationId)
    }
    return ids
  }, [dispatches, vehicleIds])

  const faultVehicleIds = useMemo(
    () => [...faults.keys()].filter((id) => vehicleIds.has(id)),
    [faults, vehicleIds],
  )

  return useMemo(
    () => ({ shortLines, expiringVehicleIds, faultVehicleIds }),
    [shortLines, expiringVehicleIds, faultVehicleIds],
  )
}
