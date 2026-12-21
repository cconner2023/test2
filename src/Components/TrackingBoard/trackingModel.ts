
import { ArrowRight, ArrowRightLeft, CircleCheck, MapPinCheck, Navigation, Pencil, Trash2, X } from 'lucide-react'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import type { CardTint } from '@/Components/primitives/TintedCard'
import type { LinkedFeatureRef } from '../../Types/MissionTypes'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import type { LocalMapOverlay } from '../../Types/MapOverlayTypes'
import {
  TRACKING_MAX_ENTRIES, isTrackingExpired,
  type TrackingData, type TrackingMove, type TrackingTransit, type TrackingComment, type TrackingPosition, type TrackingAcuity,
} from '../../Types/TrackingTypes'

export type { TrackingMove, TrackingTransit, TrackingComment, TrackingPosition, TrackingAcuity } from '../../Types/TrackingTypes'

export const ACUITY_LEVELS = [1, 2, 3] as const

export const ACUITY_META: Record<TrackingAcuity, { label: string; mark: string; shell: string; row: string; text: string; border: string }> = {
  1: { label: 'Cat I', mark: 'I', shell: 'bg-themered/30', row: 'bg-themered/15', text: 'text-themered', border: 'border-themered' },
  2: { label: 'Cat II', mark: 'II', shell: 'bg-themeyellow/30', row: 'bg-themeyellow/15', text: 'text-themeyellow', border: 'border-themeyellow' },
  3: { label: 'Cat III', mark: 'III', shell: 'bg-themeblue2/30', row: 'bg-themeblue2/15', text: 'text-themeblue2', border: 'border-themeblue2' },
}

const acuityRank = (e: TrackingEntry) => e.acuity ?? ACUITY_LEVELS.length + 1


export interface TrackingCluster {
  id: string
  label: string
  uic: string
  echelon: number
  parentId: string | null
}

export interface TrackingPlace {
  overlayId: string
  featureId: string
  label: string
  clinicId: string
}

export interface TrackingEntry {
  id: string
  brn: string
  brnLabel: string
  originClinicId: string
  checkedInAt: number
  moves: TrackingMove[]
  comments: TrackingComment[]
  transit: TrackingTransit | null
  acuity: TrackingAcuity | null
}

export interface TrackingNetwork {
  clusters: TrackingCluster[]
  places: TrackingPlace[]
}


export function buildClusters(rows: { id: string; label: string; uic: string; parentId: string | null }[]): TrackingCluster[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  const depth = (id: string): number => {
    let d = 0
    const seen = new Set<string>()
    let cur = byId.get(id)
    while (cur?.parentId && byId.has(cur.parentId) && !seen.has(cur.id)) {
      seen.add(cur.id); d++; cur = byId.get(cur.parentId)
    }
    return d
  }
  const depths = new Map(rows.map(r => [r.id, depth(r.id)]))
  const max = Math.max(0, ...depths.values())
  return rows.map(r => ({ ...r, echelon: max - (depths.get(r.id) ?? 0) + 1 }))
}

export const derivePlaces = (overlays: LocalMapOverlay[]): TrackingPlace[] =>
  overlays.flatMap(o => o.features
    .filter(f => f.tracking)
    .map(f => ({
      overlayId: o.id,
      featureId: f.id,
      label: f.label || 'Station',
      clinicId: o.clinic_id,
    })))

export function toEntry(ev: CalendarEvent): TrackingEntry | null {
  const d = ev.tracking_data
  if (!d) return null
  const moves = [...(d.moves ?? [])].sort((a, b) => a.at - b.at)
  const lastAt = moves[moves.length - 1]?.at ?? 0
  return {
    id: ev.id,
    brn: d.brn,
    brnLabel: d.brn,
    originClinicId: ev.clinic_id,
    checkedInAt: d.checked_in_at,
    moves,
    comments: (d.comments ?? []).filter(c => !c.deleted),
    transit: d.transit && d.transit.at >= lastAt ? d.transit : null,
    acuity: d.acuity ?? null,
  }
}


