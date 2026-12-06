import type { MessageContent, PropertyEventContent, PropertyEntity } from './signal/messageContent'
import type {
  LocalPropertyItem,
  LocalPropertyLocation,
  LocalCustodyEntry,
  LocalDiscrepancy,
  PropertyItem,
  PropertyLocation,
  CustodyLedgerEntry,
  Discrepancy,
  LocationTag,
} from '../Types/PropertyTypes'
import {
  getDb,
  getAllLocalPropertyItems,
  getAllLocalPropertyLocations,
  getAllLocalCustody,
  getAllLocalDiscrepancies,
  saveLocalPropertyItem,
  deleteLocalPropertyItem,
  saveLocalPropertyLocation,
  deleteLocalPropertyLocation,
  saveLocalCustodyEntry,
  deleteLocalCustody,
  saveLocalDiscrepancy,
  saveLocalLocationTags,
  getLocalLocationTagsBatch,
} from './offlineDb'
import {
  addItemTombstone,
  loadItemTombstones,
  addZoneTombstone,
  loadZoneTombstones,
  addCustodyTombstone,
  loadCustodyTombstones,
} from './propertyEventStore'
import { invalidate } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('PropertyEventRouting')

export interface PropertyTagsSnapshot {
  location_id: string
  tags: LocationTag[]
  version?: number
}

const SYNC_META = {
  _sync_status: 'synced' as const,
  _sync_retry_count: 0,
  _last_sync_error: null,
  _last_sync_error_message: null,
}

export function isPropertyEvent(content: MessageContent | undefined | null): content is PropertyEventContent {
  return content?.type === 'property_event'
}

let _itemTombstones: Set<string> = new Set()
let _zoneTombstones: Set<string> = new Set()
let _custodyTombstones: Set<string> = new Set()

export function getItemTombstones(): Set<string> { return _itemTombstones }
export function getZoneTombstones(): Set<string> { return _zoneTombstones }
export function getCustodyTombstones(): Set<string> { return _custodyTombstones }

export async function initPropertyTombstones(): Promise<void> {
  _itemTombstones = await loadItemTombstones()
  _zoneTombstones = await loadZoneTombstones()
  _custodyTombstones = await loadCustodyTombstones()
}

const _routeQueue: Map<string, Promise<void>> = new Map()

function enqueueRoute(key: string, task: () => Promise<void>): Promise<void> {
  const prior = _routeQueue.get(key) ?? Promise.resolve()
  const next = prior.then(task, task).catch(() => {})
  _routeQueue.set(key, next)
  next.then(() => {
    if (_routeQueue.get(key) === next) _routeQueue.delete(key)
  })
  return next
}

export function routePropertyEvent(content: PropertyEventContent): Promise<void> {
  const { entity, data } = content
  if (!data.id) return Promise.resolve()
  return enqueueRoute(`${entity}:${data.id}`, () => applyPropertyEvent(content))
}

async function applyPropertyEvent(content: PropertyEventContent): Promise<void> {
  switch (content.entity) {
    case 'item': return applyItem(content)
    case 'zone': return applyZone(content)
    case 'custody': return applyCustody(content)
    case 'discrepancy': return applyDiscrepancy(content)
    case 'tags': return applyTags(content)
  }
}

export async function applyItemTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) {
    _itemTombstones.add(id)
    await deleteLocalPropertyItem(id).catch(() => {})
  }
  await Promise.all(ids.map(id => addItemTombstone(id).catch(() => {})))
  invalidate('properties')
}

export async function applyZoneTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) {
    _zoneTombstones.add(id)
    await deleteLocalPropertyLocation(id).catch(() => {})
  }
  await Promise.all(ids.map(id => addZoneTombstone(id).catch(() => {})))
  invalidate('properties')
}

export async function applyCustodyTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) {
    _custodyTombstones.add(id)
    await deleteLocalCustody(id).catch(() => {})
  }
  await Promise.all(ids.map(id => addCustodyTombstone(id).catch(() => {})))
  invalidate('properties')
}

