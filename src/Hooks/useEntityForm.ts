import { useCallback, useMemo, useRef, useState } from 'react'
import { sameStringSet } from '../Utilities/arrayEquals'

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false
    for (const v of a) if (!b.has(v)) return false
    return true
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return sameStringSet(a.map(String), b.map(String))
  }
  return false
}

export interface EntityForm<T extends Record<string, unknown>> {
  values: T
  baseline: T
  set: <K extends keyof T>(key: K, value: T[K] | ((prev: T[K]) => T[K])) => void
  bind: <K extends keyof T>(key: K) => (value: T[K]) => void
  reset: (next: T) => void
  hydrate: (partial: Partial<T>) => void
  commit: () => void
  dirty: boolean
  isDirty: (key: keyof T) => boolean
}

export function useEntityForm<T extends Record<string, unknown>>(initial: T): EntityForm<T> {
  const [values, setValues] = useState<T>(initial)
  const [baseline, setBaseline] = useState<T>(initial)

  const valuesRef = useRef(values)
  valuesRef.current = values

  const set = useCallback(<K extends keyof T>(key: K, value: T[K] | ((prev: T[K]) => T[K])) => {
    setValues(prev => {
      const next = typeof value === 'function'
        ? (value as (p: T[K]) => T[K])(prev[key])
        : value
      return sameValue(prev[key], next) ? prev : { ...prev, [key]: next }
    })
  }, [])

  const bindCache = useRef(new Map<keyof T, (value: unknown) => void>())
  const bind = useCallback(<K extends keyof T>(key: K) => {
    const cache = bindCache.current
    let fn = cache.get(key)
    if (!fn) {
      fn = (value: unknown) => set(key, value as T[K])
      cache.set(key, fn)
    }
    return fn as (value: T[K]) => void
  }, [set])

  const reset = useCallback((next: T) => {
    setValues(next)
    setBaseline(next)
  }, [])

  const hydrate = useCallback((partial: Partial<T>) => {
    setValues(prev => ({ ...prev, ...partial }))
    setBaseline(prev => ({ ...prev, ...partial }))
  }, [])

  const commit = useCallback(() => {
    setBaseline(valuesRef.current)
  }, [])

  const dirty = useMemo(
    () => (Object.keys(values) as Array<keyof T>).some(k => !sameValue(values[k], baseline[k])),
    [values, baseline],
  )

  const isDirty = useCallback(
    (key: keyof T) => !sameValue(valuesRef.current[key], baseline[key]),
    [baseline],
  )

  return { values, baseline, set, bind, reset, hydrate, commit, dirty, isDirty }
}
