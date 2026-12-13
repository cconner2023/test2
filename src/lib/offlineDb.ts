import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { EchelonReadinessSummary } from './echelonSummary'
import type { CompletionType, CompletionResult, Json } from '../Types/database.types'
import type { LocalPropertyItem, LocalPropertyLocation, LocalDiscrepancy, LocalCustodyEntry, LocationTag } from '../Types/PropertyTypes'
import {
  buildCanvasTags,
  canvasIdOf,
  cmFromTag,
  effectiveSlots,
  findRoot,
  isCalcTag,
  isRootLocation,
  mergeItemLayout,
  mergeLocationLayout,
  nextLayoutAt,
  pinFromTag,
  placeUnplacedLocations,
  sameCm,
  sameShape,
  slotPinFraction,
} from './propertyLayout'
import type { LocalMapOverlay } from '../Types/MapOverlayTypes'


export interface TileCacheEntry {
  key: string
  data: Blob
}

export interface TrackBufferEntry {
  overlayId: string
  startedAt: string
  points: [number, number, string][]
  status: 'recording' | 'paused'
}

export interface ImportedBasemapMeta {
  sourceId: string
  name: string
  format: 'mbtiles' | 'geopdf' | 'geotiff'
  tileMime: string
  bounds?: [number, number, number, number]
  center?: [number, number]
  minZoom: number
  maxZoom: number
  tileCount: number
  sizeBytes: number
  importedAt: string
  attribution?: string
}

export interface ImportedBasemapTile {
  key: string
  blob: Blob
}

export interface TileMetadata {
  overlayId: string
  bbox: [number, number, number, number]
  tileCount: number
  sizeBytes: number
  cachedAt: string
  zoomMin: number
  zoomMax: number
  sourceId?: string
}
import { createLogger } from '../Utilities/Logger'
import { dbName } from './idbEnv'
import { dropLegacyStore } from './idbFactory'
import { encryptString, decryptString } from './secureStorage'
import type { AuditDomain, AuditSubjectType } from './auditTypes'

const logger = createLogger('OfflineDb')


export type TrainingCompletionSyncStatus = 'pending' | 'synced' | 'error'

export interface AdminCacheEntry {
  key: string
  rows: unknown[]
  hwm: string | null
  ts: number
}

export interface AuditCursorEntry {
  key: string
  seq: number
  ts: number
}


export interface SyncQueueItem {
  id: string
  user_id: string
  action: 'create' | 'update' | 'delete'
  table_name: string
  record_id: string
  payload: Record<string, unknown>
  created_at: string
  synced_at: string | null
  status: 'pending' | 'synced' | 'failed'
  retry_count: number
  last_error: string | null
  next_retry_at: string | null
}

export interface LocalSyncMeta {
  _sync_status: TrainingCompletionSyncStatus
  _sync_retry_count: number
  _last_sync_error: string | null
  _last_sync_error_message: string | null
}

export interface LocalFeatureVoteCycle {
  id: string
  title: string
  description: string | null
  opened_at: string
  closed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface LocalFeatureVoteCandidate {
  id: string
  cycle_id: string
  title: string
  description: string | null
  sort_order: number
  source_suggestion_id: string | null
  created_at: string
  updated_at: string
}

export interface LocalFeatureVote extends LocalSyncMeta {
  id: string
  cycle_id: string
  candidate_id: string
  user_id: string
  created_at: string
  updated_at: string
}

export interface LocalFeatureVoteSuggestion extends LocalSyncMeta {
  id: string
  cycle_id: string | null
  user_id: string
  title: string
  description: string | null
  status: 'pending' | 'approved' | 'rejected'
  reviewed_at: string | null
  reviewed_by: string | null
  created_at: string
  updated_at: string
}

export interface LocalTrainingCompletion {
  id: string
  user_id: string
  training_item_id: string
  completed: boolean
  completed_at: string | null
  completion_type: CompletionType
  result: CompletionResult
  supervisor_id: string | null
  step_results: Json | null
  supervisor_notes: string | null
  due_date: string | null
  calendar_origin_id: string | null
  created_at: string
  updated_at: string

