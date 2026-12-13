
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { flushPendingVaultSends } from '../lib/signal/vaultSend'

export type UnavailableReason = 'no_device' | 'no_keys'

const RECHECK_DELAYS_MS = [5_000, 15_000, 45_000, 120_000]
const CACHE_KEY = 'adtmc_peer_availability'
const FRESH_MS = 10 * 60 * 1000
const UNAVAILABLE_FRESH_MS = 20 * 1000
const checkedAt = new Map<string, number>()


type CachedEntry = { reason: UnavailableReason; ts: number }
type CacheShape = Record<string, CachedEntry>

function readCache(): CacheShape {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) return JSON.parse(raw) as CacheShape
  } catch { }
  return {}
}

function writeCache(map: Map<string, UnavailableReason>): void {
  try {
    const now = Date.now()
    const cache = readCache()
    const freshIds = new Set<string>()
    for (const [id, reason] of map) {
      cache[id] = { reason, ts: now }
      freshIds.add(id)
    }
    const pruneThreshold = now - 60 * 60 * 1000
    for (const id of Object.keys(cache)) {
      if (!freshIds.has(id) && cache[id].ts < pruneThreshold) {
        delete cache[id]
      }
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch { }
}

function evictFromCache(availableIds: string[]): void {
  try {
    const cache = readCache()
    let changed = false
    for (const id of availableIds) {
      if (id in cache) {
        delete cache[id]
        changed = true
      }
    }
    if (changed) localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch { }
}

function hydrateFromCache(userIds: string[]): Map<string, UnavailableReason> {
  const cache = readCache()
  const map = new Map<string, UnavailableReason>()
  for (const id of userIds) {
    if (id in cache) {
      map.set(id, cache[id].reason)
    }
  }
  return map
}


async function fetchAvailability(
  userIds: string[]
): Promise<Map<string, UnavailableReason> | null> {
  const { data, error } = await supabase.rpc('check_users_messageable', {
    p_user_ids: userIds,
  })

  if (error || !data) return null
  const map = new Map<string, UnavailableReason>()

  for (const row of data as { user_id: string; has_devices: boolean; has_keys: boolean }[]) {
    if (!row.has_devices) {
      map.set(row.user_id, 'no_device')
    } else if (!row.has_keys) {
      map.set(row.user_id, 'no_keys')
    }
  }
  return map
}


export function usePeerAvailability(medicIds: string[]): Map<string, UnavailableReason> {
  const sorted = medicIds.length > 0 ? [...new Set(medicIds)].sort() : []
  const key = sorted.join(',')

  const [unavailableMap, setUnavailableMap] = useState<Map<string, UnavailableReason>>(
    () => sorted.length > 0 ? hydrateFromCache(sorted) : new Map()
  )
  const prevKeyRef = useRef(key)

  if (key !== prevKeyRef.current) {
    prevKeyRef.current = key
    const cached = sorted.length > 0 ? hydrateFromCache(sorted) : new Map<string, UnavailableReason>()
    setUnavailableMap(cached)
  }

  useEffect(() => {
    const sorted = key ? key.split(',') : []
    if (sorted.length === 0) return
    if (Date.now() - (checkedAt.get(key) ?? 0) < FRESH_MS) return
    checkedAt.set(key, Date.now())

    let cancelled = false
    const timers: ReturnType<typeof setTimeout>[] = []

    async function refresh() {
      const serverMap = await fetchAvailability(sorted)
      if (!serverMap) {
        checkedAt.delete(key)
        return
      }
      writeCache(serverMap)
      if (serverMap.size > 0) {
        checkedAt.set(key, Date.now() - FRESH_MS + UNAVAILABLE_FRESH_MS)
      }
      const nowAvailable = sorted.filter(id => !serverMap.has(id))
      if (nowAvailable.length > 0) {
        evictFromCache(nowAvailable)
        void flushPendingVaultSends().catch(() => {})
      }
      if (cancelled) return

      setUnavailableMap(prev => {
        if (prev.size !== serverMap.size) return serverMap
        for (const [id, reason] of serverMap) {
          if (prev.get(id) !== reason) return serverMap
        }
        return prev
      })

      if (serverMap.size > 0) {
        let currentMap = serverMap

        for (const delay of RECHECK_DELAYS_MS) {
          const timer = setTimeout(async () => {
            if (cancelled) return
            const stillUnavailable = [...currentMap.keys()]
            if (stillUnavailable.length === 0) return

            const refreshed = await fetchAvailability(stillUnavailable)
            if (cancelled || !refreshed) return

            if (refreshed.size < currentMap.size) {
              currentMap = refreshed
              writeCache(refreshed)
              const resolved = stillUnavailable.filter(id => !refreshed.has(id))
              if (resolved.length > 0) {
                evictFromCache(resolved)
                void flushPendingVaultSends().catch(() => {})
              }
              setUnavailableMap(refreshed)
            }
          }, delay)
          timers.push(timer)
        }
      }
    }

    refresh()
    return () => {
      cancelled = true
      for (const timer of timers) clearTimeout(timer)
    }
  }, [key])

  return unavailableMap
}
