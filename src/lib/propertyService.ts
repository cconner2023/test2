import { succeed, fail, type ServiceResult } from './result'
import { createLogger } from '../Utilities/Logger'
import { deleteAttachments } from './signal/attachmentService'
import { emitAudit, updateAuditEvent, deleteAuditEvent, deleteAuditEventsBySubject, deleteTransferAuditForCustody } from './auditService'
import type { PmcsFaultOpened, PmcsFaultCorrected } from './pmcsFold'
import {
  getDb,
  getLocalPropertyItems,
  saveLocalPropertyItem,
  deleteLocalPropertyItem,
  getLocalPropertyItemsByHolder,
  getLocalPropertySubItems,
  getLocalPropertyLocations,
  getAllLocalPropertyLocations,
  getAllLocalPropertyItems,
  saveLocalPropertyLocation,
  deleteLocalPropertyLocation,
  getLocalDiscrepancies,
  saveLocalDiscrepancy,
  saveLocalCustodyEntry,
  deleteLocalCustody,
  getLocalCustodyByReceipt,
  getLocalCustodyByClinic,
  getLocalCustodyByItem,
  getLocalLocationTags,
  getLocalLocationTagsBatch,
  diffCanvasLayout,
  applyCanvasLayoutLocally,
} from './offlineDb'
import { isOnline } from './syncService'
import { computeReservedBandTile } from './propertyGeometry'
import { canvasIdOf, findRoot, geometryTagId, isReservedZone, isRootLocation, lowestFreeSlot, nextLayoutAt, nextLevelOrdinal, placeUnplacedLocations, rehomeGeometry } from './propertyLayout'
import { resolvePropertyTargetClinics, fanPropertyEvent, sendPropertyEventsBatch, deletePropertyVaultMessages, type PropertyBatchEvent } from './propertyVault'
import { queuePendingPropertySend, addItemTombstone, addZoneTombstone, addCustodyTombstone } from './propertyEventStore'
import { getItemTombstones, getZoneTombstones, getCustodyTombstones } from './propertyEventRouting'
import { useAuthStore } from '../stores/useAuthStore'
import { invalidate } from '../stores/useInvalidationStore'
import type { PropertyEntity, PropertyEventPayload } from './signal/messageContent'
import type {
  PropertyItem,
  PropertyLocation,
  LocationTag,
  CustodyLedgerEntry,
  LocalCustodyEntry,
  Discrepancy,
  LocalPropertyItem,
  LocalPropertyLocation,
  LocalDiscrepancy,
  TransferPayload,
  PropertySearchResult,
  SubItemCheck,
  SyncStatus,
  VisualFingerprint,
  ItemType,
  UnitOfIssue,
} from '../Types/PropertyTypes'

const logger = createLogger('PropertyService')

function localItem(item: PropertyItem, syncStatus: SyncStatus = 'synced'): LocalPropertyItem {
  return {
    ...item,
    signed_out_external: item.signed_out_external ?? false,
    owner_user_id: item.owner_user_id ?? null,
    quantity_authorized: item.quantity_authorized ?? null,
    item_type: item.item_type ?? (item.is_serialized ? 'SI' : 'DI'),
    unit_of_issue: item.unit_of_issue ?? null,
    pack_size: item.pack_size ?? null,
    turned_in_at: item.turned_in_at ?? null,
    turn_in_origin_location_id: item.turn_in_origin_location_id ?? null,
    represents_location_id: item.represents_location_id ?? null,
    _sync_status: syncStatus,
    _sync_retry_count: 0,
    _last_sync_error: null,
    _last_sync_error_message: null,
  }
}

function localLocation(loc: PropertyLocation, syncStatus: SyncStatus = 'synced'): LocalPropertyLocation {
  return {
    ...loc,
    _sync_status: syncStatus,
    _sync_retry_count: 0,
    _last_sync_error: null,
    _last_sync_error_message: null,
  }
}

function localDiscrepancy(d: Discrepancy, syncStatus: SyncStatus = 'synced'): LocalDiscrepancy {
  return {
    ...d,
    _sync_status: syncStatus,
    _sync_retry_count: 0,
    _last_sync_error: null,
    _last_sync_error_message: null,
  }
}

function toEnvelope(row: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = { ...row }
  delete r._sync_status; delete r._sync_retry_count; delete r._last_sync_error; delete r._last_sync_error_message
  return r
}

function unlanded<T extends { originId?: string }>(row: T): T {
  const r = { ...row }
  delete r.originId
  return r
}

export async function stampPropertyOriginId(entity: PropertyEntity, id: string, originId: string): Promise<void> {
  if (entity !== 'zone' && entity !== 'item') return
  if (entity === 'zone' ? getZoneTombstones().has(id) : getItemTombstones().has(id)) return
  try {
    const db = await getDb()
    if (entity === 'zone') {
      const row = await db.get('propertyLocations', id)
      if (row && row.originId !== originId) await db.put('propertyLocations', { ...row, originId })
    } else {
      const row = await db.get('propertyItems', id)
      if (row && row.originId !== originId) await db.put('propertyItems', { ...row, originId })
    }
  } catch (e) {
    logger.warn('Failed to stamp property originId:', e)
  }
}

async function subjectAuditTargets(
  subjectType: 'item' | 'location' | 'user' | 'algorithm',
  subjectId: string,
  clinicId: string,
): Promise<string[]> {
  try {
    const db = await getDb()
    const row = subjectType === 'item'
      ? await db.get('propertyItems', subjectId)
      : subjectType === 'location'
        ? await db.get('propertyLocations', subjectId)
        : undefined
    const t = row?.target_clinic_ids
    return t && t.length > 0 ? Array.from(new Set([clinicId, ...t])) : [clinicId]
  } catch {
    return [clinicId]
  }
}

async function fanProperty(
  userId: string,
  action: 'c' | 'u' | 'd',
  entity: PropertyEntity,
  payload: PropertyEventPayload,
  holderIds: string[],
  authoringClinicId: string | null,
  fanToClinics?: string[],
): Promise<void> {
  let remainingTargets: string[] | undefined
  let queuedPayload = payload
  try {
    const r = await fanPropertyEvent(userId, action, entity, payload, fanToClinics)
    if (r && r.outcome.landed.length > 0) {
      if (action !== 'd') await stampPropertyOriginId(entity, payload.id, r.originId)
      if (r.outcome.failed.length === 0) return
      remainingTargets = r.outcome.failed
      queuedPayload = { ...payload, originId: r.originId }
    }
  } catch (e) {
    logger.warn('property fan-out failed, queuing for retry:', e)
  }
  await queuePendingPropertySend({
    key: `${entity}:${payload.id}`, entity, action, payload: queuedPayload,
    holderIds: holderIds.filter(Boolean), authoringClinicId,
    ...(remainingTargets && { remainingTargets }),
  }).catch(() => {})
}

export async function fetchClinicItems(clinicId: string): Promise<LocalPropertyItem[]> {
  return getLocalPropertyItems(clinicId)
}

export async function createItem(
  data: Omit<PropertyItem, 'id' | 'created_at' | 'updated_at' | 'signed_out_external' | 'owner_user_id' | 'quantity_authorized' | 'turned_in_at' | 'item_type' | 'unit_of_issue' | 'pack_size'>
    & { quantity_authorized?: number | null; item_type?: ItemType; unit_of_issue?: UnitOfIssue | null; pack_size?: number | null },
  userId: string,
): Promise<ServiceResult<{ item: LocalPropertyItem }>> {
  try {
    const now = new Date().toISOString()
    const holderIds = data.current_holder_id ? [data.current_holder_id] : []
    const targets = await resolvePropertyTargetClinics(data.clinic_id, holderIds)
    const originId = crypto.randomUUID()
    const slot = data.location_id ? lowestFreeSlot(await getAllLocalPropertyItems(), data.location_id) : null
    const item: PropertyItem = {
      ...data,
      signed_out_external: false,
      owner_user_id: null,
      quantity_authorized: data.quantity_authorized ?? null,
      item_type: data.item_type ?? 'CI',
      unit_of_issue: data.unit_of_issue ?? null,
      pack_size: data.pack_size ?? null,
      turned_in_at: null,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      target_clinic_ids: targets,
      originId,
      ...(slot != null ? { slot_index: slot, placed: 'auto' as const, layout_at: now } : {}),
    }

    const local = localItem(item)
    await saveLocalPropertyItem(unlanded(local))

    await fanProperty(userId, 'c', 'item', {
      id: item.id, clinic_id: item.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(item as unknown as Record<string, unknown>),
    }, holderIds, item.clinic_id)

    await emitAudit(
      {
        clinicId: item.clinic_id,
        actorId: userId,
        domain: 'property',
        eventType: 'item.created',
        subjectType: 'item',
        subjectId: item.id,
        occurredAt: now,
        targetClinicIds: targets,
        payload: {
          name: item.name,
          nsn: item.nsn,
          serial_number: item.serial_number,
          quantity: item.quantity,
          is_serialized: item.is_serialized,
          condition_code: item.condition_code,
          location_id: item.location_id,
          parent_item_id: item.parent_item_id,
        },
      },
      userId,
    )

    return succeed({ item: local })
  } catch (err) {
    return fail(String(err))
  }
}

export type CreateItemData = Parameters<typeof createItem>[0]

export async function createItemsBatch(
  dataList: CreateItemData[],
  userId: string,
): Promise<LocalPropertyItem[]> {
  if (dataList.length === 0) return []

  const now = new Date().toISOString()
  const created: LocalPropertyItem[] = []
  const events: PropertyBatchEvent[] = []
  const fallbacks: Array<{ originId: string; entity: 'item'; action: 'c'; payload: PropertyEventPayload; holderIds: string[]; authoringClinicId: string | null }> = []

  const slotPool = await getAllLocalPropertyItems() as Array<LocalPropertyItem | PropertyItem>
  for (const data of dataList) {
    const holderIds = data.current_holder_id ? [data.current_holder_id] : []
    const targets = await resolvePropertyTargetClinics(data.clinic_id, holderIds)
    const originId = crypto.randomUUID()
    const slot = data.location_id ? lowestFreeSlot(slotPool, data.location_id) : null
    const item: PropertyItem = {
      ...data,
      signed_out_external: false,
      owner_user_id: null,
      quantity_authorized: data.quantity_authorized ?? null,
      item_type: data.item_type ?? 'CI',
      unit_of_issue: data.unit_of_issue ?? null,
      pack_size: data.pack_size ?? null,
      turned_in_at: null,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      target_clinic_ids: targets,
      originId,
      ...(slot != null ? { slot_index: slot, placed: 'auto' as const, layout_at: now } : {}),
    }
    slotPool.push(item)

    const local = localItem(item)
    await saveLocalPropertyItem(unlanded(local))

    const payload: PropertyEventPayload = {
      id: item.id, clinic_id: item.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(item as unknown as Record<string, unknown>),
    }
    events.push({ action: 'c', entity: 'item', payload })
    fallbacks.push({ originId, entity: 'item', action: 'c', payload, holderIds: holderIds.filter(Boolean), authoringClinicId: item.clinic_id })

    await emitAudit(
      {
        clinicId: item.clinic_id,
        actorId: userId,
        domain: 'property',
        eventType: 'item.created',
        subjectType: 'item',
        subjectId: item.id,
        occurredAt: now,
        targetClinicIds: targets,
        payload: {
          name: item.name,
          nsn: item.nsn,
          serial_number: item.serial_number,
          quantity: item.quantity,
          is_serialized: item.is_serialized,
          condition_code: item.condition_code,
          location_id: item.location_id,
          parent_item_id: item.parent_item_id,
        },
      },
      userId,
    )

    created.push(local)
  }

  const failedByOrigin = new Map<string, string[]>()
  const sent = await sendPropertyEventsBatch(userId, events, failedByOrigin)
  for (const fb of fallbacks) {
    const failed = failedByOrigin.get(fb.originId)
    if (sent.has(fb.originId)) await stampPropertyOriginId(fb.entity, fb.payload.id, fb.originId)
    if (sent.has(fb.originId) && !failed?.length) continue
    await queuePendingPropertySend({
      key: `${fb.entity}:${fb.payload.id}`, entity: fb.entity, action: fb.action, payload: fb.payload,
      holderIds: fb.holderIds, authoringClinicId: fb.authoringClinicId,
      ...(sent.has(fb.originId) && failed && failed.length > 0 ? { remainingTargets: failed } : {}),
    }).catch(() => {})
  }

  return created
}