  _sync_status: TrainingCompletionSyncStatus
  _sync_retry_count: number
  _last_sync_error: string | null
  _last_sync_error_message: string | null
}

export interface LocalAuditLog extends LocalSyncMeta {
  id: string
  clinic_id: string
  target_clinic_ids?: string[]
  originId?: string
  actor_id: string | null
  domain: AuditDomain
  event_type: string
  subject_type: AuditSubjectType
  subject_id: string
  occurred_at: string
  payload?: Record<string, unknown> | null
  payload_enc?: string | null
  payload_plain?: Record<string, unknown> | null
  created_at: string
}

export interface TrainingCalendarLink {
  key: string
  origin_id: string
  user_id: string
  training_item_id: string
  completion_type: string
}

interface PackageBackEndDB extends DBSchema {
  syncQueue: {
    key: string
    value: SyncQueueItem
    indexes: {
      'by-status': string
      'by-user': string
      'by-user-status': [string, string]
    }
  }
  trainingCompletions: {
    key: string
    value: LocalTrainingCompletion
    indexes: {
      'by-user': string
      'by-training-item': string
      'by-user-type': [string, string]
      'by-user-sync': [string, string]
    }
  }
  echelonSummaries: {
    key: string
    value: EchelonReadinessSummary
  }
  propertyItems: {
    key: string
    value: LocalPropertyItem
    indexes: {
      'by-clinic': string
      'by-holder': string
      'by-parent': string
      'by-clinic-sync': [string, string]
    }
  }
  propertyLocations: {
    key: string
    value: LocalPropertyLocation
    indexes: {
      'by-clinic': string
      'by-parent': string
    }
  }
  propertyDiscrepancies: {
    key: string
    value: LocalDiscrepancy
    indexes: {
      'by-responsible': string
      'by-item': string
      'by-status': string
    }
  }
  custodyLedger: {
    key: string
    value: LocalCustodyEntry
    indexes: {
      'by-item': string
      'by-clinic': string
      'by-holder': string
    }
  }
  locationTags: {
    key: string
    value: LocationTag
    indexes: {
      'by-location': string
    }
  }
  locationTagCanvasMeta: {
    key: string
    value: { location_id: string; version: number }
  }
  mapOverlays: {
    key: string
    value: LocalMapOverlay
    indexes: {
      'by-clinic': string
      'by-clinic-sync': [string, string]
    }
  }
  cachedTiles: {
    key: string
    value: TileCacheEntry
  }
  tileMetadata: {
    key: string
    value: TileMetadata
  }
  trackBuffer: {
    key: string
    value: TrackBufferEntry
  }
  importedBasemapMeta: {
    key: string
    value: ImportedBasemapMeta
  }
  importedBasemapTiles: {
    key: string
    value: ImportedBasemapTile
  }
  featureVoteCycles: {
    key: string
    value: LocalFeatureVoteCycle
  }
  featureVoteCandidates: {
    key: string
    value: LocalFeatureVoteCandidate
    indexes: {
      'by-cycle': string
    }
  }
  featureVotes: {
    key: string
    value: LocalFeatureVote
    indexes: {
      'by-user': string
      'by-cycle': string
      'by-user-cycle': [string, string]
    }
  }
  featureVoteSuggestions: {
    key: string
    value: LocalFeatureVoteSuggestion
    indexes: {
      'by-user': string
      'by-status': string
    }
  }
  adminCache: {
    key: string
    value: AdminCacheEntry
  }
  auditLog: {
    key: string
    value: LocalAuditLog
    indexes: {
      'by-clinic': string
      'by-subject': string
      'by-clinic-sync': [string, string]
      'by-sync': string
    }
  }
  auditCursors: {
    key: string
    value: AuditCursorEntry
  }
  trainingCalendarLinks: {
    key: string
    value: TrainingCalendarLink
    indexes: {
      'by-origin': string
    }
  }
}

const DB_NAME = 'packagebackend-offline'
const DB_VERSION = 22

let dbInstance: IDBPDatabase<PackageBackEndDB> | null = null

export async function getDb(): Promise<IDBPDatabase<PackageBackEndDB>> {
  if (dbInstance) return dbInstance

  let upgradedFrom = -1

  dbInstance = await openDB<PackageBackEndDB>(dbName(DB_NAME), DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, transaction) {
      upgradedFrom = oldVersion
      if (oldVersion < 1) {
        const notesStore = (db as any).createObjectStore('notes', { keyPath: 'id' })
        notesStore.createIndex('by-user', 'user_id')
        notesStore.createIndex('by-sync-status', '_sync_status')
        notesStore.createIndex('by-user-sync', ['user_id', '_sync_status'])
      } else if (oldVersion < 2) {
        const notesStore = (transaction as any).objectStore('notes')
        if (notesStore.indexNames.contains('by-synced')) {
          notesStore.deleteIndex('by-synced')
        }
        if (!notesStore.indexNames.contains('by-sync-status')) {
          notesStore.createIndex('by-sync-status', '_sync_status')
        }
        if (!notesStore.indexNames.contains('by-user-sync')) {
          notesStore.createIndex('by-user-sync', ['user_id', '_sync_status'])
        }
      }

      if (oldVersion < 1) {
        const syncStore = db.createObjectStore('syncQueue', { keyPath: 'id' })
        syncStore.createIndex('by-status', 'status')
        syncStore.createIndex('by-user', 'user_id')
        syncStore.createIndex('by-user-status', ['user_id', 'status'])
      } else if (oldVersion < 2) {
        const syncStore = transaction.objectStore('syncQueue')
        if (!syncStore.indexNames.contains('by-user-status')) {
          syncStore.createIndex('by-user-status', ['user_id', 'status'])
        }
      }

      if (oldVersion < 1) {
        const trainingStore = db.createObjectStore('trainingCompletions', { keyPath: 'id' })
        trainingStore.createIndex('by-user', 'user_id')
        trainingStore.createIndex('by-training-item', 'training_item_id')
      }

      if (oldVersion < 3) {
        const trainingStore = transaction.objectStore('trainingCompletions')

        if (!trainingStore.indexNames.contains('by-user-type')) {
          trainingStore.createIndex('by-user-type', ['user_id', 'completion_type'])
        }
        if (!trainingStore.indexNames.contains('by-user-sync')) {
          trainingStore.createIndex('by-user-sync', ['user_id', '_sync_status'])
        }
      }

      if (oldVersion < 4) {
        const itemsStore = db.createObjectStore('propertyItems', { keyPath: 'id' })
        itemsStore.createIndex('by-clinic', 'clinic_id')
        itemsStore.createIndex('by-holder', 'current_holder_id')
        itemsStore.createIndex('by-parent', 'parent_item_id')
        itemsStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])

        const locationsStore = db.createObjectStore('propertyLocations', { keyPath: 'id' })
        locationsStore.createIndex('by-clinic', 'clinic_id')
        locationsStore.createIndex('by-parent', 'parent_id')

        const discrepanciesStore = db.createObjectStore('propertyDiscrepancies', { keyPath: 'id' })
        discrepanciesStore.createIndex('by-responsible', 'responsible_holder_id')
        discrepanciesStore.createIndex('by-item', 'item_id')
        discrepanciesStore.createIndex('by-status', 'status')
      }

      if (oldVersion < 5) {
        const tagsStore = db.createObjectStore('locationTags', { keyPath: 'id' })
        tagsStore.createIndex('by-location', 'location_id')
      }

