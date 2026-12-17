import { useEffect, useState } from 'react'
import { listAllUsers, listClinics, listLocations } from '../lib/adminService'
import type { AdminClinic, AdminLocation, AdminUser } from '../lib/adminService'
import { useInvalidation } from '../stores/useInvalidationStore'

export interface AdminLists {
  users: AdminUser[]
  clinics: AdminClinic[]
  locations: AdminLocation[]
  loaded: boolean
}

const EMPTY: AdminLists = { users: [], clinics: [], locations: [], loaded: false }

export function useAdminLists(enabled = true): AdminLists {
  const gen = useInvalidation('users', 'clinics', 'locations')
  const [lists, setLists] = useState<AdminLists>(EMPTY)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void Promise.all([listAllUsers(), listClinics(), listLocations()])
      .then(([users, clinics, locations]) => {
        if (!cancelled) setLists({ users, clinics, locations, loaded: true })
      })
      .catch(() => {
        if (!cancelled) setLists(prev => ({ ...prev, loaded: true }))
      })
    return () => { cancelled = true }
  }, [enabled, gen])

  return lists
}
