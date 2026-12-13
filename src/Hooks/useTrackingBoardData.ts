
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useInvalidation } from '../stores/useInvalidationStore'
import { getAllLocalMapOverlays } from '../lib/offlineDb'
import { clusterLabelParts } from '../Utilities/clusterLabel'
import { boardOrigins, buildClusters, derivePlaces, type TrackingNetwork } from '../Components/TrackingBoard/trackingModel'
import type { LocalMapOverlay } from '../Types/MapOverlayTypes'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('TrackingBoardData')

const cacheKey = (viewerId: string) => `tracking.clusterDir:${viewerId}`

const TREE_TTL_MS = 10 * 60 * 1000

const treeSession = new Map<string, { at: number; gen: number; relatedIds: string[] }>()
const inflight = new Map<string, Promise<ClusterRow[] | null>>()

interface ClusterRow {
  id: string
  name: string
  nickname: string | null
  uic: string
  parentId: string | null
  iSend?: boolean
  iReceive?: boolean
  theySend?: boolean
  theyReceive?: boolean
}

export interface TrackingLink {
  clinicId: string
  label: string
  iSend: boolean
  iReceive: boolean
  theySend: boolean
  theyReceive: boolean
}

export const cachedTrackingSenders = (viewerId: string): Map<string, string> =>
  new Map(loadCachedRows(viewerId)
    .filter(r => r.theySend && r.iReceive)
    .map(r => [r.id, clusterLabelParts(r.id, r.name).primary || r.nickname || r.name || 'Cluster']))

const liveReceivers = (rows: ClusterRow[]) => rows.filter(r => r.iSend && r.theyReceive).map(r => r.id)