      if (oldVersion < 6) {
        const overlaysStore = db.createObjectStore('mapOverlays', { keyPath: 'id' })
        overlaysStore.createIndex('by-clinic', 'clinic_id')
        overlaysStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])
      }

      if (oldVersion < 7) {
        db.createObjectStore('cachedTiles', { keyPath: 'key' })
        db.createObjectStore('tileMetadata', { keyPath: 'overlayId' })
      }

      if (oldVersion < 9) {
        if (!db.objectStoreNames.contains('trackBuffer')) {
          db.createObjectStore('trackBuffer', { keyPath: 'overlayId' })
        }
      }

      if (oldVersion < 11) {
        if (!db.objectStoreNames.contains('importedBasemapMeta')) {
          db.createObjectStore('importedBasemapMeta', { keyPath: 'sourceId' })
        }
        if (!db.objectStoreNames.contains('importedBasemapTiles')) {
          db.createObjectStore('importedBasemapTiles', { keyPath: 'key' })
        }
      }

      if (oldVersion < 12) {
        dropLegacyStore(db, 'mapPhotos')
      }


      if (oldVersion < 8) {
        db.createObjectStore('featureVoteCycles', { keyPath: 'id' })

        const candStore = db.createObjectStore('featureVoteCandidates', { keyPath: 'id' })
        candStore.createIndex('by-cycle', 'cycle_id')

        const votesStore = db.createObjectStore('featureVotes', { keyPath: 'id' })
        votesStore.createIndex('by-user', 'user_id')
        votesStore.createIndex('by-cycle', 'cycle_id')
        votesStore.createIndex('by-user-cycle', ['user_id', 'cycle_id'])

        const suggStore = db.createObjectStore('featureVoteSuggestions', { keyPath: 'id' })
        suggStore.createIndex('by-user', 'user_id')
        suggStore.createIndex('by-status', 'status')
      }

      if (oldVersion < 14) {
        db.createObjectStore('adminCache', { keyPath: 'key' })
      }

      if (oldVersion < 15) {
        const auditStore = db.createObjectStore('auditLog', { keyPath: 'id' })
        auditStore.createIndex('by-clinic', 'clinic_id')
        auditStore.createIndex('by-subject', 'subject_id')
        auditStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])
      }

      if (oldVersion < 16) {
        const linkStore = db.createObjectStore('trainingCalendarLinks', { keyPath: 'key' })
        linkStore.createIndex('by-origin', 'origin_id')
      }

      if (oldVersion < 17) {
        const custodyStore = db.createObjectStore('custodyLedger', { keyPath: 'id' })
        custodyStore.createIndex('by-item', 'item_id')
        custodyStore.createIndex('by-clinic', 'clinic_id')
        custodyStore.createIndex('by-holder', 'to_holder_id')
      }

      if (oldVersion < 18) {
        db.createObjectStore('locationTagCanvasMeta', { keyPath: 'location_id' })
      }

      if (oldVersion < 19) {
        db.createObjectStore('echelonSummaries', { keyPath: 'source_clinic_id' })
      }

      if (oldVersion < 20) {
        db.createObjectStore('auditCursors', { keyPath: 'key' })
      }

      if (oldVersion < 21) {
        transaction.objectStore('auditLog').createIndex('by-sync', '_sync_status')
      }

    },
  })

  try {
    if ((await dbInstance.count('locationTags')) > 0) await foldLegacyLocationTags()
  } catch (e) {
    logger.warn('Legacy location tag fold failed:', e)
  }

  if (upgradedFrom >= 0 && upgradedFrom < 3) {
    try {
      const tx = dbInstance.transaction('trainingCompletions', 'readwrite')
      const store = tx.objectStore('trainingCompletions')
      const allItems = await store.getAll()

      for (const item of allItems) {
        const raw = item as unknown as Record<string, unknown>
        if ('_synced' in raw && !('_sync_status' in raw && raw._sync_status)) {
          const wasSynced = raw._synced as boolean
          const migrated: LocalTrainingCompletion = {
            id: item.id,
            user_id: item.user_id,
            training_item_id: item.training_item_id,
            completed: item.completed ?? true,
            completed_at: item.completed_at ?? null,
            completion_type: (item as LocalTrainingCompletion).completion_type ?? 'read',
            result: (item as LocalTrainingCompletion).result ?? 'GO',
            supervisor_id: (item as LocalTrainingCompletion).supervisor_id ?? null,
            step_results: (item as LocalTrainingCompletion).step_results ?? null,
            supervisor_notes: (item as LocalTrainingCompletion).supervisor_notes ?? null,
            due_date: (item as LocalTrainingCompletion).due_date ?? null,
            calendar_origin_id: (item as LocalTrainingCompletion).calendar_origin_id ?? null,
            created_at: item.created_at,
            updated_at: item.updated_at,
            _sync_status: wasSynced ? 'synced' : 'pending',
            _sync_retry_count: 0,
            _last_sync_error: null,
            _last_sync_error_message: null,
          }
          await store.put(migrated)
        }
      }

      await tx.done
    } catch (err) {
      logger.warn('Training completions v2→v3 migration error (non-fatal):', err)
    }
  }

  return dbInstance
}



async function encryptPayload(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const encrypted = await encryptString(JSON.stringify(payload))
    return { _encrypted: encrypted }
  } catch {
    return payload
  }
}

async function decryptPayload(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (typeof payload._encrypted === 'string') {
    try {
      const decrypted = await decryptString(payload._encrypted)
      return JSON.parse(decrypted) as Record<string, unknown>
    } catch {
      return payload
    }
  }
  return payload
}

async function decryptQueueItem(item: SyncQueueItem): Promise<SyncQueueItem> {
  return { ...item, payload: await decryptPayload(item.payload) }
}


export async function addToSyncQueue(
  item: Omit<SyncQueueItem, 'id' | 'created_at' | 'synced_at' | 'status' | 'retry_count' | 'last_error' | 'next_retry_at'>
): Promise<SyncQueueItem> {
  const db = await getDb()

  const allPending = await db.getAllFromIndex('syncQueue', 'by-user-status', [item.user_id, 'pending'])
  const existing = allPending.find(
    (q) => q.record_id === item.record_id && q.table_name === item.table_name
  )

  if (existing) {
    if (existing.action === 'create' && item.action === 'delete') {
      await db.delete('syncQueue', existing.id)
      return { ...existing, payload: item.payload, status: 'synced' }
    }

    if ((existing.action === 'create' || existing.action === 'update') && item.action === 'update') {
      const existingPayload = await decryptPayload(existing.payload)
      const mergedPayload = { ...existingPayload, ...item.payload }
      existing.payload = await encryptPayload(mergedPayload)
      existing.created_at = new Date().toISOString()
      await db.put('syncQueue', existing)
      return { ...existing, payload: mergedPayload }
    }

    existing.action = item.action
    existing.payload = await encryptPayload(item.payload)
    existing.created_at = new Date().toISOString()
    await db.put('syncQueue', existing)
    return { ...existing, payload: item.payload }
  }

  const encryptedPayload = await encryptPayload(item.payload)
  const queueItem: SyncQueueItem = {
    ...item,
    payload: encryptedPayload,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    synced_at: null,
    status: 'pending',
    retry_count: 0,
    last_error: null,
    next_retry_at: null,
  }
  await db.put('syncQueue', queueItem)
  return { ...queueItem, payload: item.payload }
}

