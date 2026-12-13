import { useCallback, useEffect, useState } from 'react'
import { fetchSubClusters, type SubCluster } from '../lib/subClusterService'
import { useAuthStore } from '../stores/useAuthStore'
import { useInvalidation } from '../stores/useInvalidationStore'
import { loadCachedSubClusters, saveCachedSubClusters } from '../lib/subClusterCache'


const snapshots = new Map<string, SubCluster[]>()
const inflight = new Map<string, Promise<SubCluster[]>>()
let idbHydrated = false

export function clearSubClusterSnapshots(): void {
  snapshots.clear()
  inflight.clear()
  idbHydrated = false
}

function fetchAndCache(key: string, clinicId: string): Promise<SubCluster[]> {
  const existing = inflight.get(key)
  if (existing) return existing

  const p = fetchSubClusters(clinicId)
    .then(res => {
      inflight.delete(key)
      if (!res.ok) return snapshots.get(key) ?? []
      snapshots.set(key, res.data)
      const prefix = key.split('::')[0] + '::'
      for (const k of snapshots.keys()) {
        if (k !== key && k.startsWith(prefix)) snapshots.delete(k)
      }
      void saveCachedSubClusters(res.data)
      return res.data
    })
    .catch(() => {
      inflight.delete(key)
      return snapshots.get(key) ?? []
    })

  inflight.set(key, p)
  return p
}

export function useSubClusters() {
  const userId = useAuthStore(s => s.user?.id ?? null)
  const clinicId = useAuthStore(s => s.clinicId)
  const gen = useInvalidation('subClusters')
  const key = userId && clinicId ? `${userId}::${clinicId}::${gen}` : ''
  const [subClusters, setSubClusters] = useState<SubCluster[]>(() => (key && snapshots.get(key)) || [])
  const [loading, setLoading] = useState(() => !!key && !snapshots.has(key))

  const load = useCallback(async () => {
    if (!key || !clinicId) { setSubClusters([]); setLoading(false); return }

    const cached = snapshots.get(key)
    if (cached) { setSubClusters(cached); setLoading(false); return }

    if (!idbHydrated) {
      idbHydrated = true
      const persisted = await loadCachedSubClusters()
      if (persisted.length > 0 && !snapshots.has(key)) setSubClusters(persisted)
    }
    const fresh = await fetchAndCache(key, clinicId)
    setSubClusters(fresh)
    setLoading(false)
  }, [key, clinicId])

  useEffect(() => { void load() }, [load])

  const refresh = useCallback(async () => {
    if (!key || !clinicId) return
    snapshots.delete(key)
    inflight.delete(key)
    setLoading(true)
    const fresh = await fetchAndCache(key, clinicId)
    setSubClusters(fresh)
    setLoading(false)
  }, [key, clinicId])

  return { subClusters, loading, refresh }
}