function loadCachedRows(viewerId: string): ClusterRow[] {
  if (!viewerId) return []
  try {
    const raw = window.localStorage.getItem(cacheKey(viewerId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

function saveCachedRows(viewerId: string, rows: ClusterRow[]): void {
  try { window.localStorage.setItem(cacheKey(viewerId), JSON.stringify(rows)) } catch { }
}

function fetchTree(viewerId: string): Promise<ClusterRow[] | null> {
  const running = inflight.get(viewerId)
  if (running) return running
  const p = (async () => {
    try {
      const { data, error } = await supabase.rpc('tracking_cluster_directory', { p_clinic_id: viewerId })
      if (error || !Array.isArray(data)) {
        if (error) logger.warn('tracking_cluster_directory failed:', error.message)
        return null
      }
      const next: ClusterRow[] = (data as Array<{ id: string; name: string | null; nickname: string | null; uics: string[] | null; parent_clinic_id: string | null; i_send: boolean; i_receive: boolean; they_send: boolean; they_receive: boolean }>)
        .map(r => ({
          id: r.id, name: r.name ?? '', nickname: r.nickname, uic: r.uics?.[0] ?? '', parentId: r.parent_clinic_id,
          iSend: r.i_send, iReceive: r.i_receive, theySend: r.they_send, theyReceive: r.they_receive,
        }))
      saveCachedRows(viewerId, next)
      return next
    } catch (e) {
      logger.warn('tracking_cluster_directory threw:', e instanceof Error ? e.message : e)
      return null
    } finally {
      inflight.delete(viewerId)
    }
  })()
  inflight.set(viewerId, p)
  return p
}

export function useTrackingBoardData(isVisible: boolean) {
  const { clinicId, surrogateClinicIds, supervisingClinicId } = useAuth()
  const filter = useCalendarStore(s => s.trackingClusterFilter)
  const home = clinicId ?? ''
  const loanKey = surrogateClinicIds.join(',')
  const reachable = useMemo(
    () => (home ? [home, ...surrogateClinicIds.filter(id => id !== home)] : []),
    [home, loanKey], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const viewerId = supervisingClinicId && reachable.includes(supervisingClinicId) ? supervisingClinicId : home
  const scopeIds = useMemo(() => (viewerId ? [viewerId] : []), [viewerId])
  const scopeKey = scopeIds.join(',')

  const [trees, setTrees] = useState<Record<string, ClusterRow[]>>({})
  const treeOf = useCallback(
    (id: string): ClusterRow[] => trees[id] ?? loadCachedRows(id),
    [trees],
  )
  const setTree = useCallback((id: string, next: ClusterRow[]) => setTrees(t => ({ ...t, [id]: next })), [])
  const [treeGen, setTreeGen] = useState(0)
  const clinicsGen = useInvalidation('clinics')
  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    for (const id of scopeIds) {
      const seen = treeSession.get(id)
      if (seen && seen.gen === clinicsGen && Date.now() - seen.at < TREE_TTL_MS) continue
      void fetchTree(id).then(next => {
        if (!next) return
        treeSession.set(id, { at: Date.now(), gen: clinicsGen, relatedIds: liveReceivers(next) })
        if (!cancelled) setTree(id, next)
      })
    }
    return () => { cancelled = true }
  }, [isVisible, scopeKey, treeGen, clinicsGen, setTree]) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const byId = new Map<string, ClusterRow>()
    for (const id of scopeIds) for (const r of treeOf(id)) if (!byId.has(r.id)) byId.set(r.id, r)
    return Array.from(byId.values())
  }, [scopeKey, treeOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const relatedIds = treeSession.get(viewerId)?.relatedIds ?? null

  const viewerRows = treeOf(viewerId)
  const links = useMemo<TrackingLink[]>(() => {
    const me = viewerRows.find(r => r.id === viewerId)
    if (!me) return []
    return viewerRows
      .filter(r => r.id !== viewerId
        && (r.id === me.parentId || r.parentId === viewerId || (!!me.parentId && r.parentId === me.parentId)))
      .map(r => ({
        clinicId: r.id,
        label: clusterLabelParts(r.id, r.name).primary || r.nickname || r.name || 'Cluster',
        iSend: !!r.iSend, iReceive: !!r.iReceive, theySend: !!r.theySend, theyReceive: !!r.theyReceive,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [viewerRows, viewerId])

  const setLink = useCallback(async (otherId: string, next: { send?: boolean; receive?: boolean }): Promise<void> => {
    if (!viewerId) return
    const prev = treeOf(viewerId)
    setTree(viewerId, prev.map(r => (r.id === otherId
      ? { ...r, ...(next.send !== undefined ? { iSend: next.send } : {}), ...(next.receive !== undefined ? { iReceive: next.receive } : {}) }
      : r)))
    const { error } = await supabase.rpc('supervisor_set_tracking_link', {
      p_clinic_id: viewerId,
      p_other_clinic_id: otherId,
      p_send: next.send ?? null,
      p_receive: next.receive ?? null,
    })
    if (error) {
      logger.warn('supervisor_set_tracking_link failed:', error.message)
      setTree(viewerId, prev)
      return
    }
    treeSession.delete(viewerId)
    setTreeGen(g => g + 1)
  }, [viewerId, treeOf, setTree])

  const overlayGen = useInvalidation('mapOverlays')
  const [allOverlays, setOverlays] = useState<LocalMapOverlay[]>([])
  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    getAllLocalMapOverlays()
      .then(all => { if (!cancelled) setOverlays(all) })
      .catch(e => logger.warn('overlay load failed:', e instanceof Error ? e.message : e))
    return () => { cancelled = true }
  }, [isVisible, overlayGen])

  const senderKey = viewerRows.filter(r => r.theySend && r.iReceive).map(r => r.id).sort().join(',')
  const senders = useMemo(() => new Set(senderKey ? senderKey.split(',') : []), [senderKey])


  const overlays = useMemo(
    () => allOverlays.filter(o => o.clinic_id === viewerId
      || (senders.has(o.clinic_id) && (o.target_clinic_ids?.includes(viewerId) ?? false))),
    [allOverlays, viewerId, senders],
  )

  const events = useCalendarStore(s => s.tracking)

  const net = useMemo<TrackingNetwork>(() => {
    const places = derivePlaces(overlays)
    const known = new Map(rows.map(r => [r.id, r]))
    const referenced = [...scopeIds, ...places.map(p => p.clinicId), ...events.map(e => e.clinic_id)]
    for (const id of referenced) {
      if (id && !known.has(id)) known.set(id, { id, name: '', nickname: null, uic: '', parentId: null })
    }
    const clusters = buildClusters(Array.from(known.values()).map(r => ({
      id: r.id,
      label: clusterLabelParts(r.id, r.name).primary || r.nickname || r.name || 'Cluster',
      uic: r.uic,
      parentId: r.parentId,
    })))
    return { clusters, places }
  }, [rows, overlays, events, scopeKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const origins = useMemo(() => boardOrigins(events, net, viewerId, Date.now()), [events, net, viewerId])
  const originFilter = useMemo(() => {
    if (!filter || origins.length < 2) return null
    const ids = origins.map(c => c.id)
    const narrowed = ids.filter(id => filter.includes(id))
    return narrowed.length > 0 && narrowed.length < ids.length ? narrowed : null
  }, [origins, filter])

  return { viewerId, origins, originFilter, net, events, overlays, links, setLink, relatedIds }
}