export async function removeSyncQueueItemsForRecord(
  userId: string,
  tableName: string,
  recordId: string,
): Promise<number> {
  const db = await getDb()
  let removed = 0
  for (const status of ['pending', 'failed'] as const) {
    const items = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, status])
    for (const it of items) {
      if (it.table_name === tableName && it.record_id === recordId) {
        await db.delete('syncQueue', it.id)
        removed++
      }
    }
  }
  return removed
}

export async function getPendingSyncItems(userId: string): Promise<SyncQueueItem[]> {
  const db = await getDb()
  const items = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, 'pending'])
  const decrypted = await Promise.all(items.map(decryptQueueItem))
  return decrypted.sort((a, b) =>
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
}

export async function getFailedSyncItems(userId: string): Promise<SyncQueueItem[]> {
  const db = await getDb()
  const items = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, 'failed'])
  return Promise.all(items.map(decryptQueueItem))
}

export async function markSyncItemSynced(itemId: string): Promise<void> {
  const db = await getDb()
  const item = await db.get('syncQueue', itemId)
  if (item) {
    item.status = 'synced'
    item.synced_at = new Date().toISOString()
    await db.put('syncQueue', item)
  }
}

export async function markSyncItemFailed(itemId: string, error?: string, nextRetryAt?: string): Promise<void> {
  const db = await getDb()
  const item = await db.get('syncQueue', itemId)
  if (item) {
    item.status = 'failed'
    item.retry_count = (item.retry_count || 0) + 1
    item.last_error = error || 'Unknown error'
    item.next_retry_at = nextRetryAt || null
    await db.put('syncQueue', item)
  }
}

export async function resetFailedItemsForRetry(
  userId: string,
  maxRetries: number = 5
): Promise<number> {
  const db = await getDb()
  const failedItems = await getFailedSyncItems(userId)
  let resetCount = 0
  const now = Date.now()

  const tx = db.transaction('syncQueue', 'readwrite')
  const store = tx.objectStore('syncQueue')

  for (const item of failedItems) {
    if (item.retry_count < maxRetries) {
      if (item.next_retry_at) {
        const retryTime = new Date(item.next_retry_at).getTime()
        if (retryTime > now) {
          continue
        }
      }
      item.status = 'pending'
      await store.put(item)
      resetCount++
    }
  }

  await tx.done
  return resetCount
}

export async function getNextRetryTime(userId: string, maxRetries: number = 5): Promise<number | null> {
  const db = await getDb()
  const failedItems = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, 'failed'])
  let soonest: number | null = null

  for (const item of failedItems) {
    if (item.retry_count < maxRetries && item.next_retry_at) {
      const retryTime = new Date(item.next_retry_at).getTime()
      if (soonest === null || retryTime < soonest) {
        soonest = retryTime
      }
    }
  }

  return soonest
}

export async function resetAllFailedItems(userId: string): Promise<number> {
  const db = await getDb()
  const failedItems = await getFailedSyncItems(userId)
  if (failedItems.length === 0) return 0

  let resetCount = 0
  const tx = db.transaction('syncQueue', 'readwrite')
  const store = tx.objectStore('syncQueue')

  for (const item of failedItems) {
    item.status = 'pending'
    item.retry_count = 0
    item.next_retry_at = null
    await store.put(item)
    resetCount++
  }

  await tx.done
  return resetCount
}

export async function cleanupSyncedItems(maxAgeMs: number = 7 * 24 * 60 * 60 * 1000): Promise<number> {
  const db = await getDb()
  const tx = db.transaction('syncQueue', 'readwrite')
  const store = tx.objectStore('syncQueue')
  const allItems = await store.getAll()
  let removed = 0

  const cutoff = Date.now() - maxAgeMs
  for (const item of allItems) {
    if (
      item.status === 'synced'
      && item.synced_at
      && new Date(item.synced_at).getTime() < cutoff
    ) {
      await store.delete(item.id)
      removed++
    }
  }

  await tx.done
  return removed
}



export async function putEchelonSummary(summary: EchelonReadinessSummary): Promise<void> {
  const db = await getDb()
  await db.put('echelonSummaries', {
    ...summary,
    received_at: summary.received_at ?? new Date().toISOString(),
  })
}

export async function getEchelonSummaries(
  sourceClinicIds?: string[],
): Promise<EchelonReadinessSummary[]> {
  const db = await getDb()
  const all = await db.getAll('echelonSummaries')
  if (!sourceClinicIds) return all
  const wanted = new Set(sourceClinicIds)
  return all.filter((s) => wanted.has(s.source_clinic_id))
}

export async function getLocalTrainingCompletions(userId: string): Promise<LocalTrainingCompletion[]> {
  const db = await getDb()
  return db.getAllFromIndex('trainingCompletions', 'by-user', userId)
}

export async function saveLocalTrainingCompletion(
  completion: LocalTrainingCompletion
): Promise<void> {
  const db = await getDb()
  await db.put('trainingCompletions', completion)
}

export async function hardDeleteLocalTrainingCompletion(completionId: string): Promise<void> {
  const db = await getDb()
  await db.delete('trainingCompletions', completionId)
}

export async function updateTrainingCompletionSyncStatus(
  completionId: string,
  status: TrainingCompletionSyncStatus,
  errorMessage?: string
): Promise<void> {
  const db = await getDb()
  const completion = await db.get('trainingCompletions', completionId)
  if (!completion) return

  completion._sync_status = status
  if (status === 'error') {
    completion._sync_retry_count = (completion._sync_retry_count || 0) + 1
    completion._last_sync_error = new Date().toISOString()
    completion._last_sync_error_message = errorMessage || 'Unknown error'
  } else if (status === 'synced') {
    completion._sync_retry_count = 0
    completion._last_sync_error = null
    completion._last_sync_error_message = null
  }

  await db.put('trainingCompletions', completion)
}


export async function getLocalAuditLogs(clinicId: string): Promise<LocalAuditLog[]> {
  const db = await getDb()
  return db.getAllFromIndex('auditLog', 'by-clinic', clinicId)
}

export async function getLocalAuditLogsByDomain(domain: string): Promise<LocalAuditLog[]> {
  const db = await getDb()
  const rows = await db.getAll('auditLog')
  return rows
    .filter((r) => r.domain === domain)
    .sort(byAuditTime)
}

export function byAuditTime(a: LocalAuditLog, b: LocalAuditLog): number {
  const d = new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
  if (d !== 0) return d
  const c = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  return c !== 0 ? c : a.id.localeCompare(b.id)
}