const AUDITED_EDIT_FIELDS: (keyof PropertyItem)[] = [
  'name', 'nomenclature', 'nsn', 'lin', 'serial_number',
  'condition_code', 'quantity', 'expiry_date', 'notes', 'parent_item_id', 'owner_user_id',
  'quantity_authorized', 'item_type', 'unit_of_issue', 'pack_size',
]

export async function updateItem(
  id: string,
  updates: Partial<PropertyItem>,
  userId: string,
  opts: { skipAudit?: boolean } = {},
): Promise<ServiceResult<{ item: LocalPropertyItem }>> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyItems', id)
    if (!existing) return fail('Item not found')

    if (updates.location_id !== undefined && updates.location_id !== existing.location_id) {
      const slot = updates.location_id ? lowestFreeSlot(await getAllLocalPropertyItems(), updates.location_id, id) : null
      updates = {
        pin_x_cm: null, pin_y_cm: null, slot_index: slot, placed: slot != null ? 'auto' : null,
        layout_at: nextLayoutAt(existing.layout_at),
        ...updates,
      }
    }

    const now = new Date().toISOString()

    const oldTargets = existing.target_clinic_ids ?? (existing.clinic_id ? [existing.clinic_id] : [])
    const oldOriginId = existing.originId ?? null
    const newHolder = updates.current_holder_id !== undefined ? updates.current_holder_id : existing.current_holder_id
    const holderIds = newHolder ? [newHolder] : []
    const newClinicId = updates.clinic_id !== undefined ? updates.clinic_id : existing.clinic_id
    const newTargets = await resolvePropertyTargetClinics(newClinicId, holderIds)
    const fanUnion = Array.from(new Set([...oldTargets, ...newTargets]))
    const newOriginId = crypto.randomUUID()

    const updated: LocalPropertyItem = {
      ...existing,
      ...updates,
      target_clinic_ids: newTargets,
      originId: newOriginId,
      updated_at: now,
      _sync_status: 'synced',
    }

    await saveLocalPropertyItem(unlanded(updated))

    if (oldOriginId) {
      for (const c of oldTargets) await deletePropertyVaultMessages([oldOriginId], c)
    }
    await fanProperty(userId, 'u', 'item', {
      id, clinic_id: newClinicId, target_clinic_ids: newTargets, originId: newOriginId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }, holderIds, newClinicId, fanUnion)

    if (!opts.skipAudit) {
      const movedLocation =
        updates.location_id !== undefined && updates.location_id !== existing.location_id
      const reassignedHolder =
        updates.current_holder_id !== undefined &&
        updates.current_holder_id !== existing.current_holder_id
      const changedFields = AUDITED_EDIT_FIELDS.filter(
        (f) => updates[f] !== undefined && updates[f] !== existing[f],
      )

      if (movedLocation) {
        await emitAudit(
          {
            clinicId: existing.clinic_id, actorId: userId, domain: 'property',
            eventType: 'item.moved', subjectType: 'item', subjectId: id, occurredAt: now,
            targetClinicIds: newTargets,
            payload: { from_location_id: existing.location_id, to_location_id: updates.location_id },
          },
          userId,
        )
      }
      if (reassignedHolder) {
        await emitAudit(
          {
            clinicId: existing.clinic_id, actorId: userId, domain: 'property',
            eventType: 'item.assigned', subjectType: 'item', subjectId: id, occurredAt: now,
            targetClinicIds: newTargets,
            payload: { from_holder_id: existing.current_holder_id, to_holder_id: updates.current_holder_id },
          },
          userId,
        )
      }
      if (changedFields.length > 0) {
        const changes: Record<string, { from: unknown; to: unknown }> = {}
        for (const f of changedFields) changes[f] = { from: existing[f] ?? null, to: updates[f] ?? null }
        await emitAudit(
          {
            clinicId: existing.clinic_id, actorId: userId, domain: 'property',
            eventType: 'item.edited', subjectType: 'item', subjectId: id, occurredAt: now,
            targetClinicIds: newTargets,
            payload: { changed: changedFields, changes },
          },
          userId,
        )
      }
    }

    return succeed({ item: updated })
  } catch (err) {
    return fail(String(err))
  }
}

export type PropertyFaultSubject = 'item' | 'location'

export interface PmcsDoc {
  path: string
  key: string
  store?: 'r2'
  mime?: string
  name?: string
}

export interface PmcsReadings {
  mileage?: number
  fuelLevel?: number
  operator?: string
  mechanic?: string
  doc?: PmcsDoc
  faultsOpened?: PmcsFaultOpened[]
  faultsCorrected?: PmcsFaultCorrected[]
}

export interface DispatchOpenInput {
  exp_date: string
  doc?: PmcsDoc
  note?: string
  odo_out?: number
  operator?: string
  tc?: string
}

export interface DispatchCloseInput {
  dispatches: string
  returned_at: string
  doc?: PmcsDoc
  note?: string
  odo_in?: number
}