async function applyItem(content: PropertyEventContent): Promise<void> {
  const { action, data } = content
  if (action === 'delete') {
    _itemTombstones.add(data.id)
    addItemTombstone(data.id).catch(() => {})
    try { await deleteLocalPropertyItem(data.id) } catch (e) { logger.warn('item delete failed:', e) }
    invalidate('properties')
    return
  }
  if (_itemTombstones.has(data.id)) return
  try {
    const existing = await getExisting<LocalPropertyItem>('item', data.id)
    const row = data.data as unknown as PropertyItem | undefined
    if (!existing && !row) return
    await saveLocalPropertyItem({ ...(existing ?? {}), ...(row ?? {}), ...SYNC_META } as LocalPropertyItem)
    invalidate('properties')
  } catch (e) { logger.warn('Failed to route item:', e) }
}

async function applyZone(content: PropertyEventContent): Promise<void> {
  const { action, data } = content
  if (action === 'delete') {
    _zoneTombstones.add(data.id)
    addZoneTombstone(data.id).catch(() => {})
    try { await deleteLocalPropertyLocation(data.id) } catch (e) { logger.warn('zone delete failed:', e) }
    invalidate('properties')
    return
  }
  if (_zoneTombstones.has(data.id)) return
  try {
    const existing = await getExisting<LocalPropertyLocation>('zone', data.id)
    const row = data.data as unknown as PropertyLocation | undefined
    if (!existing && !row) return
    await saveLocalPropertyLocation({ ...(existing ?? {}), ...(row ?? {}), ...SYNC_META } as LocalPropertyLocation)
    invalidate('properties')
  } catch (e) { logger.warn('Failed to route zone:', e) }
}

async function applyCustody(content: PropertyEventContent): Promise<void> {
  const { action, data } = content
  if (action === 'delete') {
    _custodyTombstones.add(data.id)
    addCustodyTombstone(data.id).catch(() => {})
    try { await deleteLocalCustody(data.id) } catch (e) { logger.warn('custody delete failed:', e) }
    invalidate('properties')
    return
  }
  if (_custodyTombstones.has(data.id)) return
  if (action !== 'create' && action !== 'update') return
  const row = data.data as unknown as CustodyLedgerEntry | undefined
  if (!row) return
  try {
    await saveLocalCustodyEntry({ ...row, ...SYNC_META } as LocalCustodyEntry)
    invalidate('properties')
  } catch (e) { logger.warn('Failed to route custody:', e) }
}

async function applyDiscrepancy(content: PropertyEventContent): Promise<void> {
  const row = content.data.data as unknown as Discrepancy | undefined
  if (!row) return
  try {
    const existing = await getExisting<LocalDiscrepancy>('discrepancy', content.data.id)
    await saveLocalDiscrepancy({ ...(existing ?? {}), ...row, ...SYNC_META } as LocalDiscrepancy)
    invalidate('properties')
  } catch (e) { logger.warn('Failed to route discrepancy:', e) }
}

async function applyTags(content: PropertyEventContent): Promise<void> {
  try {
    const wrote = await applyTagsCanvas(content.data.id, content.data.tags ?? [], content.data.version ?? 0)
    if (wrote) invalidate('properties')
  } catch (e) { logger.warn('Failed to route tags:', e) }
}

async function applyTagsCanvas(locationId: string, tags: LocationTag[], incomingVersion: number): Promise<boolean> {
  return saveLocalLocationTags(locationId, tags, new Date(incomingVersion > 0 ? incomingVersion : 0).toISOString())
}

async function getExisting<T>(entity: PropertyEntity, id: string): Promise<T | undefined> {
  const db = await getDb()
  if (entity === 'item') return await db.get('propertyItems', id) as T | undefined
  if (entity === 'zone') return await db.get('propertyLocations', id) as T | undefined
  if (entity === 'discrepancy') return await db.get('propertyDiscrepancies', id) as T | undefined
  return undefined
}

function retain(
  clinicId: string,
  tombstones: Set<string> | null,
  vaultLiveIds: Set<string> | undefined,
  row: { id: string; clinic_id?: string; target_clinic_ids?: string[]; originId?: string },
): boolean {
  if (tombstones && tombstones.has(row.id)) return false
  const inClinic = row.clinic_id === clinicId || (row.target_clinic_ids?.includes(clinicId) ?? false)
  if (!inClinic) return false
  if (vaultLiveIds && row.originId && !vaultLiveIds.has(row.id)) return false
  return true
}