export async function getAllLocalAuditLogs(): Promise<LocalAuditLog[]> {
  const db = await getDb()
  return db.getAll('auditLog')
}

export async function getLocalAuditLogsBySubject(subjectId: string): Promise<LocalAuditLog[]> {
  const db = await getDb()
  const rows = await db.getAllFromIndex('auditLog', 'by-subject', subjectId)
  return rows.sort(byAuditTime)
}

export async function getLocalAuditLog(eventId: string): Promise<LocalAuditLog | undefined> {
  const db = await getDb()
  return db.get('auditLog', eventId)
}

export async function saveLocalAuditLog(event: LocalAuditLog): Promise<void> {
  const db = await getDb()
  await db.put('auditLog', event)
}

export async function deleteLocalAuditLog(eventId: string): Promise<void> {
  const db = await getDb()
  await db.delete('auditLog', eventId)
}

export async function updateAuditLogSyncStatus(
  eventId: string,
  status: TrainingCompletionSyncStatus,
  errorMessage?: string
): Promise<void> {
  const db = await getDb()
  const event = await db.get('auditLog', eventId)
  if (!event) return

  event._sync_status = status
  if (status === 'error') {
    event._sync_retry_count = (event._sync_retry_count || 0) + 1
    event._last_sync_error = new Date().toISOString()
    event._last_sync_error_message = errorMessage || 'Unknown error'
  } else if (status === 'synced') {
    event._sync_retry_count = 0
    event._last_sync_error = null
    event._last_sync_error_message = null
  }

  await db.put('auditLog', event)
}


function trainingLinkKey(userId: string, trainingItemId: string, completionType: string): string {
  return `${userId}:${trainingItemId}:${completionType}`
}

export async function setTrainingCalendarLink(
  userId: string, trainingItemId: string, completionType: string, originId: string,
): Promise<void> {
  const db = await getDb()
  await db.put('trainingCalendarLinks', {
    key: trainingLinkKey(userId, trainingItemId, completionType),
    origin_id: originId,
    user_id: userId,
    training_item_id: trainingItemId,
    completion_type: completionType,
  })
}

export async function getTrainingCalendarLink(
  userId: string, trainingItemId: string, completionType: string,
): Promise<TrainingCalendarLink | null> {
  const db = await getDb()
  return (await db.get('trainingCalendarLinks', trainingLinkKey(userId, trainingItemId, completionType))) ?? null
}

export async function relinkTrainingCalendarOrigin(oldOriginId: string, newOriginId: string): Promise<void> {
  const db = await getDb()
  const rows = await db.getAllFromIndex('trainingCalendarLinks', 'by-origin', oldOriginId)
  if (rows.length === 0) return
  const tx = db.transaction('trainingCalendarLinks', 'readwrite')
  for (const r of rows) {
    r.origin_id = newOriginId
    await tx.store.put(r)
  }
  await tx.done
}

export async function getTrainingCalendarLinksByOrigin(originId: string): Promise<TrainingCalendarLink[]> {
  const db = await getDb()
  return db.getAllFromIndex('trainingCalendarLinks', 'by-origin', originId)
}

export async function deleteTrainingCalendarLink(
  userId: string, trainingItemId: string, completionType: string,
): Promise<void> {
  const db = await getDb()
  await db.delete('trainingCalendarLinks', trainingLinkKey(userId, trainingItemId, completionType))
}


export async function getLocalPropertyItems(clinicId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-clinic', clinicId)
}

export async function getAllLocalPropertyItems(): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAll('propertyItems')
}

export async function saveLocalPropertyItem(item: LocalPropertyItem): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('propertyItems', 'readwrite')
  const existing = await tx.store.get(item.id)
  await tx.store.put(mergeItemLayout(existing, item))
  await tx.done
}

export async function deleteLocalPropertyItem(itemId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyItems', itemId)
}

export async function getLocalPropertyItemsByHolder(holderId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-holder', holderId)
}

export async function getLocalPropertySubItems(parentId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-parent', parentId)
}


export async function getLocalPropertyLocations(clinicId: string): Promise<LocalPropertyLocation[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyLocations', 'by-clinic', clinicId)
}

export async function getAllLocalPropertyLocations(): Promise<LocalPropertyLocation[]> {
  const db = await getDb()
  return db.getAll('propertyLocations')
}

export async function saveLocalPropertyLocation(location: LocalPropertyLocation): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('propertyLocations', 'readwrite')
  const existing = await tx.store.get(location.id)
  await tx.store.put(mergeLocationLayout(existing, location))
  await tx.done
}

export async function deleteLocalPropertyLocation(locationId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyLocations', locationId)
}


function inClinic(row: { clinic_id: string; target_clinic_ids?: string[] }, clinicId: string): boolean {
  return row.clinic_id === clinicId || (row.target_clinic_ids?.includes(clinicId) ?? false)
}

async function readClinicLayoutRows(clinicIds: Set<string>): Promise<{ locs: LocalPropertyLocation[]; items: LocalPropertyItem[] }> {
  const db = await getDb()
  const tx = db.transaction(['propertyLocations', 'propertyItems'], 'readonly')
  const allLocs = await tx.objectStore('propertyLocations').getAll()
  const items = await tx.objectStore('propertyItems').getAll()
  await tx.done
  const locs = allLocs.filter((l) => [...clinicIds].some((c) => inClinic(l, c)))
  return { locs, items }
}

async function readCanvasTags(canvasIds: string[]): Promise<Map<string, LocationTag[]>> {
  const db = await getDb()
  const clinics = new Set<string>()
  for (const id of canvasIds) {
    const canvas = await db.get('propertyLocations', id)
    if (canvas) clinics.add(canvas.clinic_id)
  }
  const { locs, items } = await readClinicLayoutRows(clinics)
  const all = new Map<string, LocationTag[]>()
  for (const c of clinics) {
    const clinicLocs = locs.filter((l) => inClinic(l, c))
    const ids = new Set(clinicLocs.map((l) => l.id))
    const root = findRoot(clinicLocs, c)
    const built = buildCanvasTags(clinicLocs, items.filter((i) => i.location_id && ids.has(i.location_id)), root?.id ?? null)
    for (const [k, v] of built) all.set(k, v)
  }
  const out = new Map<string, LocationTag[]>()
  for (const id of canvasIds) out.set(id, all.get(id) ?? [])
  return out
}

export async function getLocalLocationTags(locationId: string): Promise<LocationTag[]> {
  return (await readCanvasTags([locationId])).get(locationId) ?? []
}