export const clusterById = (clusters: TrackingCluster[], id: string) => clusters.find(c => c.id === id)

export const CAC_BETA_ROOT = '7e0835fd-57af-4506-9646-aecbc8a38015'

export function inClusterChain(clusters: TrackingCluster[], id: string, root: string): boolean {
  const seen = new Set<string>()
  let at: string | null = id
  while (at && !seen.has(at)) {
    if (at === root) return true
    seen.add(at)
    at = clusterById(clusters, at)?.parentId ?? null
  }
  return false
}


export const placeKey = (p: TrackingPosition) => (p ? `pl:${p.feature_id}` : 'pending')
export const samePlace = (a: TrackingPosition, b: TrackingPosition) => placeKey(a) === placeKey(b)
export const refOf = (p: TrackingPlace): LinkedFeatureRef => ({ overlay_id: p.overlayId, feature_id: p.featureId })

export const placeByRef = (net: TrackingNetwork, ref: LinkedFeatureRef) =>
  net.places.find(p => p.featureId === ref.feature_id && p.overlayId === ref.overlay_id)

const placesOf = (net: TrackingNetwork, clinicId: string) =>
  net.places.filter(p => p.clinicId === clinicId)


const lastMove = (e: TrackingEntry) => e.moves[e.moves.length - 1] as TrackingMove | undefined

export const positionOf = (e: TrackingEntry): TrackingPosition => lastMove(e)?.to ?? null

export const sinceAt = (e: TrackingEntry) => lastMove(e)?.at ?? e.checkedInAt

export const isComplete = (e: TrackingEntry) => !!lastMove(e)?.complete
export const isPending = (e: TrackingEntry) => positionOf(e) === null && !isComplete(e)


export function stationLabel(net: TrackingNetwork, p: TrackingPosition): string {
  return p ? placeByRef(net, p)?.label ?? 'Station' : 'Pending'
}

export const placeLabel = (net: TrackingNetwork, e: TrackingEntry) =>
  isComplete(e) ? 'Complete' : stationLabel(net, positionOf(e))

export const destinationLabel = (net: TrackingNetwork, p: LinkedFeatureRef) => stationLabel(net, p)

export const originUic = (clusters: TrackingCluster[], e: TrackingEntry) => clusterById(clusters, e.originClinicId)?.uic ?? ''


export function numberDuplicateBrns(entries: TrackingEntry[]): TrackingEntry[] {
  const counts = new Map<string, number>()
  return [...entries]
    .sort((a, b) => a.checkedInAt - b.checkedInAt || a.id.localeCompare(b.id))
    .map(e => {
      const n = (counts.get(e.brn) ?? 0) + 1
      counts.set(e.brn, n)
      return n > 1 ? { ...e, brnLabel: `${e.brn} (${n})` } : e
    })
}

export function resolvePlaces(e: TrackingEntry, net: TrackingNetwork): TrackingEntry {
  const live = (p: TrackingPosition) => !p || !!placeByRef(net, p)
  if (e.moves.every(m => live(m.to)) && (!e.transit || live(e.transit.to))) return e
  return {
    ...e,
    moves: e.moves.map(m => (live(m.to) ? m : { ...m, to: null })),
    transit: e.transit && live(e.transit.to) ? e.transit : null,
  }
}

const visibleTo = (events: CalendarEvent[], viewerId: string, now: number) =>
  events.filter(ev => ev.tracking_data && !isTrackingExpired(ev.tracking_data, now)
    && (ev.clinic_id === viewerId || (ev.target_clinic_ids?.includes(viewerId) ?? false)))

const byBoardOrder = (viewerId: string) => (a: TrackingCluster, b: TrackingCluster) =>
  Number(b.id === viewerId) - Number(a.id === viewerId) || a.echelon - b.echelon || a.label.localeCompare(b.label)

