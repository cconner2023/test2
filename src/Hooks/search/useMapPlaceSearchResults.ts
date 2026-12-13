import { MapPin, History, Search } from 'lucide-react';
import { useMemo } from 'react'
import { useAuth } from '../useAuth'
import { useMapSearchStore } from '../../stores/useMapSearchStore'
import { resolveExact } from '../../Components/MapOverlay/searchResolver'
import { isCoordFacet } from './searchScope'
import type { SearchResultType } from '../../Types/CatTypes'

const MIN_ADDRESS_LEN = 3

export function useMapPlaceSearchResults(query: string): SearchResultType[] {
  const { isAuthenticated } = useAuth()
  const recents = useMapSearchStore(s => s.recentSearches)
  const facet = useMapSearchStore(s => s.facet)
  const q = query.trim()

  return useMemo<SearchResultType[]>(() => {
    if (!q || !isAuthenticated) return []
    if (facet === 'pins') return []
    const out: SearchResultType[] = []

    if (facet !== 'address') {
      const exact = resolveExact(q)
      if (exact) {
        out.push({
          type: 'map-place',
          id: `place:exact:${exact.label}`,
          icon: MapPin,
          text: exact.label,
          data: { mapPlace: { query: q, lat: exact.lat, lng: exact.lng, label: exact.label }, subtitle: 'Go to on map' },
        })
        return out
      }
      if (isCoordFacet(facet)) return out
    }

    const lower = q.toLowerCase()
    for (const r of recents) {
      if (!r.label.toLowerCase().includes(lower) && !r.query.toLowerCase().includes(lower)) continue
      out.push({
        type: 'map-place',
        id: `place:recent:${r.ts}`,
        icon: History,
        text: r.label,
        data: { mapPlace: { query: r.query, lat: r.lat, lng: r.lng, label: r.label }, subtitle: 'Recent map search' },
      })
    }
    const minLen = facet === 'address' ? 1 : MIN_ADDRESS_LEN
    if (q.length >= minLen) {
      out.push({
        type: 'map-place',
        id: `place:lookup:${lower}`,
        icon: Search,
        text: q,
        data: { mapPlace: { query: q }, subtitle: 'Look up address on map' },
      })
    }
    return out
  }, [q, isAuthenticated, recents, facet])
}