export async function recordPmcs(
  subjectType: PropertyFaultSubject,
  subjectId: string,
  clinicId: string,
  userId: string,
  readings?: PmcsReadings,
): Promise<ServiceResult> {
  try {
    const payload: PmcsReadings = {}
    if (readings?.mileage != null) payload.mileage = readings.mileage
    if (readings?.fuelLevel != null) payload.fuelLevel = readings.fuelLevel
    if (readings?.operator) payload.operator = readings.operator
    if (readings?.mechanic) payload.mechanic = readings.mechanic
    if (readings?.doc) payload.doc = readings.doc
    if (readings?.faultsOpened?.length) payload.faultsOpened = readings.faultsOpened
    if (readings?.faultsCorrected?.length) payload.faultsCorrected = readings.faultsCorrected
    const hasContent = Object.keys(payload).length > 0

    const event = await emitAudit(
      {
        clinicId, actorId: userId, domain: 'property',
        eventType: 'pmcs.clear', subjectType, subjectId,
        targetClinicIds: await subjectAuditTargets(subjectType, subjectId, clinicId),
        payload: hasContent ? (payload as unknown as Record<string, unknown>) : null,
      },
      userId,
    )
    if (!event) return fail('Could not record PMCS')

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function editPmcsEntry(
  eventId: string,
  payload: Record<string, unknown>,
  userId: string,
): Promise<ServiceResult> {
  try {
    const row = await updateAuditEvent(eventId, payload, userId)
    if (!row) return fail('Could not edit entry')
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function deletePmcsEntry(eventId: string, userId: string): Promise<ServiceResult> {
  try {
    const ok = await deleteAuditEvent(eventId, userId)
    if (!ok) return fail('Could not delete entry')
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function openDispatch(
  subjectId: string,
  clinicId: string,
  userId: string,
  input: DispatchOpenInput,
): Promise<ServiceResult<{ dispatchId: string }>> {
  try {
    const payload: Record<string, unknown> = { exp_date: input.exp_date }
    if (input.doc) payload.doc = input.doc
    if (input.note) payload.note = input.note
    if (input.odo_out != null) payload.odo_out = input.odo_out
    if (input.operator) payload.operator = input.operator
    if (input.tc) payload.tc = input.tc

    const event = await emitAudit(
      {
        clinicId, actorId: userId, domain: 'property',
        eventType: 'dispatch.opened', subjectType: 'location', subjectId,
        targetClinicIds: await subjectAuditTargets('location', subjectId, clinicId),
        payload,
      },
      userId,
    )
    if (!event) return fail('Could not open dispatch')

    return succeed({ dispatchId: event.id })
  } catch (err) {
    return fail(String(err))
  }
}

export async function closeDispatch(
  subjectId: string,
  clinicId: string,
  userId: string,
  input: DispatchCloseInput,
): Promise<ServiceResult> {
  try {
    const payload: Record<string, unknown> = {
      dispatches: input.dispatches,
      returned_at: input.returned_at,
    }
    if (input.doc) payload.doc = input.doc
    if (input.note) payload.note = input.note
    if (input.odo_in != null) payload.odo_in = input.odo_in

    const event = await emitAudit(
      {
        clinicId, actorId: userId, domain: 'property',
        eventType: 'dispatch.closed', subjectType: 'location', subjectId,
        targetClinicIds: await subjectAuditTargets('location', subjectId, clinicId),
        payload,
      },
      userId,
    )
    if (!event) return fail('Could not close dispatch')

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function deleteItem(
  id: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyItems', id)
    const clinicId = existing?.clinic_id ?? null
    const targets = existing?.target_clinic_ids ?? (clinicId ? [clinicId] : [])

    getItemTombstones().add(id)
    addItemTombstone(id).catch(() => {})

    await deleteLocalPropertyItem(id)

    if (existing?.photo_ref?.k) void deleteAttachments([existing.photo_ref.k])

    const originId = crypto.randomUUID()
    await fanProperty(userId, 'd', 'item', {
      id, clinic_id: clinicId ?? undefined, target_clinic_ids: targets, originId, data: { id },
    }, [], clinicId)

    await deleteAuditEventsBySubject(id, userId, { clinicId: clinicId ?? undefined })

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function fetchItemsByHolder(holderId: string): Promise<LocalPropertyItem[]> {
  return getLocalPropertyItemsByHolder(holderId)
}

export async function fetchSubItems(parentId: string): Promise<LocalPropertyItem[]> {
  return getLocalPropertySubItems(parentId)
}

export async function fetchClinicLocations(clinicId: string): Promise<LocalPropertyLocation[]> {
  return getLocalPropertyLocations(clinicId)
}

export async function createLocation(
  data: Omit<PropertyLocation, 'id' | 'created_at' | 'updated_at'>,
  userId: string,
): Promise<ServiceResult<{ location: LocalPropertyLocation }>> {
  try {
    const now = new Date().toISOString()
    const originId = crypto.randomUUID()
    const holderIds = data.holder_user_id ? [data.holder_user_id] : []
    const targets = data.holder_user_id
      ? await resolvePropertyTargetClinics(data.clinic_id, holderIds)
      : (data.clinic_id ? [data.clinic_id] : [])
    const location: PropertyLocation = {
      ...data,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      target_clinic_ids: targets,
      originId,
    }
    if (location.px_cm == null && !isRootLocation(location) && !isReservedZone(location)) {
      const siblings = (await getLocalPropertyLocations(location.clinic_id)).filter((l) => !getZoneTombstones().has(l.id))
      const root = findRoot(siblings, location.clinic_id)
      const g = placeUnplacedLocations([...siblings, location], root?.id ?? null).get(location.id)
      if (g) Object.assign(location, g, { placed: 'auto', layout_at: now })
    }

    const local = localLocation(location)
    await saveLocalPropertyLocation(unlanded(local))

    await fanProperty(userId, 'c', 'zone', {
      id: location.id, clinic_id: location.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(location as unknown as Record<string, unknown>),
    }, holderIds, location.clinic_id)

    return succeed({ location: local })
  } catch (err) {
    return fail(String(err))
  }
}

async function rehomeOnCanvasChange(
  id: string,
  existing: LocalPropertyLocation,
  updates: Partial<PropertyLocation>,
): Promise<Partial<LocalPropertyLocation>> {
  if (updates.parent_id === undefined) return {}
  const next = { ...existing, ...updates }
  if (isRootLocation(next) || isReservedZone(next)) return {}
  const pool = (await getLocalPropertyLocations(existing.clinic_id)).filter((l) => !getZoneTombstones().has(l.id))
  const rootId = findRoot(pool, existing.clinic_id)?.id ?? null
  if (canvasIdOf(existing, rootId) === canvasIdOf(next, rootId)) return {}
  const moved = pool.map((l) => (l.id === id ? ({ ...l, ...updates } as LocalPropertyLocation) : l))
  const g = rehomeGeometry(id, moved, rootId)
  if (!g) return {}
  const patch: Partial<LocalPropertyLocation> = { ...g, placed: 'auto', layout_at: nextLayoutAt(existing.layout_at) }
  if (next.kind === 'level') {
    patch.shape = null
    patch.ordinal = nextLevelOrdinal(pool, next.parent_id ?? '', id)
  }
  return patch
}

export async function updateLocation(
  id: string,
  updates: Partial<PropertyLocation>,
  userId: string,
): Promise<ServiceResult> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyLocations', id)
    if (!existing) return fail('Location not found')

    const now = new Date().toISOString()
    const oldTargets = existing.target_clinic_ids ?? (existing.clinic_id ? [existing.clinic_id] : [])
    const oldOriginId = existing.originId ?? null
    const newHolder = updates.holder_user_id !== undefined ? updates.holder_user_id : existing.holder_user_id
    const newClinicId = updates.clinic_id !== undefined ? updates.clinic_id : existing.clinic_id
    const holderIds = newHolder ? [newHolder] : []
    const newTargets = newHolder
      ? await resolvePropertyTargetClinics(newClinicId, holderIds)
      : (newClinicId ? [newClinicId] : [])
    const fanUnion = Array.from(new Set([...oldTargets, ...newTargets]))
    const newOriginId = crypto.randomUUID()
    const rehomed = await rehomeOnCanvasChange(id, existing, updates)
    const updated: LocalPropertyLocation = {
      ...existing,
      ...updates,
      ...rehomed,
      target_clinic_ids: newTargets,
      originId: newOriginId,
      updated_at: now,
      _sync_status: 'synced',
    }

    await saveLocalPropertyLocation(unlanded(updated))

    if (oldOriginId) {
      for (const c of oldTargets) await deletePropertyVaultMessages([oldOriginId], c)
    }
    await fanProperty(userId, 'u', 'zone', {
      id, clinic_id: newClinicId, target_clinic_ids: newTargets, originId: newOriginId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }, holderIds, newClinicId, fanUnion)

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function deleteLocation(
  id: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyLocations', id)
    const clinicId = existing?.clinic_id ?? null
    const targets = existing?.target_clinic_ids ?? (clinicId ? [clinicId] : [])

    getZoneTombstones().add(id)
    addZoneTombstone(id).catch(() => {})

    await deleteLocalPropertyLocation(id)

    if (existing?.photo_ref?.k) void deleteAttachments([existing.photo_ref.k])

    const originId = crypto.randomUUID()
    await fanProperty(userId, 'd', 'zone', {
      id, clinic_id: clinicId ?? undefined, target_clinic_ids: targets, originId, data: { id },
    }, [], clinicId)

    await deleteAuditEventsBySubject(id, userId, { clinicId: clinicId ?? undefined })

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function cascadeDeleteLocation(
  locationId: string,
  userId: string,
  clinicId: string,
): Promise<ServiceResult> {
  try {
    const allLocations = await getLocalPropertyLocations(clinicId)

    const toDelete = new Set<string>([locationId])
    let changed = true
    while (changed) {
      changed = false
      for (const loc of allLocations) {
        if (loc.parent_id && toDelete.has(loc.parent_id) && !toDelete.has(loc.id)) {
          toDelete.add(loc.id)
          changed = true
        }
      }
    }

    const rootLoc = allLocations.find((l) => l.id === locationId)
    const reassignParentId = rootLoc?.parent_id ?? null

    const items = await getLocalPropertyItems(clinicId)
    for (const item of items) {
      if (item.location_id && toDelete.has(item.location_id)) {
        const now = new Date().toISOString()
        const targets = item.target_clinic_ids ?? (item.clinic_id ? [item.clinic_id] : [])
        const oldOriginId = item.originId ?? null
        const newOriginId = crypto.randomUUID()
        const reassigned: LocalPropertyItem = {
          ...item,
          location_id: reassignParentId,
          target_clinic_ids: targets,
          originId: newOriginId,
          updated_at: now,
          _sync_status: 'synced',
        }
        await saveLocalPropertyItem(unlanded(reassigned))
        if (oldOriginId) { for (const c of targets) await deletePropertyVaultMessages([oldOriginId], c) }
        await fanProperty(userId, 'u', 'item', {
          id: item.id, clinic_id: item.clinic_id, target_clinic_ids: targets, originId: newOriginId,
          data: toEnvelope(reassigned as unknown as Record<string, unknown>),
        }, item.current_holder_id ? [item.current_holder_id] : [], item.clinic_id)
      }
    }

    const locById = new Map(allLocations.map(l => [l.id, l]))
    for (const locId of toDelete) {
      const loc = locById.get(locId)
      const targets = loc?.target_clinic_ids ?? (clinicId ? [clinicId] : [])
      getZoneTombstones().add(locId)
      addZoneTombstone(locId).catch(() => {})
      await deleteLocalPropertyLocation(locId)
      const originId = crypto.randomUUID()
      await fanProperty(userId, 'd', 'zone', {
        id: locId, clinic_id: loc?.clinic_id ?? clinicId ?? undefined, target_clinic_ids: targets, originId, data: { id: locId },
      }, [], loc?.clinic_id ?? clinicId)
      await deleteAuditEventsBySubject(locId, userId, { clinicId: loc?.clinic_id ?? clinicId })
    }

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

function collectSubtreeLocationIds(rootId: string, locs: LocalPropertyLocation[]): Set<string> {
  const ids = new Set<string>([rootId])
  let changed = true
  while (changed) {
    changed = false
    for (const l of locs) {
      if (l.parent_id && ids.has(l.parent_id) && !ids.has(l.id)) { ids.add(l.id); changed = true }
    }
  }
  return ids
}

async function strandClusterItemsUnder(
  zoneRootId: string,
  clinicId: string,
  userId: string,
  locs: LocalPropertyLocation[],
): Promise<void> {
  const subtree = collectSubtreeLocationIds(zoneRootId, locs)
  const strandTo = locs.find(l => l.id === zoneRootId)?.parent_id ?? null
  const items = await getLocalPropertyItems(clinicId)
  for (const item of items) {
    if (item.location_id && subtree.has(item.location_id) && (item.owner_user_id ?? null) === null) {
      await updateItem(item.id, { location_id: strandTo }, userId)
    }
  }
}

async function rehomeMemberZone(
  zone: LocalPropertyLocation,
  newClinicId: string,
  newRootId: string,
  userId: string,
): Promise<void> {
  const oldClinicId = zone.clinic_id
  const oldLocs = await getLocalPropertyLocations(oldClinicId)
  const subtree = collectSubtreeLocationIds(zone.id, oldLocs)
  const items = await getLocalPropertyItems(oldClinicId)

  const strandTo = zone.parent_id ?? null
  for (const item of items) {
    if (item.location_id && subtree.has(item.location_id) && (item.owner_user_id ?? null) === null) {
      await updateItem(item.id, { location_id: strandTo }, userId)
    }
  }
  await updateLocation(zone.id, { clinic_id: newClinicId, parent_id: newRootId }, userId)
  for (const id of subtree) {
    if (id !== zone.id) await updateLocation(id, { clinic_id: newClinicId }, userId)
  }
  for (const item of items) {
    if (item.owner_user_id !== userId) continue
    const locTravels = item.location_id != null && subtree.has(item.location_id)
    await updateItem(
      item.id,
      locTravels ? { clinic_id: newClinicId } : { clinic_id: newClinicId, location_id: null },
      userId,
      { skipAudit: true },
    )
  }
}

async function hydrateOwnPortableProperty(
  userId: string,
  currentClinicId: string,
): Promise<LocalPropertyLocation[]> {
  try {
    const tomb = getZoneTombstones()
    const out = (await getAllLocalPropertyLocations())
      .filter(l => l.holder_user_id === userId && l.clinic_id !== currentClinicId && !tomb.has(l.id))
    out.sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
    return out
  } catch (err) {
    logger.warn('Portable-property adopt failed:', err)
    return []
  }
}

export async function ensureMemberLocations(
  clinicId: string,
  userId: string,
  members: import('../Types/PropertyTypes').HolderInfo[],
  rootLocationId: string,
): Promise<void> {
  const allLocs = await getLocalPropertyLocations(clinicId)
  const memberLocMap = new Map<string, LocalPropertyLocation>()
  for (const loc of allLocs) {
    if (loc.holder_user_id) memberLocMap.set(loc.holder_user_id, loc)
  }

  const byHolder = new Map<string, LocalPropertyLocation[]>()
  for (const loc of allLocs) {
    if (!loc.holder_user_id) continue
    const arr = byHolder.get(loc.holder_user_id) ?? []
    arr.push(loc)
    byHolder.set(loc.holder_user_id, arr)
  }
  const dupHolders = [...byHolder].filter(([, zs]) => zs.length > 1)
  if (dupHolders.length > 0) {
    const clinicItems = await getLocalPropertyItems(clinicId)
    for (const [holderId, zones] of dupHolders) {
      const sorted = [...zones].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
      const keep = sorted[0]
      for (const z of sorted.slice(1)) {
        const subtree = collectSubtreeLocationIds(z.id, allLocs)
        const hasChildZone = allLocs.some(l => l.id !== z.id && subtree.has(l.id))
        const hasItems = clinicItems.some(i => i.location_id && subtree.has(i.location_id))
        if (!hasChildZone && !hasItems) await cascadeDeleteLocation(z.id, userId, clinicId)
      }
      memberLocMap.set(holderId, keep)
    }
  }

  if (members.length > 0) {
    const memberIds = new Set(members.map(m => m.id))
    for (const [holderId, loc] of memberLocMap) {
      if (!memberIds.has(holderId) && loc.clinic_id === clinicId) {
        await strandClusterItemsUnder(loc.id, clinicId, userId, allLocs)
        await clearLocationPlacement(loc.id, userId)
      }
    }
  }

  const liveLocIds = new Set(allLocs.map(l => l.id))
  for (const item of await getLocalPropertyItems(clinicId)) {
    if (item.location_id && !liveLocIds.has(item.location_id) && (item.owner_user_id ?? null) === null) {
      await updateItem(item.id, { location_id: rootLocationId }, userId)
    }
  }

  const desiredTiles: { id: string; name: string }[] = []

  for (const member of members) {
    const existing = memberLocMap.get(member.id)
    if (existing) {
      if (member.id === userId && isOnline()) {
        const sub = collectSubtreeLocationIds(existing.id, allLocs)
        const clinicItems = await getLocalPropertyItems(clinicId)
        const hasChild = allLocs.some(l => l.id !== existing.id && sub.has(l.id))
        const hasItems = clinicItems.some(i => i.location_id && sub.has(i.location_id))
        if (!hasChild && !hasItems) {
          const older = (await hydrateOwnPortableProperty(userId, clinicId)).find(
            l => !l.deleted_at && l.clinic_id !== clinicId
              && (l.created_at ?? '') < (existing.created_at ?? ''),
          )
          if (older) {
            await rehomeMemberZone(older, clinicId, rootLocationId, userId)
            await cascadeDeleteLocation(existing.id, userId, clinicId)
            desiredTiles.push({ id: older.id, name: member.displayName })
            continue
          }
        }
      }
      if (existing.name !== member.displayName) {
        await updateLocation(existing.id, { name: member.displayName }, userId)
      }
      desiredTiles.push({ id: existing.id, name: member.displayName })
      continue
    }
    if (member.id === userId) {
      let mine = (await getAllLocalPropertyLocations()).find(
        l => l.holder_user_id === userId && l.clinic_id !== clinicId && !l.deleted_at,
      )
      if (!mine) {
        const hydrated = await hydrateOwnPortableProperty(userId, clinicId)
        mine = hydrated.find(l => !l.deleted_at && l.clinic_id !== clinicId)
      }
      if (mine) {
        await rehomeMemberZone(mine, clinicId, rootLocationId, userId)
        desiredTiles.push({ id: mine.id, name: member.displayName })
        continue
      }
    }
    const result = await createLocation(
      {
        clinic_id: clinicId,
        parent_id: rootLocationId,
        name: member.displayName,
        photo_data: null,
        holder_user_id: member.id,
        created_by: userId,
      },
      userId,
    )
    if (result.success) {
      desiredTiles.push({ id: result.location.id, name: member.displayName })
    }
  }

  const existingTags = await fetchLocationTags(rootLocationId)
  const taggedTargets = new Set(
    existingTags.filter(t => t.target_type === 'location').map(t => t.target_id),
  )
  const missingTiles = desiredTiles.filter(z => !taggedTargets.has(z.id))
  if (missingTiles.length === 0) return

  const reservedIds = new Set(
    allLocs.filter(l => l.holder_user_id != null || l.is_turn_in_zone).map(l => l.id),
  )
  const reservedTagCount = existingTags.filter(
    t => t.target_type === 'location' && reservedIds.has(t.target_id),
  ).length
  const additionalTags = missingTiles.map(({ id: locId, name }, i) => {
    const tile = computeReservedBandTile(reservedTagCount + i)
    return {
      id: crypto.randomUUID(),
      location_id: rootLocationId,
      target_type: 'location' as const,
      target_id: locId,
      ...tile,
      label: name,
    }
  })
  await upsertLocationTags(rootLocationId, [...existingTags, ...additionalTags])
}

export async function healLegacyDefaultZone(
  clinicId: string,
  userId: string,
): Promise<void> {
  const allLocs = await getLocalPropertyLocations(clinicId)
  const existingDefault = allLocs.find(l => l.is_default_zone)
  if (!existingDefault) return
  if ((existingDefault.parent_id ?? null) !== null) {
    await updateLocation(existingDefault.id, { parent_id: null }, userId)
  }
}

export async function ensureTurnInZone(clinicId: string, userId: string): Promise<string | null> {
  const allLocs = await getLocalPropertyLocations(clinicId)
  const existing = allLocs.find(l => l.is_turn_in_zone)
  if (existing) {
    if ((existing.parent_id ?? null) !== null) {
      await updateLocation(existing.id, { parent_id: null }, userId)
    }
    return existing.id
  }
  const result = await createLocation(
    {
      clinic_id: clinicId,
      parent_id: null,
      name: TURN_IN_ZONE_NAME,
      photo_data: null,
      holder_user_id: null,
      is_turn_in_zone: true,
      created_by: userId,
    },
    userId,
  )
  return result.success ? result.location.id : null
}

async function syncTurnInZoneTag(clinicId: string, _userId: string): Promise<void> {
  const locs = await getLocalPropertyLocations(clinicId)
  const zone = locs.find(l => l.is_turn_in_zone)
  if (!zone) return
  const root = locs.find(l => l.name === ROOT_LOCATION_NAME && (l.parent_id ?? null) === null)
  if (!root) return
  const items = await getLocalPropertyItems(clinicId)
  const populated = items.some(i => i.location_id === zone.id && !i.deleted_at && !i.turned_in_at)
  const tags = await fetchLocationTags(root.id)
  const hasTag = tags.some(t => t.target_type === 'location' && t.target_id === zone.id)
  if (populated && !hasTag) {
    const reservedIds = new Set(
      locs.filter(l => l.holder_user_id != null || l.is_turn_in_zone).map(l => l.id),
    )
    const bandIndex = tags.filter(
      t => t.target_type === 'location' && reservedIds.has(t.target_id),
    ).length
    const tile = computeReservedBandTile(bandIndex)
    await upsertLocationTags(root.id, [
      ...tags,
      {
        id: crypto.randomUUID(),
        location_id: root.id,
        target_type: 'location' as const,
        target_id: zone.id,
        ...tile,
        label: TURN_IN_ZONE_NAME,
      },
    ])
  } else if (!populated && hasTag) {
    await upsertLocationTags(root.id, tags.filter(t => !(t.target_type === 'location' && t.target_id === zone.id)))
  }
}

export async function healReservedZonePlacement(
  clinicId: string,
  _userId: string,
  rootLocationId: string,
): Promise<void> {
  const allLocs = await getLocalPropertyLocations(clinicId)
  const reservedIds = new Set(
    allLocs.filter(l => l.holder_user_id != null || l.is_turn_in_zone).map(l => l.id),
  )
  if (reservedIds.size === 0) return

  const existingTags = await fetchLocationTags(rootLocationId)
  const reservedTags = existingTags.filter(
    t => t.target_type === 'location' && reservedIds.has(t.target_id),
  )
  if (reservedTags.length === 0) return

  const sorted = [...reservedTags].sort((a, b) =>
    a.target_id < b.target_id ? -1 : a.target_id > b.target_id ? 1 : 0,
  )

  const tileByTagId = new Map<string, ReturnType<typeof computeReservedBandTile>>()
  let needsWrite = false
  sorted.forEach((tag, i) => {
    const tile = computeReservedBandTile(i)
    tileByTagId.set(tag.id, tile)
    if (tag.x !== tile.x || tag.y !== tile.y) needsWrite = true
  })
  if (!needsWrite) return

  const nextTags = existingTags.map(t => {
    const tile = tileByTagId.get(t.id)
    return tile ? { ...t, ...tile } : t
  })
  await upsertLocationTags(rootLocationId, nextTags)
}

export async function createLevel(
  clinicId: string,
  userId: string,
  parentId: string,
  name: string,
  ordinal: number,
): Promise<ServiceResult<{ location: LocalPropertyLocation }>> {
  const result = await createLocation(
    {
      clinic_id: clinicId,
      parent_id: parentId,
      name,
      photo_data: null,
      holder_user_id: null,
      kind: 'level',
      ordinal,
      created_by: userId,
    },
    userId,
  )
  if (!result.success) return result

  const container = (await getLocalPropertyLocations(clinicId)).find((l) => l.id === parentId)
  const ownTag = container?.parent_id
    ? (await fetchLocationTags(container.parent_id)).find((t) => t.target_id === parentId)
    : undefined
  const existingTags = await fetchLocationTags(parentId)
  await upsertLocationTags(parentId, [
    ...existingTags,
    {
      id: crypto.randomUUID(),
      location_id: parentId,
      target_type: 'location' as const,
      target_id: result.location.id,
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      label: name,
      rects: ownTag?.rects ?? null,
    },
  ])

  return result
}

import { ROOT_LOCATION_NAME, TURN_IN_ZONE_NAME } from '../Types/PropertyTypes'

export async function ensureRootLocation(
  clinicId: string,
  userId: string,
): Promise<LocalPropertyLocation> {
  const locals = await getLocalPropertyLocations(clinicId)
  const localRoot = locals.find((l) => l.name === ROOT_LOCATION_NAME && l.parent_id === null)
  if (localRoot) return localRoot

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await createLocation(
      { clinic_id: clinicId, parent_id: null, name: ROOT_LOCATION_NAME, photo_data: null, holder_user_id: null, created_by: userId },
      userId,
    )
    if (result.success) return result.location
    if (attempt === 0) {
      logger.warn('Root location creation failed, retrying:', result.error)
      await new Promise((r) => setTimeout(r, 300))
    }
  }
  throw new Error('Failed to create root location after 2 attempts')
}

export async function fetchLocationTags(locationId: string): Promise<LocationTag[]> {
  return getLocalLocationTags(locationId)
}

export async function fetchLocationTagsBatch(locationIds: string[]): Promise<Map<string, LocationTag[]>> {
  return getLocalLocationTagsBatch(locationIds)
}

export async function fetchAllLocationTags(_clinicId: string, locations: { id: string }[]): Promise<Map<string, LocationTag[]>> {
  return getLocalLocationTagsBatch(locations.map((l) => l.id))
}

export async function upsertLocationTags(
  locationId: string,
  tags: (Omit<LocationTag, 'id'> & { id?: string })[],
  opts: { clearable?: Iterable<string> } = {},
): Promise<ServiceResult<{ tags: LocationTag[] }>> {
  try {
    const full: LocationTag[] = tags.map((t) => ({
      ...t,
      id: t.id || geometryTagId(t.target_id),
      location_id: locationId,
    }))
    const diff = await diffCanvasLayout(locationId, full, {
      clearable: opts.clearable === undefined ? null : new Set(opts.clearable),
    })
    const userId = useAuthStore.getState().user?.id ?? null
    if (userId) await writeLayoutBatch(diff, userId)
    else await applyCanvasLayoutLocally(diff)
    return succeed({ tags: await getLocalLocationTags(locationId) })
  } catch (err) {
    return fail(String(err))
  }
}

async function writeLayoutBatch(
  diff: { locations: Map<string, Partial<LocalPropertyLocation>>; items: Map<string, Partial<LocalPropertyItem>> },
  userId: string,
): Promise<void> {
  if (diff.locations.size === 0 && diff.items.size === 0) return
  const db = await getDb()
  const now = new Date().toISOString()
  const events: PropertyBatchEvent[] = []
  const fallbacks: Array<{ originId: string; entity: 'zone' | 'item'; payload: PropertyEventPayload; holderIds: string[]; authoringClinicId: string | null }> = []
  const retract = new Map<string, string[]>()
  const addRetract = (oldOriginId: string | null | undefined, targets: string[]) => {
    if (!oldOriginId) return
    for (const c of targets) {
      const list = retract.get(c)
      if (list) list.push(oldOriginId)
      else retract.set(c, [oldOriginId])
    }
  }

  for (const [id, patch] of diff.locations) {
    const existing = await db.get('propertyLocations', id)
    if (!existing) continue
    const targets = existing.target_clinic_ids ?? (existing.clinic_id ? [existing.clinic_id] : [])
    const originId = crypto.randomUUID()
    const updated: LocalPropertyLocation = { ...existing, ...patch, originId, updated_at: now, _sync_status: 'synced' }
    await saveLocalPropertyLocation(unlanded(updated))
    const payload: PropertyEventPayload = {
      id, clinic_id: existing.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }
    events.push({ action: 'u', entity: 'zone', payload })
    fallbacks.push({ originId, entity: 'zone', payload, holderIds: existing.holder_user_id ? [existing.holder_user_id] : [], authoringClinicId: existing.clinic_id })
    addRetract(existing.originId, targets)
  }

  for (const [id, patch] of diff.items) {
    const existing = await db.get('propertyItems', id)
    if (!existing) continue
    const targets = existing.target_clinic_ids ?? (existing.clinic_id ? [existing.clinic_id] : [])
    const originId = crypto.randomUUID()
    const updated: LocalPropertyItem = { ...existing, ...patch, originId, updated_at: now, _sync_status: 'synced' }
    await saveLocalPropertyItem(unlanded(updated))
    const payload: PropertyEventPayload = {
      id, clinic_id: existing.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }
    events.push({ action: 'u', entity: 'item', payload })
    fallbacks.push({ originId, entity: 'item', payload, holderIds: existing.current_holder_id ? [existing.current_holder_id] : [], authoringClinicId: existing.clinic_id })
    addRetract(existing.originId, targets)
  }

  const failedByOrigin = new Map<string, string[]>()
  const sent = await sendPropertyEventsBatch(userId, events, failedByOrigin)
  for (const fb of fallbacks) {
    const failed = failedByOrigin.get(fb.originId)
    if (sent.has(fb.originId)) await stampPropertyOriginId(fb.entity, fb.payload.id, fb.originId)
    if (sent.has(fb.originId) && !failed?.length) continue
    await queuePendingPropertySend({
      key: `${fb.entity}:${fb.payload.id}`, entity: fb.entity, action: 'u', payload: fb.payload,
      holderIds: fb.holderIds.filter(Boolean), authoringClinicId: fb.authoringClinicId,
      ...(sent.has(fb.originId) && failed && failed.length > 0 ? { remainingTargets: failed } : {}),
    }).catch(() => {})
  }
  for (const [clinicId, originIds] of retract) await deletePropertyVaultMessages(originIds, clinicId)

  invalidate('properties')
}

export async function clearLocationPlacement(locationId: string, userId: string): Promise<void> {
  const existing = await (await getDb()).get('propertyLocations', locationId)
  if (!existing || existing.px_cm == null) return
  await writeLayoutBatch({
    locations: new Map([[locationId, {
      px_cm: null, py_cm: null, w_cm: null, d_cm: null, shape: null, placed: null, layout_at: nextLayoutAt(existing.layout_at),
    }]]),
    items: new Map(),
  }, userId)
}

export async function persistOwnUnplacedZones(clinicId: string, userId: string): Promise<number> {
  const locs = (await getLocalPropertyLocations(clinicId)).filter((l) => !getZoneTombstones().has(l.id))
  const root = findRoot(locs, clinicId)
  if (!root) return 0
  const placements = placeUnplacedLocations(locs, root.id)
  const byId = new Map(locs.map((l) => [l.id, l]))
  const own = new Map<string, Partial<LocalPropertyLocation>>()
  for (const [id, g] of placements) {
    const loc = byId.get(id)
    if (!loc || loc.created_by !== userId) continue
    own.set(id, { ...g, placed: 'auto', layout_at: nextLayoutAt(loc.layout_at) })
  }
  await writeLayoutBatch({ locations: own, items: new Map() }, userId)
  return own.size
}

export async function recordLedgerEntry(
  entry: Omit<CustodyLedgerEntry, 'id' | 'recorded_at'>,
  userId: string,
): Promise<ServiceResult<{ entry: CustodyLedgerEntry }>> {
  try {
    const now = new Date().toISOString()
    const holderIds = [entry.to_holder_id, entry.from_holder_id].filter((h): h is string => !!h)
    const targets = await resolvePropertyTargetClinics(entry.clinic_id, holderIds)
    const originId = crypto.randomUUID()
    const ledgerEntry: CustodyLedgerEntry = {
      ...entry,
      id: crypto.randomUUID(),
      recorded_at: now,
      target_clinic_ids: targets,
      originId,
    }

    await saveLocalCustodyEntry({
      ...ledgerEntry,
      _sync_status: 'synced', _sync_retry_count: 0, _last_sync_error: null, _last_sync_error_message: null,
    })

    await fanProperty(userId, 'c', 'custody', {
      id: ledgerEntry.id, clinic_id: ledgerEntry.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(ledgerEntry as unknown as Record<string, unknown>),
    }, holderIds, ledgerEntry.clinic_id)

    await emitAudit(
      {
        clinicId: ledgerEntry.clinic_id,
        actorId: userId,
        domain: 'property',
        eventType: 'item.transferred',
        subjectType: 'item',
        subjectId: ledgerEntry.item_id,
        occurredAt: now,
        targetClinicIds: targets,
        payload: {
          action: ledgerEntry.action,
          quantity_delta: ledgerEntry.quantity_delta ?? null,
          condition_code: ledgerEntry.condition_code,
          from_holder_id: ledgerEntry.from_holder_id,
          to_holder_id: ledgerEntry.to_holder_id,
          sub_item_check: ledgerEntry.sub_item_check,
          notes: ledgerEntry.notes,
        },
      },
      userId,
    )

    return succeed({ entry: ledgerEntry })
  } catch (err) {
    return fail(String(err))
  }
}

const byRecordedDesc = (a: CustodyLedgerEntry, b: CustodyLedgerEntry) =>
  b.recorded_at.localeCompare(a.recorded_at)

export async function fetchItemLedger(itemId: string): Promise<CustodyLedgerEntry[]> {
  return (await getLocalCustodyByItem(itemId)).sort(byRecordedDesc)
}

export async function fetchClinicLedger(clinicId: string): Promise<CustodyLedgerEntry[]> {
  return (await getLocalCustodyByClinic(clinicId)).sort(byRecordedDesc)
}

export async function fetchHolderDiscrepancies(holderId: string): Promise<LocalDiscrepancy[]> {
  return getLocalDiscrepancies(holderId)
}

export async function createDiscrepancy(
  data: Omit<Discrepancy, 'id' | 'created_at' | 'status' | 'rectified_at' | 'rectified_by' | 'rectify_method' | 'rectify_notes'>,
  userId: string,
): Promise<ServiceResult<{ discrepancy: LocalDiscrepancy }>> {
  try {
    const now = new Date().toISOString()
    const originId = crypto.randomUUID()
    const disc: Discrepancy = {
      ...data,
      id: crypto.randomUUID(),
      status: 'open',
      rectified_at: null,
      rectified_by: null,
      rectify_method: null,
      rectify_notes: null,
      created_at: now,
      originId,
    }

    const local = localDiscrepancy(disc)
    await saveLocalDiscrepancy(local)

    const db = await getDb()
    const parentItem = await db.get('propertyItems', disc.item_id)
    const clinicId = parentItem?.clinic_id ?? null
    const targets = parentItem?.target_clinic_ids ?? (clinicId ? [clinicId] : [])
    await fanProperty(userId, 'c', 'discrepancy', {
      id: disc.id, clinic_id: clinicId ?? undefined, target_clinic_ids: targets, originId,
      data: toEnvelope(disc as unknown as Record<string, unknown>),
    }, [], clinicId)

    return succeed({ discrepancy: local })
  } catch (err) {
    return fail(String(err))
  }
}

export async function rectifyDiscrepancy(
  id: string,
  method: string,
  notes: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyDiscrepancies', id)
    if (!existing) return fail('Discrepancy not found')

    const now = new Date().toISOString()
    const newOriginId = crypto.randomUUID()
    const updated: LocalDiscrepancy = {
      ...existing,
      status: 'rectified',
      rectified_at: now,
      rectified_by: userId,
      rectify_method: method as LocalDiscrepancy['rectify_method'],
      rectify_notes: notes || null,
      originId: newOriginId,
      _sync_status: 'synced',
    }

    await saveLocalDiscrepancy(updated)

    const parentItem = await db.get('propertyItems', existing.item_id)
    const clinicId = parentItem?.clinic_id ?? null
    const targets = parentItem?.target_clinic_ids ?? (clinicId ? [clinicId] : [])
    await fanProperty(userId, 'u', 'discrepancy', {
      id, clinic_id: clinicId ?? undefined, target_clinic_ids: targets, originId: newOriginId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }, [], clinicId)

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function executeTransfer(
  payload: TransferPayload,
  userId: string,
  clinicId: string,
): Promise<ServiceResult<{ ledgerEntryId: string; discrepancyCount: number }>> {
  try {
    const subItemCheck: SubItemCheck[] = payload.checklist.map((c) => ({
      item_id: c.item_id,
      name: c.name,
      present: c.present,
    }))

    const ledgerResult = await recordLedgerEntry(
      {
        item_id: payload.parent_item_id,
        clinic_id: clinicId,
        action: 'sign_down',
        from_holder_id: payload.from_holder_id,
        to_holder_id: payload.to_holder_id,
        condition_code: payload.condition_code,
        sub_item_check: subItemCheck,
        notes: payload.notes,
        recorded_by: userId,
      },
      userId,
    )
    if (!ledgerResult.success) return fail(ledgerResult.error)

    await updateItem(payload.parent_item_id, { current_holder_id: payload.to_holder_id }, userId, { skipAudit: true })

    let discrepancyCount = 0
    for (const checkItem of payload.checklist) {
      if (checkItem.present) {
        await updateItem(checkItem.item_id, { current_holder_id: payload.to_holder_id }, userId, { skipAudit: true })
      } else {
        await updateItem(checkItem.item_id, { condition_code: 'missing' }, userId, { skipAudit: true })

        await createDiscrepancy(
          {
            item_id: checkItem.item_id,
            parent_item_id: payload.parent_item_id,
            responsible_holder_id: payload.from_holder_id,
            transfer_ledger_id: ledgerResult.entry.id,
          },
          userId,
        )
        discrepancyCount++
      }
    }

    return succeed({ ledgerEntryId: ledgerResult.entry.id, discrepancyCount })
  } catch (err) {
    return fail(String(err))
  }
}

export interface SignOutParams {
  itemIds: string[]
  quantities?: Record<string, number>
  clinicId: string
  fromHolderId: string | null
  toHolderId: string | null
  externalName: string | null
  notes: string | null
  moveToZone?: boolean
}

type CustodyState = { signed_out_external: boolean; current_holder_id: string | null }

async function applyOutbound(
  item: LocalPropertyItem,
  signQty: number,
  custody: CustodyState,
  userId: string,
  moveToLocationId?: string | null,
): Promise<void> {
  const moving = !!moveToLocationId && moveToLocationId !== item.location_id
  const locationPatch = moving ? { location_id: moveToLocationId } : {}
  if (item.is_serialized) {
    await updateItem(item.id, { ...custody, ...locationPatch }, userId, { skipAudit: true })
    return
  }
  const signed = Math.max(1, signQty)
  const onHand = Math.max(0, item.quantity - signed)
  if (moving && onHand > 0) {
    await updateItem(item.id, { quantity: onHand }, userId, { skipAudit: true })
    await createItem(
      {
        clinic_id: item.clinic_id,
        name: item.name,
        nomenclature: item.nomenclature,
        nsn: item.nsn,
        lin: item.lin,
        serial_number: null,
        quantity: signed,
        is_serialized: false,
        condition_code: item.condition_code,
        parent_item_id: item.parent_item_id,
        location_id: moveToLocationId,
        current_holder_id: item.current_holder_id,
        location_tag_id: null,
        photo_url: item.photo_url,
        visual_fingerprint: null,
        expiry_date: item.expiry_date,
        notes: item.notes,
        item_type: item.item_type,
        unit_of_issue: item.unit_of_issue,
        pack_size: item.pack_size,
      },
      userId,
    )
    return
  }
  await updateItem(item.id, { quantity: onHand, ...locationPatch }, userId, { skipAudit: true })
}

async function applyReturn(
  item: LocalPropertyItem,
  qty: number,
  userId: string,
  moveToLocationId?: string | null,
): Promise<void> {
  const locationPatch =
    moveToLocationId && moveToLocationId !== item.location_id ? { location_id: moveToLocationId } : {}
  if (item.is_serialized) {
    await updateItem(item.id, { signed_out_external: false, current_holder_id: null, ...locationPatch }, userId, { skipAudit: true })
  } else {
    await updateItem(item.id, { quantity: item.quantity + Math.max(1, qty), ...locationPatch }, userId, { skipAudit: true })
  }
}

async function applyTurnIn(item: LocalPropertyItem, qty: number, userId: string, at: string): Promise<void> {
  if (item.is_serialized) {
    await updateItem(item.id, { turned_in_at: at, current_holder_id: null, signed_out_external: false, location_id: null, turn_in_origin_location_id: null }, userId, { skipAudit: true })
    return
  }
  const remaining = item.quantity - Math.max(1, qty)
  if (remaining <= 0) {
    await updateItem(item.id, { turned_in_at: at, location_id: null, turn_in_origin_location_id: null }, userId, { skipAudit: true })
  } else {
    await updateItem(item.id, { quantity: remaining }, userId, { skipAudit: true })
  }
}

function signedOutQty(rows: LocalCustodyEntry[], itemId: string): number {
  const row = rows.find((r) => r.action === 'sign_down' && r.item_id === itemId)
  return Math.max(1, row?.quantity_delta ?? 1)
}

function netOutstandingQty(rows: LocalCustodyEntry[], itemId: string): number {
  let net = 0
  for (const r of rows) {
    if (r.item_id !== itemId) continue
    if (r.action === 'sign_down') net += Math.max(1, r.quantity_delta ?? 1)
    else if (r.action === 'sign_up') net -= Math.max(1, r.quantity_delta ?? 1)
  }
  return Math.max(0, net)
}

async function removeMovedStack(
  sourceItem: LocalPropertyItem,
  toHolderId: string | null,
  movedQty: number,
  allItems: LocalPropertyItem[],
  locs: LocalPropertyLocation[],
  userId: string,
): Promise<void> {
  const moved = findMovedStack(sourceItem, toHolderId, movedQty, allItems, locs)
  if (moved) await deleteItem(moved.id, userId)
}

function findMovedStack(
  sourceItem: LocalPropertyItem,
  toHolderId: string | null,
  movedQty: number,
  allItems: LocalPropertyItem[],
  locs: LocalPropertyLocation[],
): LocalPropertyItem | null {
  if (sourceItem.is_serialized || !toHolderId) return null
  const memberZoneId = locs.find((l) => l.holder_user_id === toHolderId && !l.deleted_at)?.id ?? null
  if (!memberZoneId) return null
  return (
    allItems.find((i) =>
      i.id !== sourceItem.id &&
      !i.is_serialized &&
      i.location_id === memberZoneId &&
      i.quantity === movedQty &&
      i.name.toLowerCase() === sourceItem.name.toLowerCase() &&
      (sourceItem.nsn ? i.nsn === sourceItem.nsn : !i.nsn),
    ) ?? null
  )
}

function expandSubtrees(rootIds: string[], allItems: LocalPropertyItem[]): string[] {
  const childrenByParent = new Map<string, LocalPropertyItem[]>()
  for (const i of allItems) {
    if (!i.parent_item_id) continue
    const arr = childrenByParent.get(i.parent_item_id)
    if (arr) arr.push(i)
    else childrenByParent.set(i.parent_item_id, [i])
  }
  const out: string[] = []
  const seen = new Set<string>()
  const visit = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    out.push(id)
    for (const c of childrenByParent.get(id) ?? []) visit(c.id)
  }
  for (const id of rootIds) visit(id)
  return out
}

async function detachLooseComponents(
  selectedIds: string[],
  itemsById: Map<string, LocalPropertyItem>,
  userId: string,
): Promise<void> {
  const selected = new Set(selectedIds)
  for (const id of selectedIds) {
    const it = itemsById.get(id)
    if (it?.parent_item_id && !selected.has(it.parent_item_id)) {
      await updateItem(id, { parent_item_id: null }, userId)
      itemsById.set(id, { ...it, parent_item_id: null })
    }
  }
}

export async function signOutItems(
  params: SignOutParams,
  userId: string,
): Promise<ServiceResult<{ handReceiptId: string }>> {
  try {
    const { itemIds, quantities, clinicId, fromHolderId, toHolderId, externalName, notes } = params
    if (itemIds.length === 0) return fail('No items selected')
    const isExternal = !toHolderId
    if (isExternal && !externalName?.trim()) return fail('External recipient name required')

    const handReceiptId = crypto.randomUUID()
    const rowNotes = isExternal
      ? [externalName!.trim(), notes?.trim()].filter(Boolean).join(' — ')
      : (notes?.trim() || null)

    const custody: CustodyState = isExternal
      ? { signed_out_external: true, current_holder_id: null }
      : { signed_out_external: false, current_holder_id: toHolderId }
    const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))

    await detachLooseComponents(itemIds, itemsById, userId)
    const originallySelected = new Set(itemIds)
    const expandedIds = expandSubtrees(itemIds, [...itemsById.values()])

    let memberZoneId: string | null = null
    if (params.moveToZone && toHolderId) {
      const locs = await getLocalPropertyLocations(clinicId)
      memberZoneId = locs.find((l) => l.holder_user_id === toHolderId && !l.deleted_at)?.id ?? null
    }

    for (const itemId of expandedIds) {
      const item = itemsById.get(itemId)
      if (!item) return fail('Item not found')
      const cascaded = !originallySelected.has(itemId)
      const available = item.is_serialized ? 1 : item.quantity
      if (available <= 0) {
        if (cascaded) continue
        return fail(`${item.name} has none on hand`)
      }
      const signQty = item.is_serialized
        ? 1
        : cascaded
          ? available
          : Math.max(1, Math.min(quantities?.[itemId] ?? 1, available))

      const ledgerResult = await recordLedgerEntry(
        {
          item_id: itemId,
          clinic_id: clinicId,
          hand_receipt_id: handReceiptId,
          action: 'sign_down',
          quantity_delta: signQty,
          from_holder_id: fromHolderId,
          to_holder_id: toHolderId,
          condition_code: 'serviceable',
          sub_item_check: null,
          notes: rowNotes,
          recorded_by: userId,
        },
        userId,
      )
      if (!ledgerResult.success) return fail(ledgerResult.error)

      await applyOutbound(item, signQty, custody, userId, memberZoneId)
    }

    return succeed({ handReceiptId })
  } catch (err) {
    return fail(String(err))
  }
}

export async function signInReceipt(
  handReceiptId: string,
  clinicId: string,
  fromHolderId: string | null,
  itemIds: string[],
  userId: string,
  toLocationId?: string | null,
): Promise<ServiceResult> {
  try {
    if (itemIds.length === 0) return fail('No items on receipt')
    const signDowns = await getLocalCustodyByReceipt(handReceiptId)
    const allItems = await getLocalPropertyItems(clinicId)
    const itemsById = new Map(allItems.map((i) => [i.id, i]))
    const locs = await getLocalPropertyLocations(clinicId)
    for (const itemId of itemIds) {
      const qty = signedOutQty(signDowns, itemId)
      const ledgerResult = await recordLedgerEntry(
        {
          item_id: itemId,
          clinic_id: clinicId,
          hand_receipt_id: handReceiptId,
          action: 'sign_up',
          quantity_delta: qty,
          from_holder_id: fromHolderId,
          to_holder_id: null,
          condition_code: 'serviceable',
          sub_item_check: null,
          notes: 'Signed in',
          recorded_by: userId,
        },
        userId,
      )
      if (!ledgerResult.success) return fail(ledgerResult.error)

      const item = itemsById.get(itemId)
      if (item) await applyReturn(item, qty, userId, toLocationId)

      if (item) {
        const sd = signDowns.find((r) => r.action === 'sign_down' && r.item_id === itemId)
        await removeMovedStack(item, sd?.to_holder_id ?? null, qty, allItems, locs, userId)
      }
    }
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export interface TurnInParams {
  itemIds: string[]
  clinicId: string
  fromHolderId: string | null
  notes?: string | null
}

async function writeTurnInRows(
  docId: string,
  itemIds: string[],
  clinicId: string,
  fromHolderId: string | null,
  rowNotes: string | null,
  itemsById: Map<string, LocalPropertyItem>,
  userId: string,
  skipIds: Set<string>,
  turnInZoneId: string,
): Promise<ServiceResult> {
  await detachLooseComponents(itemIds, itemsById, userId)
  const originallySelected = new Set(itemIds)
  for (const itemId of expandSubtrees(itemIds, [...itemsById.values()])) {
    if (skipIds.has(itemId)) continue
    const item = itemsById.get(itemId)
    if (!item) return fail('Item not found')
    const cascaded = !originallySelected.has(itemId)
    const qty = item.is_serialized ? 1 : item.quantity
    if (qty <= 0) {
      if (cascaded) continue
      return fail(`${item.name} has none on hand`)
    }
    let ledgerItemId = itemId
    if (!cascaded && item.quantity_authorized != null) {
      const child = await createItem(
        {
          clinic_id: item.clinic_id,
          name: item.name,
          nomenclature: item.nomenclature,
          nsn: item.nsn,
          lin: item.lin,
          serial_number: item.serial_number,
          quantity: qty,
          is_serialized: item.is_serialized,
          condition_code: item.condition_code,
          parent_item_id: item.parent_item_id,
          location_id: turnInZoneId,
          current_holder_id: item.current_holder_id,
          location_tag_id: null,
          photo_url: item.photo_url,
          visual_fingerprint: null,
          expiry_date: item.expiry_date,
          notes: item.notes,
          sub_cluster_id: item.sub_cluster_id ?? null,
          quantity_authorized: null,
          item_type: item.item_type,
          unit_of_issue: item.unit_of_issue,
          pack_size: item.pack_size,
        },
        userId,
      )
      if (!child.success) return fail(child.error)
      const zeroed = await updateItem(
        item.id,
        item.is_serialized ? { quantity: 0, serial_number: null, is_serialized: false } : { quantity: 0 },
        userId,
        { skipAudit: true },
      )
      if (!zeroed.success) return fail(zeroed.error)
      ledgerItemId = child.item.id
    } else if (!cascaded) {
      const moved = await updateItem(
        item.id,
        { location_id: turnInZoneId, turn_in_origin_location_id: item.location_id ?? null },
        userId,
        { skipAudit: true },
      )
      if (!moved.success) return fail(moved.error)
    }
    const ledgerResult = await recordLedgerEntry(
      {
        item_id: ledgerItemId,
        clinic_id: clinicId,
        hand_receipt_id: docId,
        action: 'turn_in',
        quantity_delta: qty,
        from_holder_id: fromHolderId,
        to_holder_id: null,
        condition_code: item.condition_code,
        sub_item_check: null,
        notes: rowNotes,
        recorded_by: userId,
      },
      userId,
    )
    if (!ledgerResult.success) return fail(ledgerResult.error)
  }
  return succeed()
}

async function applyTurnInDoc(
  docId: string,
  clinicId: string,
  userId: string,
  onlyItemIds?: Set<string>,
): Promise<ServiceResult<{ verified: number }>> {
  const rows = (await getLocalCustodyByReceipt(docId)).filter((r) => r.action === 'turn_in')
  const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))
  const at = new Date().toISOString()
  let verified = 0
  for (const row of rows) {
    if (onlyItemIds && !onlyItemIds.has(row.item_id)) continue
    const item = itemsById.get(row.item_id)
    if (!item || item.turned_in_at) continue
    await applyTurnIn(item, Math.max(1, row.quantity_delta ?? 1), userId, at)
    verified++
  }
  if (verified > 0) await syncTurnInZoneTag(clinicId, userId)
  return succeed({ verified })
}

async function findOpenTurnInDocId(
  clinicId: string,
  itemsById: Map<string, LocalPropertyItem>,
): Promise<string | null> {
  const byDoc = new Map<string, LocalCustodyEntry[]>()
  for (const r of await getLocalCustodyByClinic(clinicId)) {
    if (r.action !== 'turn_in' || !r.hand_receipt_id) continue
    const arr = byDoc.get(r.hand_receipt_id) ?? []
    arr.push(r)
    byDoc.set(r.hand_receipt_id, arr)
  }
  for (const [docId, rows] of byDoc) {
    if (rows.some((r) => { const it = itemsById.get(r.item_id); return it && !it.turned_in_at })) return docId
  }
  return null
}

export async function stageTurnIn(params: TurnInParams, userId: string): Promise<ServiceResult<{ turnInDocId: string }>> {
  try {
    const { itemIds, clinicId, fromHolderId, notes } = params
    if (itemIds.length === 0) return fail('No items selected')
    const turnInZoneId = await ensureTurnInZone(clinicId, userId)
    if (!turnInZoneId) return fail('Could not resolve the turn-in zone')
    const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))
    const docId = (await findOpenTurnInDocId(clinicId, itemsById)) ?? crypto.randomUUID()
    const already = new Set((await getLocalCustodyByReceipt(docId)).filter((r) => r.action === 'turn_in').map((r) => r.item_id))
    const result = await writeTurnInRows(docId, itemIds, clinicId, fromHolderId, notes?.trim() || null, itemsById, userId, already, turnInZoneId)
    if (!result.success) return fail(result.error)
    await syncTurnInZoneTag(clinicId, userId)
    return succeed({ turnInDocId: docId })
  } catch (err) {
    return fail(String(err))
  }
}

export async function verifyTurnIn(
  turnInDocId: string,
  clinicId: string,
  userId: string,
  itemIds?: string[],
): Promise<ServiceResult<{ verified: number }>> {
  try {
    return await applyTurnInDoc(turnInDocId, clinicId, userId, itemIds ? new Set(itemIds) : undefined)
  } catch (err) {
    return fail(String(err))
  }
}

export async function getPendingTurnInDocIds(clinicId: string): Promise<Map<string, string>> {
  const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))
  const byItem = new Map<string, string>()
  for (const r of await getLocalCustodyByClinic(clinicId)) {
    if (r.action !== 'turn_in' || !r.hand_receipt_id) continue
    const item = itemsById.get(r.item_id)
    if (item && !item.turned_in_at) byItem.set(r.item_id, r.hand_receipt_id)
  }
  return byItem
}

export async function setTurnInQuantity(
  turnInDocId: string,
  itemId: string,
  newQty: number,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const rows = (await getLocalCustodyByReceipt(turnInDocId)).filter((r) => r.action === 'turn_in' && r.item_id === itemId)
    if (rows.length === 0) return fail('That line is no longer staged')
    const items = await getLocalPropertyItems(clinicId)
    const staged = items.find((i) => i.id === itemId)
    if (!staged || staged.turned_in_at) return fail('That line is no longer staged')
    if (staged.is_serialized) return fail(`${staged.name} is serialized — turn it in whole`)
    const qty = Math.floor(newQty)
    if (qty < 1) return fail('Turn-in quantity must be at least 1')
    if (qty >= staged.quantity) return succeed()
    const remainder = staged.quantity - qty

    const norm = (s: string | null) => (s ?? '').trim().toLowerCase()
    const source = staged.turn_in_origin_location_id != null ? undefined : items.find((i) =>
      i.id !== staged.id &&
      i.quantity_authorized != null &&
      !i.turned_in_at &&
      norm(i.name) === norm(staged.name) &&
      (staged.nsn ? i.nsn === staged.nsn : !i.nsn)
    )

    if (!source) {
      const back = await createItem(
        {
          clinic_id: staged.clinic_id,
          name: staged.name,
          nomenclature: staged.nomenclature,
          nsn: staged.nsn,
          lin: staged.lin,
          serial_number: null,
          quantity: remainder,
          is_serialized: false,
          condition_code: staged.condition_code,
          parent_item_id: staged.parent_item_id,
          location_id: staged.turn_in_origin_location_id ?? null,
          current_holder_id: staged.current_holder_id,
          location_tag_id: null,
          photo_url: staged.photo_url,
          visual_fingerprint: null,
          expiry_date: staged.expiry_date,
          notes: staged.notes,
          sub_cluster_id: staged.sub_cluster_id ?? null,
          quantity_authorized: null,
          item_type: staged.item_type,
          unit_of_issue: staged.unit_of_issue,
          pack_size: staged.pack_size,
        },
        userId,
      )
      if (!back.success) return fail(back.error)
    } else {
      const merged = await updateItem(source.id, { quantity: source.quantity + remainder }, userId, { skipAudit: true })
      if (!merged.success) return fail(merged.error)
    }

    const cut = await updateItem(staged.id, { quantity: qty }, userId, { skipAudit: true })
    if (!cut.success) return fail(cut.error)

    const row = rows[0]
    await purgeCustodyRows(rows, clinicId, userId, true)
    const rewritten = await recordLedgerEntry(
      {
        item_id: itemId,
        clinic_id: clinicId,
        hand_receipt_id: turnInDocId,
        action: 'turn_in',
        quantity_delta: qty,
        from_holder_id: row.from_holder_id,
        to_holder_id: null,
        condition_code: row.condition_code,
        sub_item_check: null,
        notes: row.notes,
        recorded_by: userId,
      },
      userId,
    )
    if (!rewritten.success) return fail(rewritten.error)
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function unstageTurnInItem(
  turnInDocId: string,
  itemId: string,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const rows = (await getLocalCustodyByReceipt(turnInDocId)).filter((r) => r.action === 'turn_in' && r.item_id === itemId)
    if (rows.length === 0) return succeed()
    await purgeCustodyRows(rows, clinicId, userId, true)

    const items = await getLocalPropertyItems(clinicId)
    const staged = items.find((i) => i.id === itemId)
    if (staged && !staged.turned_in_at) {
      if (staged.turn_in_origin_location_id != null) {
        await updateItem(
          staged.id,
          { location_id: staged.turn_in_origin_location_id ?? null, turn_in_origin_location_id: null },
          userId,
          { skipAudit: true },
        )
      } else {
        const norm = (s: string | null) => (s ?? '').trim().toLowerCase()
        const source = items.find((i) =>
          i.id !== staged.id &&
          i.quantity_authorized != null &&
          !i.turned_in_at &&
          norm(i.name) === norm(staged.name) &&
          (staged.nsn ? i.nsn === staged.nsn : !i.nsn)
        )
        if (source) {
          await updateItem(
            source.id,
            staged.is_serialized
              ? { quantity: source.quantity + staged.quantity, serial_number: staged.serial_number, is_serialized: true }
              : { quantity: source.quantity + staged.quantity },
            userId,
            { skipAudit: true },
          )
          await deleteItem(staged.id, userId)
        } else {
          await updateItem(staged.id, { location_id: null }, userId, { skipAudit: true })
        }
      }
    }
    await syncTurnInZoneTag(clinicId, userId)
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function deleteTurnInDoc(
  turnInDocId: string,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const allRows = (await getLocalCustodyByReceipt(turnInDocId)).filter((r) => r.action === 'turn_in')
    if (allRows.length === 0) return succeed()
    const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))
    const rows = allRows.filter((r) => itemsById.get(r.item_id)?.turned_in_at)
    if (rows.length === 0) return fail('This turn-in has no verified lines to delete')
    await purgeCustodyRows(rows, clinicId, userId, true)
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function completeTurnIn(params: TurnInParams, userId: string): Promise<ServiceResult<{ turnInDocId: string }>> {
  try {
    const { itemIds, clinicId, fromHolderId, notes } = params
    if (itemIds.length === 0) return fail('No items selected')
    const turnInDocId = crypto.randomUUID()
    const turnInZoneId = await ensureTurnInZone(clinicId, userId)
    if (!turnInZoneId) return fail('Could not resolve the turn-in zone')
    const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))
    const written = await writeTurnInRows(turnInDocId, itemIds, clinicId, fromHolderId, notes?.trim() || null, itemsById, userId, new Set(), turnInZoneId)
    if (!written.success) return fail(written.error)
    const verify = await applyTurnInDoc(turnInDocId, clinicId, userId)
    if (!verify.success) return fail(verify.error)
    return succeed({ turnInDocId })
  } catch (err) {
    return fail(String(err))
  }
}

async function purgeCustodyRows(
  rows: LocalCustodyEntry[],
  clinicId: string,
  userId: string,
  purgeTimeline: boolean,
): Promise<void> {
  for (const r of rows) {
    getCustodyTombstones().add(r.id)
    addCustodyTombstone(r.id).catch(() => {})
    await deleteLocalCustody(r.id)

    const targets = r.target_clinic_ids ?? [clinicId]
    const originId = crypto.randomUUID()
    await fanProperty(
      userId, 'd', 'custody',
      { id: r.id, clinic_id: r.clinic_id ?? clinicId, target_clinic_ids: targets, originId, data: { id: r.id } },
      [], clinicId,
    )
    if (r.originId) { for (const c of targets) await deletePropertyVaultMessages([r.originId], c) }

    if (purgeTimeline) await deleteTransferAuditForCustody(r.item_id, r.recorded_at, userId)
  }
}

export async function removeReceiptItem(
  handReceiptId: string,
  itemId: string,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const rows = (await getLocalCustodyByReceipt(handReceiptId)).filter((r) => r.item_id === itemId)
    if (rows.length === 0) return fail('Item not found on receipt')
    const qty = signedOutQty(rows, itemId)
    const toHolder = rows.find((r) => r.action === 'sign_down')?.to_holder_id ?? null
    await purgeCustodyRows(rows, clinicId, userId, true)
    const allItems = await getLocalPropertyItems(clinicId)
    const item = allItems.find((i) => i.id === itemId)
    if (item) {
      await applyReturn(item, qty, userId)
      await removeMovedStack(item, toHolder, qty, allItems, await getLocalPropertyLocations(clinicId), userId)
    }
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function setReceiptItemQuantity(
  handReceiptId: string,
  itemId: string,
  newQty: number,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const row = (await getLocalCustodyByReceipt(handReceiptId))
      .filter((r) => r.action === 'sign_down' && r.item_id === itemId)
      .sort(byRecordedDesc)[0]
    if (!row) return fail('Item not found on receipt')

    const allItems = await getLocalPropertyItems(clinicId)
    const item = allItems.find((i) => i.id === itemId)
    if (!item) return fail('Item not found')
    if (item.is_serialized) return fail('A serialized item signs out as a single unit')

    const current = Math.max(1, row.quantity_delta ?? 1)
    const target = Math.max(1, Math.floor(newQty))
    const delta = target - current
    if (delta === 0) return succeed()
    if (delta > 0 && item.quantity < delta) return fail(`Only ${item.quantity} on hand`)

    const moved = findMovedStack(
      item, row.to_holder_id, current, allItems, await getLocalPropertyLocations(clinicId),
    )
    await updateItem(item.id, { quantity: Math.max(0, item.quantity - delta) }, userId, { skipAudit: true })
    if (moved) await updateItem(moved.id, { quantity: Math.max(1, moved.quantity + delta) }, userId, { skipAudit: true })

    const updated: LocalCustodyEntry = {
      ...row,
      quantity_delta: target,
      _sync_status: 'synced', _sync_retry_count: 0, _last_sync_error: null, _last_sync_error_message: null,
    }
    await saveLocalCustodyEntry(updated)
    const targets = row.target_clinic_ids ?? [clinicId]
    await fanProperty(
      userId, 'u', 'custody',
      {
        id: row.id, clinic_id: row.clinic_id ?? clinicId, target_clinic_ids: targets,
        originId: row.originId ?? crypto.randomUUID(),
        data: toEnvelope(updated as unknown as Record<string, unknown>),
      },
      [row.to_holder_id, row.from_holder_id].filter((h): h is string => !!h),
      clinicId,
    )
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function addReceiptItems(
  handReceiptId: string,
  itemIds: string[],
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    if (itemIds.length === 0) return fail('No items selected')
    const existing = await getLocalCustodyByReceipt(handReceiptId)
    const head = existing.filter((r) => r.action === 'sign_down').sort(byRecordedDesc)[0]
    if (!head) return fail('Receipt not found')
    const toHolderId = head.to_holder_id
    const isExternal = !toHolderId
    const custody: CustodyState = isExternal
      ? { signed_out_external: true, current_holder_id: null }
      : { signed_out_external: false, current_holder_id: toHolderId }
    const itemsById = new Map((await getLocalPropertyItems(clinicId)).map((i) => [i.id, i]))

    await detachLooseComponents(itemIds, itemsById, userId)
    const originallySelected = new Set(itemIds)
    const alreadyOnReceipt = new Set(existing.filter((r) => r.action === 'sign_down').map((r) => r.item_id))
    const expandedIds = expandSubtrees(itemIds, [...itemsById.values()]).filter((id) => !alreadyOnReceipt.has(id))

    for (const itemId of expandedIds) {
      const item = itemsById.get(itemId)
      if (!item) continue
      if (!item.is_serialized && item.quantity <= 0) continue
      const signQty = item.is_serialized || originallySelected.has(itemId) ? 1 : item.quantity
      const ledgerResult = await recordLedgerEntry(
        {
          item_id: itemId,
          clinic_id: clinicId,
          hand_receipt_id: handReceiptId,
          action: 'sign_down',
          quantity_delta: signQty,
          from_holder_id: head.from_holder_id,
          to_holder_id: toHolderId,
          condition_code: 'serviceable',
          sub_item_check: null,
          notes: head.notes,
          recorded_by: userId,
        },
        userId,
      )
      if (!ledgerResult.success) return fail(ledgerResult.error)

      await applyOutbound(item, signQty, custody, userId)
    }
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function deleteHandReceipt(
  handReceiptId: string,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const rows = await getLocalCustodyByReceipt(handReceiptId)
    if (rows.length === 0) return fail('Receipt not found')
    const itemIds = [...new Set(rows.filter((r) => r.action === 'sign_down').map((r) => r.item_id))]
    const qtyByItem = new Map(itemIds.map((id) => [id, netOutstandingQty(rows, id)]))
    const toHolderByItem = new Map(
      itemIds.map((id) => [id, rows.find((r) => r.action === 'sign_down' && r.item_id === id)?.to_holder_id ?? null]),
    )
    await purgeCustodyRows(rows, clinicId, userId, true)
    const allItems = await getLocalPropertyItems(clinicId)
    const itemsById = new Map(allItems.map((i) => [i.id, i]))
    const locs = await getLocalPropertyLocations(clinicId)
    for (const itemId of itemIds) {
      const out = qtyByItem.get(itemId) ?? 0
      if (out <= 0) continue
      const item = itemsById.get(itemId)
      if (item) {
        await applyReturn(item, out, userId)
        await removeMovedStack(item, toHolderByItem.get(itemId) ?? null, out, allItems, locs, userId)
      }
    }
    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function updateFingerprint(
  id: string,
  fingerprint: VisualFingerprint,
  userId: string,
): Promise<ServiceResult<{ item: LocalPropertyItem }>> {
  try {
    const db = await getDb()
    const existing = await db.get('propertyItems', id)
    if (!existing) return fail('Item not found')

    const now = new Date().toISOString()
    const targets = existing.target_clinic_ids ?? (existing.clinic_id ? [existing.clinic_id] : [])
    const oldOriginId = existing.originId
    const originId = crypto.randomUUID()
    const updated: LocalPropertyItem = {
      ...existing,
      visual_fingerprint: fingerprint,
      updated_at: now,
      originId,
      target_clinic_ids: targets,
      _sync_status: 'synced',
    }

    await saveLocalPropertyItem(unlanded(updated))

    if (oldOriginId) {
      for (const c of targets) await deletePropertyVaultMessages([oldOriginId], c)
    }
    await fanProperty(userId, 'u', 'item', {
      id, clinic_id: existing.clinic_id, target_clinic_ids: targets, originId,
      data: toEnvelope(updated as unknown as Record<string, unknown>),
    }, existing.current_holder_id ? [existing.current_holder_id] : [], existing.clinic_id)

    return succeed({ item: updated })
  } catch (err) {
    return fail(String(err))
  }
}

export async function recordExpendedEntry(
  itemId: string,
  quantityDelta: number,
  clinicId: string,
  userId: string,
): Promise<ServiceResult> {
  try {
    const now = new Date().toISOString()
    const originId = crypto.randomUUID()
    const targets = clinicId ? [clinicId] : []
    const ledgerEntry: CustodyLedgerEntry = {
      id: crypto.randomUUID(),
      item_id: itemId,
      clinic_id: clinicId,
      action: 'expended',
      quantity_delta: quantityDelta,
      from_holder_id: null,
      to_holder_id: null,
      condition_code: 'serviceable',
      sub_item_check: null,
      notes: null,
      recorded_at: now,
      recorded_by: userId,
      target_clinic_ids: targets,
      originId,
    }

    await saveLocalCustodyEntry({
      ...ledgerEntry,
      _sync_status: 'synced', _sync_retry_count: 0, _last_sync_error: null, _last_sync_error_message: null,
    })

    await fanProperty(userId, 'c', 'custody', {
      id: ledgerEntry.id, clinic_id: clinicId, target_clinic_ids: targets, originId,
      data: toEnvelope(ledgerEntry as unknown as Record<string, unknown>),
    }, [], clinicId)

    await emitAudit(
      {
        clinicId,
        actorId: userId,
        domain: 'property',
        eventType: 'item.expended',
        subjectType: 'item',
        subjectId: itemId,
        occurredAt: now,
        targetClinicIds: targets,
        payload: { quantity_delta: quantityDelta, condition_code: 'serviceable' },
      },
      userId,
    )

    return succeed()
  } catch (err) {
    return fail(String(err))
  }
}

export async function recordItemSplit(
  sourceItemId: string,
  toItemId: string,
  quantity: number,
  clinicId: string,
  userId: string,
): Promise<void> {
  await emitAudit(
    {
      clinicId, actorId: userId, domain: 'property',
      eventType: 'item.split', subjectType: 'item', subjectId: sourceItemId,
      occurredAt: new Date().toISOString(),
      targetClinicIds: await subjectAuditTargets('item', sourceItemId, clinicId),
      payload: { to_item_id: toItemId, quantity },
    },
    userId,
  )
}

export async function recordItemMerge(
  targetItemId: string,
  fromName: string,
  quantity: number,
  clinicId: string,
  userId: string,
): Promise<void> {
  await emitAudit(
    {
      clinicId, actorId: userId, domain: 'property',
      eventType: 'item.merged', subjectType: 'item', subjectId: targetItemId,
      occurredAt: new Date().toISOString(),
      targetClinicIds: await subjectAuditTargets('item', targetItemId, clinicId),
      payload: { from_name: fromName, quantity },
    },
    userId,
  )
}

export async function searchProperty(
  clinicId: string,
  query: string,
): Promise<PropertySearchResult[]> {
  if (!query.trim()) return []

  const q = query.toLowerCase()
  const results: PropertySearchResult[] = []

  const items = await getLocalPropertyItems(clinicId)
  for (const item of items) {
    const searchable = [item.name, item.nomenclature, item.nsn, item.lin, item.serial_number]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    if (searchable.includes(q)) {
      results.push({
        type: 'item',
        id: item.id,
        name: item.name,
        detail: item.nsn || item.serial_number || null,
      })
    }
  }

  const locations = await getLocalPropertyLocations(clinicId)
  for (const loc of locations) {
    if (loc.name.toLowerCase().includes(q)) {
      results.push({
        type: 'location',
        id: loc.id,
        name: loc.name,
        detail: null,
      })
    }
  }

  return results
}

export async function terminateUserProperty(
  targetUserId: string,
  actorUserId: string,
): Promise<{ zonesDeleted: number; itemsDeleted: number; itemsReturned: number }> {
  const result = { zonesDeleted: 0, itemsDeleted: 0, itemsReturned: 0 }
  try {
    const zoneTomb = getZoneTombstones()
    const itemTomb = getItemTombstones()
    const allZones = (await getAllLocalPropertyLocations()).filter(z => !zoneTomb.has(z.id))
    const allItems = (await getAllLocalPropertyItems()).filter(i => !itemTomb.has(i.id))

    const roots = allZones.filter(z => z.holder_user_id === targetUserId)
    const subtree = new Set<string>(roots.map(z => z.id))
    for (;;) {
      const before = subtree.size
      for (const z of allZones) {
        if (z.parent_id && subtree.has(z.parent_id)) subtree.add(z.id)
      }
      if (subtree.size === before) break
    }

    for (const item of allItems) {
      if (item.owner_user_id != null) continue
      if (!item.location_id || !subtree.has(item.location_id)) continue
      const r = await updateItem(item.id, { location_id: null }, actorUserId, { skipAudit: true })
      if (r.success) result.itemsReturned++
    }

    for (const item of allItems) {
      if (item.owner_user_id !== targetUserId) continue
      const r = await deleteItem(item.id, actorUserId)
      if (r.success) result.itemsDeleted++
    }

    const depth = new Map<string, number>()
    const depthOf = (id: string, guard = 0): number => {
      if (depth.has(id)) return depth.get(id) as number
      if (guard > 64) return 0
      const z = allZones.find(x => x.id === id)
      const d = z?.parent_id ? depthOf(z.parent_id, guard + 1) + 1 : 0
      depth.set(id, d)
      return d
    }
    const ordered = Array.from(subtree).sort((a, b) => depthOf(b) - depthOf(a))
    for (const id of ordered) {
      const r = await deleteLocation(id, actorUserId)
      if (r.success) result.zonesDeleted++
    }
  } catch (err) {
    logger.warn('terminateUserProperty failed:', err)
  }
  return result
}
