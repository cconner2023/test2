import { useState, useEffect, useMemo } from 'react'
import { getAllAccountRequests } from '../lib/adminService'
import type { AdminClinic } from '../lib/adminService'
import type { AccountRequest } from '../lib/accountRequestService'
import { fetchSuggestions, type FeatureVoteSuggestion } from '../lib/featureVotingService'
import { getFeedbackList, type FeedbackRow } from '../lib/feedbackService'
import { useInvalidation } from '../stores/useInvalidationStore'
import { useAdminLists } from './useAdminLists'

export type FeedKind = 'request' | 'suggestion' | 'feedback'

export type FeedItem =
  | { key: string; kind: 'request'; data: AccountRequest; date: string; pendingRank: 0 | 1 }
  | { key: string; kind: 'suggestion'; data: FeatureVoteSuggestion; date: string; pendingRank: 0 | 1 }
  | { key: string; kind: 'feedback'; data: FeedbackRow; date: string; pendingRank: 0 | 1 }

export interface AdminInbox {
  items: FeedItem[]
  uicToClinic: Map<string, AdminClinic>
  loaded: boolean
  failed: boolean
}

const matchesQuery = (item: FeedItem, q: string): boolean => {
  if (item.kind === 'request') {
    const r = item.data
    const fullName = `${r.first_name} ${r.middle_initial ?? ''} ${r.last_name}`.toLowerCase()
    return fullName.includes(q)
      || r.email.toLowerCase().includes(q)
      || (r.credential?.toLowerCase().includes(q) ?? false)
      || (r.rank?.toLowerCase().includes(q) ?? false)
      || (r.notes?.toLowerCase().includes(q) ?? false)
  }
  if (item.kind === 'suggestion') {
    const s = item.data
    return s.title.toLowerCase().includes(q)
      || (s.description?.toLowerCase().includes(q) ?? false)
  }
  const f = item.data
  return (f.display_name?.toLowerCase().includes(q) ?? false)
    || (f.comments?.toLowerCase().includes(q) ?? false)
    || (f.most_useful_feature?.toLowerCase().includes(q) ?? false)
    || (f.desired_feature?.toLowerCase().includes(q) ?? false)
    || (f.needs_improvement?.toLowerCase().includes(q) ?? false)
}

export function useAdminInbox(enabled = true): AdminInbox {
  const gen = useInvalidation('requests')

  const [requests, setRequests] = useState<AccountRequest[]>([])
  const [suggestions, setSuggestions] = useState<FeatureVoteSuggestion[]>([])
  const [feedback, setFeedback] = useState<FeedbackRow[]>([])
  const { clinics } = useAdminLists(enabled)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void Promise.allSettled([
      getAllAccountRequests(),
      fetchSuggestions({ status: 'pending' }),
      getFeedbackList(),
    ]).then(([req, sug, fb]) => {
      if (cancelled) return
      const suggestionsRead = sug.status === 'fulfilled' && sug.value.ok ? sug.value.data : null
      if (req.status === 'fulfilled') setRequests(req.value)
      if (suggestionsRead) setSuggestions(suggestionsRead)
      if (fb.status === 'fulfilled') setFeedback(fb.value)
      setFailed(req.status === 'rejected' || !suggestionsRead || fb.status === 'rejected')
      setLoaded(true)
    })
    return () => { cancelled = true }
  }, [enabled, gen])

  const uicToClinic = useMemo(() => {
    const map = new Map<string, AdminClinic>()
    for (const clinic of clinics) {
      for (const uic of clinic.uics) map.set(uic.toUpperCase(), clinic)
    }
    return map
  }, [clinics])

  const items = useMemo<FeedItem[]>(() => {
    const merged: FeedItem[] = [
      ...requests.filter(r => r.status !== 'approved').map((r): FeedItem => ({
        key: `req-${r.id}`, kind: 'request', data: r, date: r.requested_at, pendingRank: r.status === 'pending' ? 0 : 1,
      })),
      ...suggestions.map((s): FeedItem => ({
        key: `sug-${s.id}`, kind: 'suggestion', data: s, date: s.createdAt, pendingRank: 0,
      })),
      ...feedback.map((f): FeedItem => ({
        key: `fb-${f.id}`, kind: 'feedback', data: f, date: f.created_at, pendingRank: 0,
      })),
    ]
    return merged.sort((a, b) => {
      if (a.pendingRank !== b.pendingRank) return a.pendingRank - b.pendingRank
      return new Date(b.date).getTime() - new Date(a.date).getTime()
    })
  }, [requests, suggestions, feedback])

  return { items, uicToClinic, loaded, failed }
}

export function selectFeedItems(
  items: FeedItem[],
  kinds: ReadonlyArray<FeedKind>,
  searchQuery: string,
): FeedItem[] {
  const allow = new Set(kinds)
  const q = searchQuery.trim().toLowerCase()
  return items.filter(item =>
    allow.has(item.kind) && (!q || matchesQuery(item, q)),
  )
}