export function boardOrigins(events: CalendarEvent[], net: TrackingNetwork, viewerId: string, now: number): TrackingCluster[] {
  const ids = new Set(visibleTo(events, viewerId, now).map(ev => ev.clinic_id))
  if (viewerId) ids.add(viewerId)
  return Array.from(ids)
    .map(id => clusterById(net.clusters, id) ?? { id, label: 'Cluster', uic: '', echelon: 1, parentId: null })
    .sort(byBoardOrder(viewerId))
}

export function boardEntries(events: CalendarEvent[], net: TrackingNetwork, viewerId: string, now: number, origins: string[] | null = null): TrackingEntry[] {
  const live = visibleTo(events, viewerId, now)
    .map(toEntry)
    .filter((e): e is TrackingEntry => !!e && (!origins || origins.includes(e.originClinicId)))
  const board = numberDuplicateBrns(live)
    .map(e => resolvePlaces(e, net))
    .sort((a, b) => b.checkedInAt - a.checkedInAt)
    .slice(0, TRACKING_MAX_ENTRIES)
  return [...board.filter(e => !isComplete(e)).sort((a, b) => acuityRank(a) - acuityRank(b)), ...board.filter(isComplete)]
}

export interface BoardPlace {
  pos: LinkedFeatureRef
  label: string
}

export interface BoardGroupDef {
  cluster: TrackingCluster
  places: BoardPlace[]
}

export function boardLayout(net: TrackingNetwork, viewerId: string): BoardGroupDef[] {
  return net.clusters
    .slice()
    .sort(byBoardOrder(viewerId))
    .map(c => ({ cluster: c, places: placesOf(net, c.id).map(p => ({ pos: refOf(p), label: p.label })) }))
    .filter(g => g.places.length > 0)
}

export const moveTargets = (net: TrackingNetwork, viewerId: string): BoardPlace[] =>
  boardLayout(net, viewerId).flatMap(g => g.places)


const newId = () => crypto.randomUUID()

export const newTrackingData = (brn: string, at: number): TrackingData =>
  ({ brn, brn_at: at, checked_in_at: at, moves: [], comments: [], transit: null, transit_at: at })

export const COMPLETE = 'complete' as const
export type TrackingTarget = TrackingPosition | typeof COMPLETE

export function moveData(d: TrackingData, target: TrackingTarget, at: number): TrackingData {
  const last = [...d.moves].sort((a, b) => a.at - b.at)[d.moves.length - 1]
  const complete = target === COMPLETE
  const to = complete ? null : target
  if (!!last?.complete === complete && samePlace(last?.to ?? null, to)) return d
  return { ...d, transit: null, transit_at: at, moves: [...d.moves, { id: newId(), to, at, ...(complete ? { complete } : {}) }] }
}

export const movePush = (e: TrackingEntry, target: TrackingTarget): 'move' | undefined =>
  isPending(e) || target === COMPLETE ? undefined : 'move'

export const transitData = (d: TrackingData, to: LinkedFeatureRef | null, by: string, at: number): TrackingData =>
  ({ ...d, transit: to ? { to, by, at } : null, transit_at: at })

export const acuityData = (d: TrackingData, acuity: TrackingAcuity | null, by: string, at: number): TrackingData =>
  (d.acuity ?? null) === acuity ? d : {
    ...d,
    acuity,
    acuity_at: at,
    comments: [...d.comments, { id: newId(), text: `Acuity set to: ${acuity ? ACUITY_META[acuity].label : 'None'}`, by, at }],
  }

export interface TrackingEditDraft {
  brn: string
  comments: { id: string; text: string; removed?: boolean }[]
  newComment: string
  added?: { text: string; attachment?: TrackingComment['attachment'] }[]
  staged?: TrackingComment['attachment']
}