export async function getLocalLocationTagsBatch(locationIds: string[]): Promise<Map<string, LocationTag[]>> {
  return readCanvasTags(locationIds)
}

export interface CanvasLayoutDiff {
  locations: Map<string, Partial<LocalPropertyLocation>>
  items: Map<string, Partial<LocalPropertyItem>>
}

export interface CanvasLayoutOptions {
  layoutAt?: string
  clearable?: Set<string> | null
}

export async function diffCanvasLayout(canvasId: string, tags: LocationTag[], opts: CanvasLayoutOptions = {}): Promise<CanvasLayoutDiff> {
  const db = await getDb()
  const diff: CanvasLayoutDiff = { locations: new Map(), items: new Map() }
  const canvas = await db.get('propertyLocations', canvasId)
  if (!canvas) return diff
  const { locs: clinicLocs, items } = await readClinicLayoutRows(new Set([canvas.clinic_id]))
  const rootId = findRoot(clinicLocs, canvas.clinic_id)?.id ?? null
  const computed = placeUnplacedLocations(clinicLocs, rootId)
  const canvasGeom = computed.get(canvasId) ? { ...canvas, ...computed.get(canvasId) } : canvas
  const canvasItems = items.filter((i) => i.location_id === canvasId && !i.deleted_at)
  const slots = effectiveSlots(canvasItems)
  const locById = new Map(clinicLocs.map((l) => [l.id, l]))
  const itemById = new Map(items.map((i) => [i.id, i]))
  const at = (existing: string | null | undefined) => opts.layoutAt ?? nextLayoutAt(existing)
  const seenLocs = new Set<string>()
  const seenItems = new Set<string>()
  for (const tag of tags) {
    if (tag.target_type === 'location') {
      const loc = locById.get(tag.target_id)
      if (!loc) continue
      seenLocs.add(loc.id)
      if (!(tag.width ?? 0) || !(tag.height ?? 0)) continue
      const g = cmFromTag(tag, canvasGeom)
      const shape = tag.rects ?? null
      if (loc.px_cm == null && isCalcTag(tag)) {
        const calc = computed.get(loc.id)
        if (calc && sameCm(calc, g) && !shape) continue
      }
      if (loc.px_cm === g.px_cm && loc.py_cm === g.py_cm && loc.w_cm === g.w_cm && loc.d_cm === g.d_cm && sameShape(loc.shape, shape)) continue
      diff.locations.set(loc.id, { ...g, shape, placed: 'user', layout_at: at(loc.layout_at) })
    } else {
      const item = itemById.get(tag.target_id)
      if (!item) continue
      seenItems.add(item.id)
      const p = pinFromTag(tag, canvasGeom)
      if (item.pin_x_cm == null && isCalcTag(tag)) {
        const slot = slots.get(item.id)
        if (slot != null) {
          const calc = pinFromTag(slotPinFraction(slot), canvasGeom)
          if (calc.pin_x_cm === p.pin_x_cm && calc.pin_y_cm === p.pin_y_cm) continue
        }
      }
      if (item.pin_x_cm === p.pin_x_cm && item.pin_y_cm === p.pin_y_cm) continue
      diff.items.set(item.id, { ...p, placed: 'user', layout_at: at(item.layout_at) })
    }
  }
  const clearable = opts.clearable === undefined ? null : opts.clearable
  const mayClear = (id: string) => clearable === null || clearable.has(id)
  if (opts.clearable !== undefined && opts.clearable !== null && opts.clearable.size === 0) return diff
  for (const loc of clinicLocs) {
    if (seenLocs.has(loc.id) || loc.px_cm == null || !mayClear(loc.id)) continue
    if (canvasIdOf(loc, rootId) !== canvasId) continue
    diff.locations.set(loc.id, { px_cm: null, py_cm: null, w_cm: null, d_cm: null, shape: null, placed: null, layout_at: at(loc.layout_at) })
  }
  for (const item of canvasItems) {
    if (seenItems.has(item.id) || item.pin_x_cm == null || !mayClear(item.id)) continue
    diff.items.set(item.id, { pin_x_cm: null, pin_y_cm: null, placed: null, layout_at: at(item.layout_at) })
  }
  return diff
}

export async function applyCanvasLayoutLocally(diff: CanvasLayoutDiff): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['propertyLocations', 'propertyItems'], 'readwrite')
  const locStore = tx.objectStore('propertyLocations')
  const itemStore = tx.objectStore('propertyItems')
  for (const [id, patch] of diff.locations) {
    const existing = await locStore.get(id)
    if (existing) await locStore.put(mergeLocationLayout(existing, { ...existing, ...patch }))
  }
  for (const [id, patch] of diff.items) {
    const existing = await itemStore.get(id)
    if (existing) await itemStore.put(mergeItemLayout(existing, { ...existing, ...patch }))
  }
  await tx.done
}

export async function saveLocalLocationTags(locationId: string, tags: LocationTag[], layoutAt: string): Promise<boolean> {
  const diff = await diffCanvasLayout(locationId, tags, { layoutAt, clearable: new Set() })
  if (diff.locations.size === 0 && diff.items.size === 0) return false
  await applyCanvasLayoutLocally(diff)
  return true
}

async function foldLegacyLocationTags(): Promise<void> {
  const db = await getDb()
  const tags = await db.getAll('locationTags')
  if (tags.length === 0) return
  const metas = await db.getAll('locationTagCanvasMeta')
  const versionOf = new Map(metas.map((m) => [m.location_id, m.version]))
  const byCanvas = new Map<string, LocationTag[]>()
  for (const t of tags) {
    const list = byCanvas.get(t.location_id)
    if (list) list.push(t)
    else byCanvas.set(t.location_id, [t])
  }
  const allLocs = await db.getAll('propertyLocations')
  const locById = new Map(allLocs.map((l) => [l.id, l]))
  const depthOf = (id: string): number => {
    let d = 0
    let cur = locById.get(id)
    while (cur && d < 64) {
      if (cur.parent_id == null) return isRootLocation(cur) ? d : d + 1
      d++
      cur = locById.get(cur.parent_id)
    }
    return d
  }
  const ordered = [...byCanvas.keys()].sort((x, y) => depthOf(x) - depthOf(y))
  for (const canvasId of ordered) {
    if (!locById.has(canvasId)) continue
    const v = versionOf.get(canvasId)
    const diff = await diffCanvasLayout(canvasId, byCanvas.get(canvasId)!, {
      layoutAt: new Date(v && v > 0 ? v : 0).toISOString(),
      clearable: new Set(),
    })
    for (const [id] of [...diff.locations]) {
      const cur = await db.get('propertyLocations', id)
      if (cur && cur.px_cm != null) diff.locations.delete(id)
    }
    for (const [id] of [...diff.items]) {
      const cur = await db.get('propertyItems', id)
      if (cur && cur.pin_x_cm != null) diff.items.delete(id)
    }
    await applyCanvasLayoutLocally(diff)
  }
  const tx = db.transaction(['locationTags', 'locationTagCanvasMeta', 'syncQueue'], 'readwrite')
  await tx.objectStore('locationTags').clear()
  await tx.objectStore('locationTagCanvasMeta').clear()
  const q = tx.objectStore('syncQueue')
  let cursor = await q.openCursor()
  while (cursor) {
    if (cursor.value.table_name === 'location_tags') await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}


export async function getLocalDiscrepancies(holderId: string): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyDiscrepancies', 'by-responsible', holderId)
}

