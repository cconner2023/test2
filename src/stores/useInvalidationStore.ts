
import { create } from 'zustand'

export type Domain =
  | 'users'
  | 'clinics'
  | 'locations'
  | 'requests'
  | 'properties'
  | 'calendar'
  | 'training'
  | 'messaging'
  | 'mapOverlays'
  | 'subClusters'
  | 'echelon'

interface InvalidationState {
  generations: Record<Domain, number>
  invalidate: (...domains: Domain[]) => void
}

export const useInvalidationStore = create<InvalidationState>((set) => ({
  generations: {
    users: 0,
    clinics: 0,
    locations: 0,
    requests: 0,
    properties: 0,
    calendar: 0,
    training: 0,
    messaging: 0,
    mapOverlays: 0,
    subClusters: 0,
    echelon: 0,
  },
  invalidate: (...domains) =>
    set((state) => {
      const next = { ...state.generations }
      for (const d of domains) next[d] = next[d] + 1
      return { generations: next }
    }),
}))

export const invalidate = (...domains: Domain[]) =>
  useInvalidationStore.getState().invalidate(...domains)

export function useInvalidation(...domains: Domain[]): number {
  return useInvalidationStore((s) => {
    let sum = 0
    for (const d of domains) sum += s.generations[d]
    return sum
  })
}
