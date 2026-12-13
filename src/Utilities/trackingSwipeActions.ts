import { useSyncExternalStore } from 'react'


export type TrackingSwipeBinding = 'open' | 'move' | 'delete' | 'off'

export interface TrackingSwipeActions {
  ltr: TrackingSwipeBinding
  rtl: TrackingSwipeBinding
}

export const TRACKING_SWIPE_POOL: readonly TrackingSwipeBinding[] = ['open', 'move', 'delete', 'off']
export const DEFAULT_TRACKING_SWIPE: TrackingSwipeActions = { ltr: 'move', rtl: 'delete' }

const KEY = 'tracking-swipe-actions'
const VALID: ReadonlySet<string> = new Set(TRACKING_SWIPE_POOL)
const listeners = new Set<() => void>()

function coerce(v: unknown, fallback: TrackingSwipeBinding): TrackingSwipeBinding {
  return typeof v === 'string' && VALID.has(v) ? (v as TrackingSwipeBinding) : fallback
}

function read(): TrackingSwipeActions {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return {
      ltr: coerce(parsed?.ltr, DEFAULT_TRACKING_SWIPE.ltr),
      rtl: coerce(parsed?.rtl, DEFAULT_TRACKING_SWIPE.rtl),
    }
  } catch {
    return DEFAULT_TRACKING_SWIPE
  }
}

let snapshot: TrackingSwipeActions = read()

export function setTrackingSwipeActions(next: TrackingSwipeActions) {
  snapshot = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { }
  listeners.forEach(l => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function useTrackingSwipeActions(): TrackingSwipeActions {
  return useSyncExternalStore(subscribe, () => snapshot)
}
