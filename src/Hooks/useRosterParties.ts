import { useMemo } from 'react'
import { useClinicMedics } from './useClinicMedics'

export interface RosterParty {
  id: string
  displayName: string
}

export function useRosterParties(): RosterParty[] {
  const { medics } = useClinicMedics()
  return useMemo(
    () => medics
      .map((m) => ({
        id: m.id,
        displayName: [m.rank, m.lastName, m.firstName].filter(Boolean).join(' ').trim(),
      }))
      .filter((m) => m.displayName.length > 0)
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [medics],
  )
}