export async function getLocalDiscrepanciesByStatus(status: string): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyDiscrepancies', 'by-status', status)
}

export async function getAllLocalDiscrepancies(): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAll('propertyDiscrepancies')
}

export async function saveLocalDiscrepancy(discrepancy: LocalDiscrepancy): Promise<void> {
  const db = await getDb()
  await db.put('propertyDiscrepancies', discrepancy)
}

export async function deleteLocalDiscrepancy(discrepancyId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyDiscrepancies', discrepancyId)
}


export async function getLocalCustodyByClinic(clinicId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAllFromIndex('custodyLedger', 'by-clinic', clinicId)
}

export async function getLocalCustodyByItem(itemId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAllFromIndex('custodyLedger', 'by-item', itemId)
}

export async function getAllLocalCustody(): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAll('custodyLedger')
}

export async function getLocalCustodyByReceipt(handReceiptId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  const all = await db.getAll('custodyLedger')
  return all.filter((r) => r.hand_receipt_id === handReceiptId)
}

export async function saveLocalCustodyEntry(entry: LocalCustodyEntry): Promise<void> {
  const db = await getDb()
  await db.put('custodyLedger', entry)
}

export async function deleteLocalCustody(entryId: string): Promise<void> {
  const db = await getDb()
  await db.delete('custodyLedger', entryId)
}


export async function getLocalMapOverlays(clinicId: string): Promise<LocalMapOverlay[]> {
  const db = await getDb()
  return db.getAllFromIndex('mapOverlays', 'by-clinic', clinicId)
}

export async function getAllLocalMapOverlays(): Promise<LocalMapOverlay[]> {
  const db = await getDb()
  return db.getAll('mapOverlays')
}

export async function getLocalMapOverlay(overlayId: string): Promise<LocalMapOverlay | undefined> {
  const db = await getDb()
  return db.get('mapOverlays', overlayId)
}

export async function saveLocalMapOverlay(overlay: LocalMapOverlay): Promise<void> {
  const db = await getDb()
  await db.put('mapOverlays', overlay)
}

export async function deleteLocalMapOverlay(overlayId: string): Promise<void> {
  const db = await getDb()
  await db.delete('mapOverlays', overlayId)
}

export async function purgeClinicScopedData(clinicId: string): Promise<void> {
  const db = await getDb()

  let itemIds: string[] = []
  let locationIds: string[] = []
  try {
    itemIds = (await db.getAllKeysFromIndex('propertyItems', 'by-clinic', clinicId)).map(String)
    locationIds = (await db.getAllKeysFromIndex('propertyLocations', 'by-clinic', clinicId)).map(String)
  } catch (e) {
    logger.warn(`Failed to read property ids for clinic ${clinicId}:`, e)
  }

  if (itemIds.length > 0) {
    try {
      const tx = db.transaction('propertyDiscrepancies', 'readwrite')
      for (const itemId of itemIds) {
        const ids = await tx.store.index('by-item').getAllKeys(itemId)
        for (const id of ids) tx.store.delete(id)
      }
      await tx.done
    } catch (e) {
      logger.warn(`Failed to purge propertyDiscrepancies for clinic ${clinicId}:`, e)
    }
  }

  if (locationIds.length > 0) {
    try {
      const tx = db.transaction(['locationTags', 'locationTagCanvasMeta'], 'readwrite')
      const tags = tx.objectStore('locationTags')
      const meta = tx.objectStore('locationTagCanvasMeta')
      for (const locationId of locationIds) {
        const ids = await tags.index('by-location').getAllKeys(locationId)
        for (const id of ids) tags.delete(id)
        meta.delete(locationId)
      }
      await tx.done
    } catch (e) {
      logger.warn(`Failed to purge location tags for clinic ${clinicId}:`, e)
    }
  }

  try {
    const summaries = await db.getAll('echelonSummaries')
    const stale = summaries.filter((s) => s.source_clinic_id === clinicId || s.parent_clinic_id === clinicId)
    if (stale.length > 0) {
      const tx = db.transaction('echelonSummaries', 'readwrite')
      for (const s of stale) tx.store.delete(s.source_clinic_id)
      await tx.done
    }
  } catch (e) {
    logger.warn(`Failed to purge echelonSummaries for clinic ${clinicId}:`, e)
  }

  const stores = ['mapOverlays', 'propertyItems', 'propertyLocations', 'custodyLedger', 'auditLog'] as const
  for (const storeName of stores) {
    try {
      const ids = await db.getAllKeysFromIndex(storeName, 'by-clinic', clinicId)
      if (ids.length === 0) continue
      const tx = db.transaction(storeName, 'readwrite')
      for (const id of ids) tx.store.delete(id)
      await tx.done
      logger.info(`Evicted ${ids.length} ${storeName} rows for clinic ${clinicId}`)
    } catch (e) {
      logger.warn(`Failed to purge ${storeName} for clinic ${clinicId}:`, e)
    }
  }

  try {
    const keys = await db.getAllKeys('auditCursors')
    const stale = keys.filter((k) => String(k).includes(clinicId))
    if (stale.length > 0) {
      const tx = db.transaction('auditCursors', 'readwrite')
      for (const k of stale) tx.store.delete(k)
      await tx.done
    }
  } catch (e) {
    logger.warn(`Failed to purge audit cursors for clinic ${clinicId}:`, e)
  }
}


