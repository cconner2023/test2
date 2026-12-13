
import { useCallback, useMemo } from 'react'
import { clusterLabel, useClusterDirectoryVersion } from '../Utilities/clusterLabel'
import { useAuthStore } from '../stores/useAuthStore'
import { useUserProfile } from './useUserProfile'

export interface TemplateSourceMembership {
  id: string
  name: string
  isHome: boolean
  subscribed: boolean
}

export function effectiveSubscribedClinicIds(
  stored: string[] | null | undefined,
  homeId: string | null,
  loanIds: string[],
): string[] {
  const valid = new Set<string>([homeId, ...loanIds].filter(Boolean) as string[])
  if (stored == null) return homeId ? [homeId] : []
  return stored.filter(id => valid.has(id))
}

export function useTemplateSubscription() {
  const { profile, updateProfile, syncProfileField } = useUserProfile()
  const homeClinicId = useAuthStore(s => s.clinicId)
  const homeClinicName = useAuthStore(s => s.profile.clinicName) ?? profile?.clinicName

  const loanClinics = profile?.surrogateClinics ?? []
  const loanIds = useMemo(() => loanClinics.map(c => c.id), [loanClinics])
  const stored = profile?.noteTemplateClinicIds

  const subscribedClinicIds = useMemo(
    () => effectiveSubscribedClinicIds(stored, homeClinicId, loanIds),
    [stored, homeClinicId, loanIds],
  )
  const subscribedSet = useMemo(() => new Set(subscribedClinicIds), [subscribedClinicIds])

  const isLoaned = loanIds.length > 0

  const clusterDirectory = useClusterDirectoryVersion()
  const memberships = useMemo<TemplateSourceMembership[]>(() => {
    const rows: TemplateSourceMembership[] = []
    if (homeClinicId) {
      rows.push({
        id: homeClinicId,
        name: clusterLabel(homeClinicId, homeClinicName) || 'Home clinic',
        isHome: true,
        subscribed: subscribedSet.has(homeClinicId),
      })
    }
    for (const c of loanClinics) {
      rows.push({ id: c.id, name: clusterLabel(c.id, c.name) || 'Clinic', isHome: false, subscribed: subscribedSet.has(c.id) })
    }
    return rows
  }, [homeClinicId, homeClinicName, loanClinics, subscribedSet, clusterDirectory])

  const toggle = useCallback((clinicId: string) => {
    const current = new Set(effectiveSubscribedClinicIds(stored, homeClinicId, loanIds))
    if (current.has(clinicId)) current.delete(clinicId)
    else current.add(clinicId)
    const next = [...current]
    updateProfile({ noteTemplateClinicIds: next })
    syncProfileField({ note_template_clinic_ids: next })
  }, [stored, homeClinicId, loanIds, updateProfile, syncProfileField])

  return { isLoaned, memberships, subscribedClinicIds, toggle }
}