export async function snapshotPropertyItems(clinicId: string, vaultLiveIds?: Set<string>): Promise<LocalPropertyItem[]> {
  return (await getAllLocalPropertyItems()).filter(r => retain(clinicId, _itemTombstones, vaultLiveIds, r))
}

export async function snapshotPropertyZones(clinicId: string, vaultLiveIds?: Set<string>): Promise<LocalPropertyLocation[]> {
  return (await getAllLocalPropertyLocations()).filter(r => retain(clinicId, _zoneTombstones, vaultLiveIds, r))
}

export async function snapshotPropertyCustody(clinicId: string, vaultLiveIds?: Set<string>): Promise<LocalCustodyEntry[]> {
  return (await getAllLocalCustody()).filter(r => retain(clinicId, _custodyTombstones, vaultLiveIds, r))
}

export async function snapshotPropertyDiscrepancies(clinicId: string, vaultLiveIds?: Set<string>): Promise<LocalDiscrepancy[]> {
  const items = await getAllLocalPropertyItems()
  const inClinicItemIds = new Set(
    items.filter(i => i.clinic_id === clinicId || (i.target_clinic_ids?.includes(clinicId) ?? false)).map(i => i.id),
  )
  return (await getAllLocalDiscrepancies()).filter(d => {
    if (!inClinicItemIds.has(d.item_id)) return false
    if (vaultLiveIds && d.originId && !vaultLiveIds.has(d.id)) return false
    return true
  })
}

export async function snapshotPropertyTags(
  zones: LocalPropertyLocation[],
  items: LocalPropertyItem[],
): Promise<PropertyTagsSnapshot[]> {
  if (zones.length === 0) return []
  const stampOf = (v: string | null | undefined): number => {
    const t = v ? Date.parse(v) : NaN
    return Number.isFinite(t) ? t : 0
  }
  const stamps = new Map<string, number>()
  for (const z of zones) stamps.set(z.id, stampOf(z.layout_at))
  for (const i of items) stamps.set(i.id, stampOf(i.layout_at))
  const canvases = await getLocalLocationTagsBatch(zones.map((z) => z.id))
  const out: PropertyTagsSnapshot[] = []
  for (const [locationId, tags] of canvases) {
    const kept = tags.filter((t) => stamps.has(t.target_id))
    if (kept.length === 0) continue
    let version = 0
    for (const t of kept) version = Math.max(version, stamps.get(t.target_id) ?? 0)
    out.push({ location_id: locationId, tags: kept, version })
  }
  return out
}

export async function loadSnapshotPropertyItems(items: LocalPropertyItem[]): Promise<void> {
  let wrote = false
  for (const r of items) {
    if (_itemTombstones.has(r.id)) continue
    await saveLocalPropertyItem({ ...r, ...SYNC_META })
    wrote = true
  }
  if (wrote) invalidate('properties')
}

export async function loadSnapshotPropertyZones(zones: LocalPropertyLocation[]): Promise<void> {
  let wrote = false
  for (const r of zones) {
    if (_zoneTombstones.has(r.id)) continue
    await saveLocalPropertyLocation({ ...r, ...SYNC_META })
    wrote = true
  }
  if (wrote) invalidate('properties')
}

export async function loadSnapshotPropertyCustody(entries: LocalCustodyEntry[]): Promise<void> {
  let wrote = false
  for (const r of entries) {
    if (_custodyTombstones.has(r.id)) continue
    await saveLocalCustodyEntry({ ...r, ...SYNC_META })
    wrote = true
  }
  if (wrote) invalidate('properties')
}

export async function loadSnapshotPropertyDiscrepancies(entries: LocalDiscrepancy[]): Promise<void> {
  let wrote = false
  for (const r of entries) { await saveLocalDiscrepancy({ ...r, ...SYNC_META }); wrote = true }
  if (wrote) invalidate('properties')
}

export async function loadSnapshotPropertyTags(canvases: PropertyTagsSnapshot[]): Promise<void> {
  let wrote = false
  for (const c of canvases) {
    if (await applyTagsCanvas(c.location_id, c.tags, c.version ?? 0)) wrote = true
  }
  if (wrote) invalidate('properties')
}