export async function clearTileCache(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['cachedTiles', 'tileMetadata'], 'readwrite')
  await tx.objectStore('cachedTiles').clear()
  await tx.objectStore('tileMetadata').clear()
  await tx.done
  logger.info('Cleared tile cache from IndexedDB')
}

export async function clearAllUserData(): Promise<void> {
  const db = await getDb()
  const wanted = [
    'syncQueue', 'trainingCompletions',
    'auditLog', 'auditCursors', 'trainingCalendarLinks',
    'propertyItems', 'propertyLocations', 'propertyDiscrepancies', 'custodyLedger',
    'locationTags', 'locationTagCanvasMeta', 'mapOverlays', 'cachedTiles', 'tileMetadata',
    'adminCache', 'echelonSummaries', 'trackBuffer',
    'featureVoteCycles', 'featureVoteCandidates', 'featureVotes', 'featureVoteSuggestions',
  ] as const
  const stores = wanted.filter(s => db.objectStoreNames.contains(s))
  const missing = wanted.filter(s => !db.objectStoreNames.contains(s))
  if (missing.length) logger.warn(`clearAllUserData: stores missing from IndexedDB, skipped: ${missing.join(', ')}`)
  const tx = db.transaction(stores, 'readwrite')
  await Promise.all([...stores.map(s => tx.objectStore(s).clear()), tx.done])
  logger.info('Cleared all user data from IndexedDB')
}



export async function getAdminCache(key: string): Promise<AdminCacheEntry | null> {
  try {
    const db = await getDb()
    return (await db.get('adminCache', key)) ?? null
  } catch (error) {
    logger.error('getAdminCache failed:', error)
    return null
  }
}

export async function putAdminCache(key: string, rows: unknown[], hwm: string | null): Promise<void> {
  try {
    const db = await getDb()
    await db.put('adminCache', { key, rows, hwm, ts: Date.now() })
  } catch (error) {
    logger.error('putAdminCache failed:', error)
  }
}

export async function clearAdminCache(key: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('adminCache', key)
  } catch (error) {
    logger.error('clearAdminCache failed:', error)
  }
}

export async function getLocalFeatureVoteCycles(): Promise<LocalFeatureVoteCycle[]> {
  const db = await getDb()
  return db.getAll('featureVoteCycles')
}

export async function saveLocalFeatureVoteCycle(cycle: LocalFeatureVoteCycle): Promise<void> {
  const db = await getDb()
  await db.put('featureVoteCycles', cycle)
}

export async function deleteLocalFeatureVoteCycle(cycleId: string): Promise<void> {
  const db = await getDb()
  await db.delete('featureVoteCycles', cycleId)
}

export async function getLocalFeatureVoteCandidates(cycleId: string): Promise<LocalFeatureVoteCandidate[]> {
  const db = await getDb()
  return db.getAllFromIndex('featureVoteCandidates', 'by-cycle', cycleId)
}

export async function saveLocalFeatureVoteCandidate(candidate: LocalFeatureVoteCandidate): Promise<void> {
  const db = await getDb()
  await db.put('featureVoteCandidates', candidate)
}

export async function deleteLocalFeatureVoteCandidate(candidateId: string): Promise<void> {
  const db = await getDb()
  await db.delete('featureVoteCandidates', candidateId)
}

export async function getLocalFeatureVotesByCycle(cycleId: string): Promise<LocalFeatureVote[]> {
  const db = await getDb()
  return db.getAllFromIndex('featureVotes', 'by-cycle', cycleId)
}

export async function getLocalFeatureVoteForUserCycle(userId: string, cycleId: string): Promise<LocalFeatureVote | undefined> {
  const db = await getDb()
  const all = await db.getAllFromIndex('featureVotes', 'by-user-cycle', [userId, cycleId])
  return all[0]
}

export async function saveLocalFeatureVote(vote: LocalFeatureVote): Promise<void> {
  const db = await getDb()
  await db.put('featureVotes', vote)
}

export async function updateFeatureVoteSyncStatus(
  voteId: string,
  status: TrainingCompletionSyncStatus,
  errorMessage?: string
): Promise<void> {
  const db = await getDb()
  const vote = await db.get('featureVotes', voteId)
  if (!vote) return
  vote._sync_status = status
  if (status === 'error') {
    vote._sync_retry_count = (vote._sync_retry_count || 0) + 1
    vote._last_sync_error = new Date().toISOString()
    vote._last_sync_error_message = errorMessage || 'Unknown error'
  } else if (status === 'synced') {
    vote._sync_retry_count = 0
    vote._last_sync_error = null
    vote._last_sync_error_message = null
  }
  await db.put('featureVotes', vote)
}

export async function getLocalFeatureVoteSuggestions(): Promise<LocalFeatureVoteSuggestion[]> {
  const db = await getDb()
  return db.getAll('featureVoteSuggestions')
}

export async function getLocalFeatureVoteSuggestionsByUser(userId: string): Promise<LocalFeatureVoteSuggestion[]> {
  const db = await getDb()
  return db.getAllFromIndex('featureVoteSuggestions', 'by-user', userId)
}

export async function saveLocalFeatureVoteSuggestion(suggestion: LocalFeatureVoteSuggestion): Promise<void> {
  const db = await getDb()
  await db.put('featureVoteSuggestions', suggestion)
}

export async function deleteLocalFeatureVoteSuggestion(suggestionId: string): Promise<void> {
  const db = await getDb()
  await db.delete('featureVoteSuggestions', suggestionId)
}

export async function updateFeatureVoteSuggestionSyncStatus(
  suggestionId: string,
  status: TrainingCompletionSyncStatus,
  errorMessage?: string
): Promise<void> {
  const db = await getDb()
  const s = await db.get('featureVoteSuggestions', suggestionId)
  if (!s) return
  s._sync_status = status
  if (status === 'error') {
    s._sync_retry_count = (s._sync_retry_count || 0) + 1
    s._last_sync_error = new Date().toISOString()
    s._last_sync_error_message = errorMessage || 'Unknown error'
  } else if (status === 'synced') {
    s._sync_retry_count = 0
    s._last_sync_error = null
    s._last_sync_error_message = null
  }
  await db.put('featureVoteSuggestions', s)
}


export function stripLocalFields(record: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith('_')) {
      cleaned[key] = value
    }
  }
  return cleaned
}
