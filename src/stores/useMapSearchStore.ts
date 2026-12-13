import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MapSearchFacet } from '@/Hooks/search/searchScope'

export interface RecentSearchEntry {
  query: string
  label: string
  lat: number
  lng: number
  ts: number
}

interface MapSearchState {
  recentSearches: RecentSearchEntry[]
  pushRecent: (entry: Omit<RecentSearchEntry, 'ts'>) => void
  clearRecents: () => void
  facet: MapSearchFacet | null
  setFacet: (facet: MapSearchFacet | null) => void
  gridAnchor: string
  setGridAnchor: (anchor: string) => void
}

const MAX_RECENTS = 10

export const useMapSearchStore = create<MapSearchState>()(
  persist(
    (set) => ({
      recentSearches: [],
      pushRecent: (entry) => set((s) => {
        const next: RecentSearchEntry = { ...entry, ts: Date.now() }
        const deduped = s.recentSearches.filter(
          (r) => r.label.toLowerCase() !== entry.label.toLowerCase(),
        )
        return { recentSearches: [next, ...deduped].slice(0, MAX_RECENTS) }
      }),
      clearRecents: () => set({ recentSearches: [] }),
      facet: null,
      setFacet: (facet) => set({ facet }),
      gridAnchor: '',
      setGridAnchor: (gridAnchor) => set({ gridAnchor }),
    }),
    {
      name: 'map-search',
      partialize: (s) => ({ recentSearches: s.recentSearches }),
    },
  ),
)
