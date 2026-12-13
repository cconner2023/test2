import { Phone } from 'lucide-react';
import { useMemo } from 'react'
import { useAuth } from '../useAuth'
import { useClinicMedics } from '../useClinicMedics'
import { useCallHistory, type CallHistoryEntry } from '../useCallHistory'
import { getDisplayName } from '../../Utilities/nameUtils'
import type { SearchResultType } from '../../Types/CatTypes'

const MAX_RESULTS = 20

function outcomeLabel(entry: CallHistoryEntry): string {
  switch (entry.outcome) {
    case 'missed': return 'Missed'
    case 'declined': return entry.direction === 'in' ? 'Declined' : 'No answer'
    case 'failed': return 'Failed'
    default: return entry.direction === 'in' ? 'Incoming' : 'Outgoing'
  }
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  }
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear()
    ? { month: 'short', day: 'numeric' }
    : { year: 'numeric', month: 'short', day: 'numeric' })
}

export function useCallSearchResults(query: string): SearchResultType[] {
  const { isAuthenticated, user } = useAuth()
  const { medics } = useClinicMedics()
  const callHistory = useCallHistory(medics)

  return useMemo<SearchResultType[]>(() => {
    const q = query.trim().toLowerCase()
    if (!q || !isAuthenticated || !user?.id) return []

    const out: SearchResultType[] = []
    for (const entry of callHistory) {
      const peerName = getDisplayName(entry.peer)
      if (!peerName.toLowerCase().includes(q)) continue
      const when = fmtDate(entry.at)
      out.push({
        type: 'call',
        id: `call:${entry.callId}`,
        icon: Phone,
        text: peerName,
        data: {
          peerId: entry.peerId,
          peerName,
          subtitle: when ? `${outcomeLabel(entry)} · ${when}` : outcomeLabel(entry),
        },
      })
      if (out.length >= MAX_RESULTS) break
    }
    return out
  }, [query, isAuthenticated, user?.id, callHistory])
}
