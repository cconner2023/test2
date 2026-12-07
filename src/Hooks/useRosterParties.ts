import { useMemo } from 'react'
import { useClinicMedics } from './useClinicMedics'
import { useAuthStore } from '../stores/useAuthStore'

export interface RosterParty {
  id: string
  displayName: string
}

export function useRosterParties(): RosterParty[] {
  const { medics } = useClinicMedics()
  const clinicId = useAuthStore((s) => s.clinicId)
  return useMemo(
    () => medics
      .filter((m) => !m.clinicId || m.clinicId === clinicId)
      .map((m) => ({
        id: m.id,
        displayName: [m.rank, m.lastName, m.firstName].filter(Boolean).join(' ').trim(),
      }))
      .filter((m) => m.displayName.length > 0)
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [medics, clinicId],
  )
}