export function draftData(d: TrackingData, draft: TrackingEditDraft, by: string, at: number): TrackingData {
  const byId = new Map(draft.comments.map(c => [c.id, c]))
  const added = [...(draft.added ?? []), ...(draft.staged ? [{ text: '', attachment: draft.staged }] : []), { text: draft.newComment }]
    .map(a => ({ ...a, text: a.text.trim() }))
    .filter(a => a.text || a.attachment)
  return {
    ...d,
    ...(draft.brn !== d.brn ? { brn: draft.brn, brn_at: at } : {}),
    comments: [
      ...d.comments.map(c => {
        const dc = byId.get(c.id)
        if (c.deleted || !dc) return c
        const text = dc.text.trim()
        if (dc.removed || (!text && !c.attachment)) return { ...c, deleted: true, editedAt: at, editedBy: by }
        return text === c.text ? c : { ...c, text, editedAt: at, editedBy: by }
      }),
      ...added.map(a => ({ id: newId(), text: a.text, by, at, ...(a.attachment ? { attachment: a.attachment } : {}) })),
    ],
  }
}

const NEUTRAL_TINT: CardTint = { shell: 'bg-themegray1/30', foot: 'text-primary' }
const COMPLETE_TINT: CardTint = { shell: 'bg-themegreen/30', foot: 'text-primary' }
export const tintOf = (acuity: TrackingAcuity | null, complete: boolean): CardTint =>
  complete ? COMPLETE_TINT : acuity ? { shell: ACUITY_META[acuity].shell, foot: 'text-primary' } : NEUTRAL_TINT
export const tintFor = (e: TrackingEntry): CardTint => tintOf(e.acuity, isComplete(e))

export function trackingMoveItems(e: TrackingEntry, onMove: (entry: TrackingEntry, to: TrackingTarget) => void, net: TrackingNetwork, viewerId: string): ContextMenuItem[] {
  const at = positionOf(e)
  const pending: ContextMenuItem[] = isPending(e) ? [] : [{ key: 'pending', label: 'Pending', icon: ArrowRight, onAction: () => onMove(e, null) }]
  const complete: ContextMenuItem[] = isComplete(e) ? [] : [{ key: COMPLETE, label: 'Complete', icon: CircleCheck, onAction: () => onMove(e, COMPLETE) }]
  const places: ContextMenuItem[] = moveTargets(net, viewerId)
    .filter(pl => !samePlace(pl.pos, at))
    .map(pl => ({ key: placeKey(pl.pos), label: pl.label, icon: ArrowRight, onAction: () => onMove(e, pl.pos) }))
  return [...pending, ...places, ...complete]
}

export function trackingTransitItems(e: TrackingEntry, onTransit: (entry: TrackingEntry, to: LinkedFeatureRef | null) => void, net: TrackingNetwork, viewerId: string): ContextMenuItem[] {
  const at = positionOf(e)
  return moveTargets(net, viewerId)
    .filter(d => !samePlace(d.pos, at) && !(e.transit && samePlace(d.pos, e.transit.to)))
    .map(d => ({ key: placeKey(d.pos), label: d.label, icon: Navigation, onAction: () => onTransit(e, d.pos) }))
}

export function buildTrackingMenuItems(e: TrackingEntry, h: {
  onEdit?: (entry: TrackingEntry) => void
  onMove: (entry: TrackingEntry, to: TrackingTarget) => void
  onTransit: (entry: TrackingEntry, to: LinkedFeatureRef | null) => void
  onDelete: (entry: TrackingEntry) => void
  net: TrackingNetwork
  viewerId: string
}): ContextMenuItem[] {
  const t = e.transit
  const sendTo = isComplete(e) ? [] : trackingTransitItems(e, h.onTransit, h.net, h.viewerId)
  return [
    ...(h.onEdit ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => h.onEdit!(e) }] : []),
    { key: 'move', label: 'Move to…', icon: ArrowRightLeft, submenu: trackingMoveItems(e, h.onMove, h.net, h.viewerId) },
    ...(t ? [
      { key: 'arrived', label: 'Arrived', icon: MapPinCheck, onAction: () => h.onMove(e, t.to) },
      { key: 'cancel-transit', label: 'Cancel en route', icon: X, onAction: () => h.onTransit(e, null) },
    ] : []),
    ...(sendTo.length > 0 ? [{ key: 'send', label: t ? 'Redirect to…' : 'Send to…', icon: Navigation, submenu: sendTo }] : []),
    { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => h.onDelete(e) },
  ]
}
