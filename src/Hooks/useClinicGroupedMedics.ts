import { useMemo } from 'react'
import { clusterLabel, useClusterDirectoryVersion } from '../Utilities/clusterLabel'
import { useAuth } from './useAuth'
import { useClinicLoans } from './useClinicLoans'
import { SYSTEM_USER_ID } from '../lib/signal/systemIdentity'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

export interface ClinicGroupedMedics {
  ownClinicMedics: ClinicMedic[]
  nearbyByClinic: Record<string, ClinicMedic[]>
  nearbyClinicNames: string[]
}

export function useClinicGroupedMedics(medics: ClinicMedic[]): ClinicGroupedMedics {
  const { clinicId, supervisingClinicId } = useAuth()
  const userClinicId = supervisingClinicId ?? clinicId

  const canSplit = !!userClinicId

  const { medics: loanedInMedics } = useClinicLoans(userClinicId)
  const loanedInIds = useMemo(
    () => new Set(loanedInMedics.map(m => m.id)),
    [loanedInMedics],
  )

  const rosterMedics = useMemo(() => medics.filter(m => m.id !== SYSTEM_USER_ID), [medics])

  const ownClinicMedics = useMemo(() => {
    if (!canSplit) return [...rosterMedics].sort((a, b) => (a.lastName ?? '').localeCompare(b.lastName ?? ''))
    const byId = new Map<string, ClinicMedic>()
    for (const m of rosterMedics) {
      if (!m.clinicId || m.clinicId === userClinicId) byId.set(m.id, m)
    }
    for (const m of loanedInMedics) {
      if (!byId.has(m.id)) byId.set(m.id, m)
    }
    return Array.from(byId.values()).sort((a, b) => (a.lastName ?? '').localeCompare(b.lastName ?? ''))
  }, [rosterMedics, loanedInMedics, userClinicId, canSplit])

  const clusterDirectory = useClusterDirectoryVersion()
  const nearbyByClinic = useMemo(() => {
    if (!canSplit) return {} as Record<string, ClinicMedic[]>
    const nearby = rosterMedics.filter(m => m.clinicId && m.clinicId !== userClinicId && !loanedInIds.has(m.id))
    const grouped: Record<string, ClinicMedic[]> = {}
    for (const m of nearby) {
      const key = (m.clinicName && clusterLabel(m.clinicId, m.clinicName)) || 'Other'
      ;(grouped[key] ??= []).push(m)
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => (a.lastName ?? '').localeCompare(b.lastName ?? ''))
    }
    return grouped
  }, [rosterMedics, loanedInIds, userClinicId, canSplit, clusterDirectory])

  const nearbyClinicNames = useMemo(
    () => Object.keys(nearbyByClinic).sort(),
    [nearbyByClinic],
  )

  return { ownClinicMedics, nearbyByClinic, nearbyClinicNames }
}
