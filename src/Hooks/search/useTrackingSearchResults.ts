import { IdCard } from 'lucide-react';
import { useMemo } from 'react'
import { useAuth } from '../useAuth'
import { useFeatureGate } from '../../lib/featureGate'
import { useTrackingBoardData } from '../useTrackingBoardData'
import { boardEntries, placeLabel } from '../../Components/TrackingBoard/trackingModel'
import type { SearchResultType } from '../../Types/CatTypes'

const MAX_RESULTS = 20

export function useTrackingSearchResults(query: string): SearchResultType[] {
  const { isAuthenticated } = useAuth()
  const gated = useFeatureGate('trackingBoard')
  const q = query.trim().toLowerCase()
  const enabled = isAuthenticated && gated
  const { viewerId, originFilter, net, events } = useTrackingBoardData(enabled && !!q)

  return useMemo<SearchResultType[]>(() => {
    if (!q || !enabled) return []
    const out: SearchResultType[] = []
    for (const e of boardEntries(events, net, viewerId, Date.now(), originFilter)) {
      if (!e.brnLabel.toLowerCase().includes(q) && !e.brn.toLowerCase().includes(q)) continue
      out.push({
        type: 'tracking-entry',
        id: `trk:${e.id}`,
        icon: IdCard,
        text: e.brnLabel,
        data: { trackingEntryId: e.id, subtitle: placeLabel(net, e) },
      })
      if (out.length >= MAX_RESULTS) break
    }
    return out
  }, [q, enabled, events, net, viewerId, originFilter])
}
