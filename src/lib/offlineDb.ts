/**
 * IndexedDB-based offline storage for notes and sync queue.
 * Uses the 'idb' library for a promise-based IndexedDB wrapper.
 *
 * This module provides:
 * - Local note persistence for offline-first operation
 * - Sync queue management for pending Supabase mutations
 * - Training completion local storage with offline-first sync
 *
 * SCHEMA VERSION HISTORY:
 *   v1 - Original schema with _synced boolean on notes
 *   v2 - Added sync_status ('pending'|'synced'|'error') to notes,
 *        added retry_count + last_error to syncQueue,
 *        added symptom/disposition fields to notes for display,
 *        added compound index on notes for sync queries
 *   v3 - Expanded trainingCompletions store: added completion_type,
 *        result, supervisor_id, step_results, supervisor_notes;
 *        replaced _synced with _sync_status/_sync_retry_count/
 *        _last_sync_error/_last_sync_error_message; added compound
 *        indexes by-user-type and by-user-sync
 */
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

// ---- Tile Cache Types ----

export interface TileCacheEntry {
  key: string  // "overlayId/z/x/y"
  data: Blob
}

/**
 * Active GPS recording buffer — persisted so a reload/crash mid-recording
 * does not lose track data. Cleared by the recorder hook on save or discard.
 * Keyed by overlayId so each overlay can host one in-progress recording.
 */
export interface TrackBufferEntry {
  overlayId: string  // keyPath
  startedAt: string
  /** Each sample: [lat, lng, isoTimestamp]. */
  points: [number, number, string][]
  status: 'recording' | 'paused'
}

/**
 * Imported basemap metadata (Phase 3: MBTiles, geo-PDF, future GeoTIFF).
 * Each imported file becomes a TileSource registered at boot. Tile blobs
 * live in importedBasemapTiles keyed by `${sourceId}/${z}/${x}/${y}` (XYZ
 * y-axis — TMS y is converted on the way in for MBTiles).
 */
export interface ImportedBasemapMeta {
  sourceId: string  // keyPath — also the TileSource.id; e.g. 'mbtiles:<uuid>'
  name: string
  format: 'mbtiles' | 'geopdf' | 'geotiff'
  /** Tile MIME — driven by the source format ('image/png', 'image/jpeg', 'image/webp'). */
  tileMime: string
  bounds?: [number, number, number, number]  // [west, south, east, north]
  center?: [number, number]  // [lat, lng]
  minZoom: number
  maxZoom: number
  tileCount: number
  sizeBytes: number
  importedAt: string
  attribution?: string
}

export interface ImportedBasemapTile {
  key: string   // keyPath — `${sourceId}/${z}/${x}/${y}` (XYZ)
  blob: Blob
}

export interface TileMetadata {
  overlayId: string  // keyPath
  bbox: [number, number, number, number]  // [west, south, east, north]
  tileCount: number
  sizeBytes: number
  cachedAt: string
  zoomMin: number
  zoomMax: number
  /**
   * Tile source the cache was downloaded from (e.g. 'osm', 'esri-imagery').
   * Optional for backwards compatibility — pre-Phase-2 entries are 'osm'.
   * One overlay caches one source at a time; switching sources requires
   * re-download.
   */
  sourceId?: string
}
import { createLogger } from '../Utilities/Logger'
import { dbName } from './idbEnv'
import { dropLegacyStore } from './idbFactory'
import { encryptString, decryptString } from './secureStorage'
import type { AuditDomain, AuditSubjectType } from './auditTypes'

const logger = createLogger('OfflineDb')

// ---- Sync Status Type ----

/** Sync status for local training completions. */
export type TrainingCompletionSyncStatus = 'pending' | 'synced' | 'error'

/**
 * Persisted base for an admin delta-cache key (see src/lib/deltaCache.ts).
 * Used by the admin user list, whose rows carry avatar_blob — too large to keep
 * in localStorage, so the base lives in IDB (blob-safe, large quota). Keyed by
 * the delta-cache key (e.g. 'user:all'). `rows` is stored opaquely; the consumer
 * in adminService.ts owns the row shape and casts on load.
 */
export interface AdminCacheEntry {
  key: string
  rows: unknown[]
  hwm: string | null
  /** Epoch ms when this base was last written — drives the SWR staleness window. */
  ts: number
}

/**
 * Delta cursor for one audit read scope (a clinic+domain or subject pull).
 *
 * The high-water mark CANNOT be derived from the cached rows themselves: every
 * scope shares the one `auditLog` store, so a narrow subject pull caches rows
 * with high seq values that a wider clinic+domain pull has never seen. Taking
 * max(seq) over the store would advance that wider cursor past the gap and skip
 * those events forever. One cursor per scope, advanced only by that scope's own
 * pull, is the only correct reading.
 *
 * Cleared wherever the rows it describes are cleared (sign-out, clinic
 * eviction) — a surviving cursor over a purged cache is the same gap.
 */
export interface AuditCursorEntry {
  /** Scope key: `clinic|<clinicId>|<domain>` or `subject|<clinicId>|<subjectId>`. */
  key: string
  /** Highest server `seq` this scope has pulled. */
  seq: number
  ts: number
}

// ---- Database Schema ----

export interface SyncQueueItem {
  id: string                     // UUID for the queue entry itself
  user_id: string
  action: 'create' | 'update' | 'delete'
  table_name: string
  record_id: string              // ID of the record being synced
  payload: Record<string, unknown>
  created_at: string
  synced_at: string | null
  status: 'pending' | 'synced' | 'failed'
  /** Number of times this item has been retried after failure. */
  retry_count: number
  /** Human-readable error from the last attempt. */
  last_error: string | null
  /** ISO timestamp when this item becomes eligible for retry (exponential backoff). */
  next_retry_at: string | null
}

/** Local-only sync metadata attached to offline-first records. */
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

/** Shape of a training completion stored in IndexedDB. Mirrors the
 *  Supabase training_completions row plus local-only metadata. */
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

  // ---- Local-only metadata (not sent to Supabase) ----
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

/** Mutable link between a logical training completion (user+item+type) and the
 *  calendar event it was born from. Replaces training_completions.calendar_origin_id
 *  under event-sourcing — relink rotates origin_id in place (NOT an event), and the
 *  calendar delete-cascade reads this to know which completions to void. */
export interface TrainingCalendarLink {
  key: string // `${user_id}:${training_item_id}:${completion_type}`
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
  /** Parent-side cache of de-identified readiness rollups fanned up from child
   *  clusters. Keyed by source_clinic_id (latest-wins). See echelonSummary.ts. */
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
  /** Per-canvas tag version (ms timestamp) — guards the clinic-vault tag channel
   *  from clobbering a fresher local canvas. Keyed by canvas location_id. */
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
    key: string  // "overlayId/z/x/y"
    value: TileCacheEntry
  }
  tileMetadata: {
    key: string  // overlayId
    value: TileMetadata
  }
  trackBuffer: {
    key: string  // overlayId — only one active recording per overlay
    value: TrackBufferEntry
  }
  importedBasemapMeta: {
    key: string  // sourceId, e.g. 'mbtiles:<uuid>'
    value: ImportedBasemapMeta
  }
  importedBasemapTiles: {
    key: string  // `${sourceId}/${z}/${x}/${y}`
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
    key: string  // delta-cache key, e.g. 'user:all'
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

/**
 * Get or create the IndexedDB database instance.
 * Handles schema upgrades from v1 to v2.
 */
export async function getDb(): Promise<IDBPDatabase<PackageBackEndDB>> {
  if (dbInstance) return dbInstance

  let upgradedFrom = -1

  dbInstance = await openDB<PackageBackEndDB>(dbName(DB_NAME), DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, transaction) {
      upgradedFrom = oldVersion
      // ---- Legacy notes store (no longer used, kept for schema compat) ----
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

      // ---- Sync queue store ----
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

      // ---- Training completions store ----
      if (oldVersion < 1) {
        const trainingStore = db.createObjectStore('trainingCompletions', { keyPath: 'id' })
        trainingStore.createIndex('by-user', 'user_id')
        trainingStore.createIndex('by-training-item', 'training_item_id')
      }

      // v2 → v3: Expand trainingCompletions with new columns and sync metadata
      if (oldVersion < 3) {
        const trainingStore = transaction.objectStore('trainingCompletions')

        // Add new compound indexes
        if (!trainingStore.indexNames.contains('by-user-type')) {
          trainingStore.createIndex('by-user-type', ['user_id', 'completion_type'])
        }
        if (!trainingStore.indexNames.contains('by-user-sync')) {
          trainingStore.createIndex('by-user-sync', ['user_id', '_sync_status'])
        }
      }

      // v3 → v4: Property management stores
      if (oldVersion < 4) {
        // Property items
        const itemsStore = db.createObjectStore('propertyItems', { keyPath: 'id' })
        itemsStore.createIndex('by-clinic', 'clinic_id')
        itemsStore.createIndex('by-holder', 'current_holder_id')
        itemsStore.createIndex('by-parent', 'parent_item_id')
        itemsStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])

        // Property locations
        const locationsStore = db.createObjectStore('propertyLocations', { keyPath: 'id' })
        locationsStore.createIndex('by-clinic', 'clinic_id')
        locationsStore.createIndex('by-parent', 'parent_id')

        // Property discrepancies
        const discrepanciesStore = db.createObjectStore('propertyDiscrepancies', { keyPath: 'id' })
        discrepanciesStore.createIndex('by-responsible', 'responsible_holder_id')
        discrepanciesStore.createIndex('by-item', 'item_id')
        discrepanciesStore.createIndex('by-status', 'status')
      }

      // v4 → v5: Location tags store
      if (oldVersion < 5) {
        const tagsStore = db.createObjectStore('locationTags', { keyPath: 'id' })
        tagsStore.createIndex('by-location', 'location_id')
      }

      // v5 → v6: Map overlays store
      if (oldVersion < 6) {
        const overlaysStore = db.createObjectStore('mapOverlays', { keyPath: 'id' })
        overlaysStore.createIndex('by-clinic', 'clinic_id')
        overlaysStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])
      }

      // v6 → v7: Offline tile cache stores
      if (oldVersion < 7) {
        db.createObjectStore('cachedTiles', { keyPath: 'key' })
        db.createObjectStore('tileMetadata', { keyPath: 'overlayId' })
      }

      // v8 → v9: Track recording buffer (Phase 2.3)
      if (oldVersion < 9) {
        if (!db.objectStoreNames.contains('trackBuffer')) {
          db.createObjectStore('trackBuffer', { keyPath: 'overlayId' })
        }
      }

      // v10 → v11: Imported basemaps (Phase 3) — MBTiles / geo-PDF / GeoTIFF.
      if (oldVersion < 11) {
        if (!db.objectStoreNames.contains('importedBasemapMeta')) {
          db.createObjectStore('importedBasemapMeta', { keyPath: 'sourceId' })
        }
        if (!db.objectStoreNames.contains('importedBasemapTiles')) {
          db.createObjectStore('importedBasemapTiles', { keyPath: 'key' })
        }
      }

      // v11 → v12: Drop the mapPhotos store. The Attach-photo waypoint feature
      // was removed before any user-visible usage; the v10 create block is
      // gone, so this delete only fires for existing v10/v11 installs.
      if (oldVersion < 12) {
        dropLegacyStore(db, 'mapPhotos')
      }

      // v13 retired the per-device `vaultCursors` store: the clinic vault drain
      // is now snapshot + tail (see clinicVaultDevice.ts), so there is no cursor.
      // Any existing store is left as a harmless orphan — no migration needed.

      // v7 → v8: Feature voting stores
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

      // v14: admin delta-cache base store (blob-safe persisted base for the
      // admin user list — avatar_blob is too large for localStorage).
      if (oldVersion < 14) {
        db.createObjectStore('adminCache', { keyPath: 'key' })
      }

      // v14 → v15: unified append-only audit_log event store (offline-first,
      // clinic-key-encrypted payload). Indexed by subject for per-entity
      // timeline folds and by clinic+sync for the queue drain.
      if (oldVersion < 15) {
        const auditStore = db.createObjectStore('auditLog', { keyPath: 'id' })
        auditStore.createIndex('by-clinic', 'clinic_id')
        auditStore.createIndex('by-subject', 'subject_id')
        auditStore.createIndex('by-clinic-sync', ['clinic_id', '_sync_status'])
      }

      // v15 → v16: training↔calendar link projection (replaces the now-retired
      // training_completions.calendar_origin_id under event-sourcing).
      if (oldVersion < 16) {
        const linkStore = db.createObjectStore('trainingCalendarLinks', { keyPath: 'key' })
        linkStore.createIndex('by-origin', 'origin_id')
      }

      // v16 → v17: custody_ledger local projection. Property now rides the clinic
      // vault (per-device fan-out + snapshot), so custody entries must be readable
      // offline rather than online-only.
      if (oldVersion < 17) {
        const custodyStore = db.createObjectStore('custodyLedger', { keyPath: 'id' })
        custodyStore.createIndex('by-item', 'item_id')
        custodyStore.createIndex('by-clinic', 'clinic_id')
        custodyStore.createIndex('by-holder', 'to_holder_id')
      }

      // v17 → v18: per-canvas tag version store. Guards the clinic-vault tag
      // channel (loadSnapshotPropertyTags / applyTags) from overwriting a
      // canvas whose local geometry is fresher than a stale snapshot/envelope —
      // the root cause of "zone canvas geometry resets".
      if (oldVersion < 18) {
        db.createObjectStore('locationTagCanvasMeta', { keyPath: 'location_id' })
      }

      // v18 → v19: echelon readiness summaries — the parent-side cache of the
      // de-identified rollups child clusters fan up. Keyed by source_clinic_id
      // (latest-wins). Written by the deferred vault-consume path; read by the
      // "Subordinate Units" cards.
      if (oldVersion < 19) {
        db.createObjectStore('echelonSummaries', { keyPath: 'source_clinic_id' })
      }

      // v19 → v20: per-scope audit delta cursors. Starting empty is correct —
      // a missing cursor reads as seq 0, so the first pull after the upgrade is
      // a full one and re-caches what is already there (append-only, keyed by
      // id, so it cannot duplicate).
      if (oldVersion < 20) {
        db.createObjectStore('auditCursors', { keyPath: 'key' })
      }

      // v20 → v21: sync-status index on auditLog. The encrypt-or-defer flush has
      // to find parked rows across EVERY clinic (an event is stamped with the
      // clinic its actor was supervising), and the existing by-clinic-sync index
      // cannot answer that without a clinic to key on. Runs on the 30s sync tick,
      // so the alternative — a full-store scan — is not one.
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

  // Post-open migration: upgrade existing trainingCompletions rows from v2 format.
  // IndexedDB upgrade transactions can't do async iteration with await in all
  // browsers, so we do this after the DB is fully opened.
  if (upgradedFrom >= 0 && upgradedFrom < 3) {
    try {
      const tx = dbInstance.transaction('trainingCompletions', 'readwrite')
      const store = tx.objectStore('trainingCompletions')
      const allItems = await store.getAll()

      for (const item of allItems) {
        const raw = item as unknown as Record<string, unknown>
        // Migrate rows that still have the old _synced boolean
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


// ============================================================
// Sync Queue Payload Encryption
// ============================================================

/** Encrypt a payload object for at-rest storage in IndexedDB. */
async function encryptPayload(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const encrypted = await encryptString(JSON.stringify(payload))
    return { _encrypted: encrypted }
  } catch {
    return payload
  }
}

/** Decrypt a payload that may be encrypted or legacy plaintext. */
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

/** Decrypt the payload field on a SyncQueueItem (returns a copy). */
async function decryptQueueItem(item: SyncQueueItem): Promise<SyncQueueItem> {
  return { ...item, payload: await decryptPayload(item.payload) }
}

// ============================================================
// Sync Queue Operations
// ============================================================

/**
 * Add an item to the sync queue.
 * Deduplicates: if a pending item for the same record+action exists,
 * it replaces the payload rather than creating a duplicate.
 */
export async function addToSyncQueue(
  item: Omit<SyncQueueItem, 'id' | 'created_at' | 'synced_at' | 'status' | 'retry_count' | 'last_error' | 'next_retry_at'>
): Promise<SyncQueueItem> {
  const db = await getDb()

  // Phase 1: Read existing items (separate transaction so async encryption doesn't break it)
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

  // Phase 2: Encrypt and write new item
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

/**
 * Remove every queued sync item (pending OR failed) for a single record.
 *
 * Used when a record is hard-deleted locally: a still-outstanding create/update
 * would otherwise resurrect it server-side AFTER the delete — e.g. a create that
 * FK-failed (status 'failed', so addToSyncQueue's pending-only dedup never merged
 * the delete into it) gets retried post-delete and re-inserts a LIVE row. Caller
 * enqueues the fresh soft-delete afterward. Returns the count removed.
 */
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

/**
 * Get all pending sync items for a user, ordered by creation time (FIFO).
 */
export async function getPendingSyncItems(userId: string): Promise<SyncQueueItem[]> {
  const db = await getDb()
  const items = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, 'pending'])
  const decrypted = await Promise.all(items.map(decryptQueueItem))
  return decrypted.sort((a, b) =>
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
}

/**
 * Get all failed sync items for a user (for retry).
 */
export async function getFailedSyncItems(userId: string): Promise<SyncQueueItem[]> {
  const db = await getDb()
  const items = await db.getAllFromIndex('syncQueue', 'by-user-status', [userId, 'failed'])
  return Promise.all(items.map(decryptQueueItem))
}

/**
 * Mark a sync queue item as successfully synced.
 */
export async function markSyncItemSynced(itemId: string): Promise<void> {
  const db = await getDb()
  const item = await db.get('syncQueue', itemId)
  if (item) {
    item.status = 'synced'
    item.synced_at = new Date().toISOString()
    await db.put('syncQueue', item)
  }
}

/**
 * Mark a sync queue item as failed, recording the error message.
 * Optionally sets next_retry_at for exponential backoff scheduling.
 */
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

/**
 * Reset failed sync items back to pending for retry.
 * Only resets items that haven't exceeded maxRetries AND whose
 * exponential backoff period has elapsed (next_retry_at <= now).
 */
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
      // Respect exponential backoff: only reset if the backoff period has elapsed
      if (item.next_retry_at) {
        const retryTime = new Date(item.next_retry_at).getTime()
        if (retryTime > now) {
          continue // Backoff period hasn't elapsed yet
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

/**
 * Get the soonest next_retry_at time for failed items that are still eligible for retry.
 * Returns the timestamp in ms, or null if no items are awaiting retry.
 */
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

/**
 * Reset ALL failed sync items back to pending, regardless of retry count.
 * Called on app restart / new session to give permanently-failed items
 * a fresh set of retry attempts. Resets retry_count and next_retry_at.
 */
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

/**
 * Clean up old synced queue items to prevent IndexedDB bloat.
 * Removes items synced more than `maxAgeMs` ago.
 */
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

// ============================================================
// Training Completions Operations
// ============================================================

// ── Echelon readiness summaries (parent-side cache) ──────────────────────────

/** Upsert a received child summary (latest-wins by source_clinic_id). Stamps
 *  received_at when the caller hasn't. */
export async function putEchelonSummary(summary: EchelonReadinessSummary): Promise<void> {
  const db = await getDb()
  await db.put('echelonSummaries', {
    ...summary,
    received_at: summary.received_at ?? new Date().toISOString(),
  })
}

/** All cached summaries, or just those for the given source clinics. */
export async function getEchelonSummaries(
  sourceClinicIds?: string[],
): Promise<EchelonReadinessSummary[]> {
  const db = await getDb()
  const all = await db.getAll('echelonSummaries')
  if (!sourceClinicIds) return all
  const wanted = new Set(sourceClinicIds)
  return all.filter((s) => wanted.has(s.source_clinic_id))
}

/**
 * Get all local training completions for a user.
 */
export async function getLocalTrainingCompletions(userId: string): Promise<LocalTrainingCompletion[]> {
  const db = await getDb()
  return db.getAllFromIndex('trainingCompletions', 'by-user', userId)
}

/**
 * Save or update a training completion in IndexedDB (upsert).
 */
export async function saveLocalTrainingCompletion(
  completion: LocalTrainingCompletion
): Promise<void> {
  const db = await getDb()
  await db.put('trainingCompletions', completion)
}

/**
 * Hard-delete a training completion from IndexedDB entirely.
 */
export async function hardDeleteLocalTrainingCompletion(completionId: string): Promise<void> {
  const db = await getDb()
  await db.delete('trainingCompletions', completionId)
}

/**
 * Update the sync status of a local training completion.
 */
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

// ============================================================
// Audit Log Operations (unified append-only event store)
// ============================================================

/** Get all local audit events for a clinic. */
export async function getLocalAuditLogs(clinicId: string): Promise<LocalAuditLog[]> {
  const db = await getDb()
  return db.getAllFromIndex('auditLog', 'by-clinic', clinicId)
}

/** Get all local audit events for a clinic in one domain, oldest first. */
export async function getLocalAuditLogsByClinicDomain(
  clinicId: string,
  domain: string,
): Promise<LocalAuditLog[]> {
  const db = await getDb()
  const rows = await db.getAllFromIndex('auditLog', 'by-clinic', clinicId)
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

/** Get all local audit events about a subject (user/item/algorithm), oldest first. */
export async function getLocalAuditLogsBySubject(subjectId: string): Promise<LocalAuditLog[]> {
  const db = await getDb()
  const rows = await db.getAllFromIndex('auditLog', 'by-subject', subjectId)
  return rows.sort(byAuditTime)
}

/** Get a single local audit event by id (for in-place edit/delete of PMCS hx). */
export async function getLocalAuditLog(eventId: string): Promise<LocalAuditLog | undefined> {
  const db = await getDb()
  return db.get('auditLog', eventId)
}

/** Save or update an audit event in IndexedDB (upsert by id — append-only in
 *  spirit; updates only stamp the server-assigned seq / sync status). */
export async function saveLocalAuditLog(event: LocalAuditLog): Promise<void> {
  const db = await getDb()
  await db.put('auditLog', event)
}

/** Hard-delete a local audit event (used only by clear/teardown paths). */
export async function deleteLocalAuditLog(eventId: string): Promise<void> {
  const db = await getDb()
  await db.delete('auditLog', eventId)
}

/** Update the sync status of a local audit event. */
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

// ============================================================
// Training ↔ Calendar Link Projection (event-sourcing)
// ============================================================

function trainingLinkKey(userId: string, trainingItemId: string, completionType: string): string {
  return `${userId}:${trainingItemId}:${completionType}`
}

/** Link a logical training completion to the calendar event it was born from. */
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

/** Get the calendar link for a logical completion (null if none). */
export async function getTrainingCalendarLink(
  userId: string, trainingItemId: string, completionType: string,
): Promise<TrainingCalendarLink | null> {
  const db = await getDb()
  return (await db.get('trainingCalendarLinks', trainingLinkKey(userId, trainingItemId, completionType))) ?? null
}

/** Rotate origin_id on every link pointing at oldOriginId (calendar vault re-create). */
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

/** All logical completions linked to a calendar origin (for delete-cascade). */
export async function getTrainingCalendarLinksByOrigin(originId: string): Promise<TrainingCalendarLink[]> {
  const db = await getDb()
  return db.getAllFromIndex('trainingCalendarLinks', 'by-origin', originId)
}

/** Drop a logical completion's calendar link. */
export async function deleteTrainingCalendarLink(
  userId: string, trainingItemId: string, completionType: string,
): Promise<void> {
  const db = await getDb()
  await db.delete('trainingCalendarLinks', trainingLinkKey(userId, trainingItemId, completionType))
}

// ============================================================
// Property Items Operations
// ============================================================

/**
 * Get all local property items for a clinic.
 */
export async function getLocalPropertyItems(clinicId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-clinic', clinicId)
}

/**
 * Get ALL local property items across clinics. Needed by the clinic-vault
 * snapshot builder: a cross-cluster item authored in clinic A but fanned to
 * clinic B has clinic_id=A, so the by-clinic index misses it for clinic B —
 * the snapshot filter matches on target_clinic_ids in JS instead.
 */
export async function getAllLocalPropertyItems(): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAll('propertyItems')
}

/**
 * Save or update a property item in IndexedDB (upsert).
 */
export async function saveLocalPropertyItem(item: LocalPropertyItem): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('propertyItems', 'readwrite')
  const existing = await tx.store.get(item.id)
  await tx.store.put(mergeItemLayout(existing, item))
  await tx.done
}

/**
 * Hard-delete a property item from IndexedDB.
 */
export async function deleteLocalPropertyItem(itemId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyItems', itemId)
}

/**
 * Get property items by holder.
 */
export async function getLocalPropertyItemsByHolder(holderId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-holder', holderId)
}

/**
 * Get sub-items of a parent property item.
 */
export async function getLocalPropertySubItems(parentId: string): Promise<LocalPropertyItem[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyItems', 'by-parent', parentId)
}

// ============================================================
// Property Locations Operations
// ============================================================

/**
 * Get all local property locations for a clinic.
 */
export async function getLocalPropertyLocations(clinicId: string): Promise<LocalPropertyLocation[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyLocations', 'by-clinic', clinicId)
}

/** All local property zones across clinics — for the cross-cluster snapshot filter. */
export async function getAllLocalPropertyLocations(): Promise<LocalPropertyLocation[]> {
  const db = await getDb()
  return db.getAll('propertyLocations')
}

/**
 * Save or update a property location in IndexedDB (upsert).
 */
export async function saveLocalPropertyLocation(location: LocalPropertyLocation): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('propertyLocations', 'readwrite')
  const existing = await tx.store.get(location.id)
  await tx.store.put(mergeLocationLayout(existing, location))
  await tx.done
}

/**
 * Hard-delete a property location from IndexedDB.
 */
export async function deleteLocalPropertyLocation(locationId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyLocations', locationId)
}

// ============================================================
// Location Tags Operations
// ============================================================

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

// ============================================================
// Property Discrepancies Operations
// ============================================================

/**
 * Get discrepancies for a responsible holder.
 */
export async function getLocalDiscrepancies(holderId: string): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyDiscrepancies', 'by-responsible', holderId)
}

/**
 * Get all discrepancies for a clinic (by iterating items).
 */
export async function getLocalDiscrepanciesByStatus(status: string): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAllFromIndex('propertyDiscrepancies', 'by-status', status)
}

/** All local discrepancies across clinics — for the clinic-vault snapshot builder. */
export async function getAllLocalDiscrepancies(): Promise<LocalDiscrepancy[]> {
  const db = await getDb()
  return db.getAll('propertyDiscrepancies')
}

/**
 * Save or update a discrepancy in IndexedDB (upsert).
 */
export async function saveLocalDiscrepancy(discrepancy: LocalDiscrepancy): Promise<void> {
  const db = await getDb()
  await db.put('propertyDiscrepancies', discrepancy)
}

/**
 * Hard-delete a discrepancy from IndexedDB.
 */
export async function deleteLocalDiscrepancy(discrepancyId: string): Promise<void> {
  const db = await getDb()
  await db.delete('propertyDiscrepancies', discrepancyId)
}

// ============================================================
// Custody Ledger Operations (local projection, vault-delivered)
// ============================================================

/** All custody entries for a clinic (includes cross-cluster copies if their clinic_id matches). */
export async function getLocalCustodyByClinic(clinicId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAllFromIndex('custodyLedger', 'by-clinic', clinicId)
}

/** All custody entries for one item (the item's transfer history). */
export async function getLocalCustodyByItem(itemId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAllFromIndex('custodyLedger', 'by-item', itemId)
}

/** All local custody entries across clinics — for the cross-cluster snapshot filter. */
export async function getAllLocalCustody(): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  return db.getAll('custodyLedger')
}

/** All custody entries belonging to one DA 2062 hand receipt (sign_down + sign_up
 *  rows). No by-receipt index — receipts are small, so filter the full store. */
export async function getLocalCustodyByReceipt(handReceiptId: string): Promise<LocalCustodyEntry[]> {
  const db = await getDb()
  const all = await db.getAll('custodyLedger')
  return all.filter((r) => r.hand_receipt_id === handReceiptId)
}

/** Upsert a custody entry (idempotent — append-only entity keyed by id). */
export async function saveLocalCustodyEntry(entry: LocalCustodyEntry): Promise<void> {
  const db = await getDb()
  await db.put('custodyLedger', entry)
}

/** Hard-delete a custody entry from IndexedDB (used only by logout/clear). */
export async function deleteLocalCustody(entryId: string): Promise<void> {
  const db = await getDb()
  await db.delete('custodyLedger', entryId)
}

// ============================================================
// Map Overlays Operations
// ============================================================

/**
 * Get all local map overlays for a clinic.
 */
export async function getLocalMapOverlays(clinicId: string): Promise<LocalMapOverlay[]> {
  const db = await getDb()
  return db.getAllFromIndex('mapOverlays', 'by-clinic', clinicId)
}

/**
 * Get ALL local map overlays across clusters. Overlays fanned in from related
 * clusters for their tracking pins keep their own clinic_id, so the by-clinic
 * index misses them — snapshot + Tracking Board filter on target_clinic_ids in JS.
 */
export async function getAllLocalMapOverlays(): Promise<LocalMapOverlay[]> {
  const db = await getDb()
  return db.getAll('mapOverlays')
}

/**
 * Get a single local map overlay by ID.
 */
export async function getLocalMapOverlay(overlayId: string): Promise<LocalMapOverlay | undefined> {
  const db = await getDb()
  return db.get('mapOverlays', overlayId)
}

/**
 * Save or update a map overlay in IndexedDB (upsert).
 */
export async function saveLocalMapOverlay(overlay: LocalMapOverlay): Promise<void> {
  const db = await getDb()
  await db.put('mapOverlays', overlay)
}

/**
 * Hard-delete a map overlay from IndexedDB.
 */
export async function deleteLocalMapOverlay(overlayId: string): Promise<void> {
  const db = await getDb()
  await db.delete('mapOverlays', overlayId)
}

/**
 * Membership eviction: hard-delete every clinic-scoped projection row for one
 * clinic (map overlays + property items/locations) when a user is removed from
 * a cluster, so no stale cluster data lingers on the device. Best-effort and
 * per-store isolated — a failure on one store does not block the others.
 *
 * Overlay/calendar tombstones live in their own DBs (adtmc-map-overlay-events /
 * adtmc-calendar-events) and are NOT touched here — the resurrection guard must
 * outlive eviction exactly as it does on logout.
 */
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

  // Cursors describe the rows just deleted. Leaving one behind would make the
  // next pull for a re-granted clinic resume mid-stream against an empty cache.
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

// ============================================================
// Cleanup Operations
// ============================================================

/**
 * Clear only the offline tile cache stores.
 * Safe to call at any time — tiles re-download on demand.
 */
export async function clearTileCache(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['cachedTiles', 'tileMetadata'], 'readwrite')
  await tx.objectStore('cachedTiles').clear()
  await tx.objectStore('tileMetadata').clear()
  await tx.done
  logger.info('Cleared tile cache from IndexedDB')
}

/**
 * Clear all user data from IndexedDB.
 * Called on intentional sign-out to prevent data leaking between accounts.
 */
export async function clearAllUserData(): Promise<void> {
  const db = await getDb()
  const wanted = [
    'syncQueue', 'trainingCompletions',
    // auditCursors must go with auditLog (same transaction) — a cursor outliving
    // its rows resumes mid-stream against an empty cache and the skipped events
    // never arrive.
    'auditLog', 'auditCursors', 'trainingCalendarLinks',
    'propertyItems', 'propertyLocations', 'propertyDiscrepancies', 'custodyLedger',
    'locationTags', 'locationTagCanvasMeta', 'mapOverlays', 'cachedTiles', 'tileMetadata',
    'adminCache', 'echelonSummaries', 'trackBuffer',
    'featureVoteCycles', 'featureVoteCandidates', 'featureVotes', 'featureVoteSuggestions',
  ] as const
  // A DB whose version number outran its schema (a dev build that bumped
  // DB_VERSION with a different store set) is missing stores the upgrade will
  // never create. Naming one in transaction() throws NotFoundError for the whole
  // wipe, which aborts sign-out — so clear what exists and report the rest.
  const stores = wanted.filter(s => db.objectStoreNames.contains(s))
  const missing = wanted.filter(s => !db.objectStoreNames.contains(s))
  if (missing.length) logger.warn(`clearAllUserData: stores missing from IndexedDB, skipped: ${missing.join(', ')}`)
  const tx = db.transaction(stores, 'readwrite')
  await Promise.all([...stores.map(s => tx.objectStore(s).clear()), tx.done])
  logger.info('Cleared all user data from IndexedDB')
}

// ============================================================
// Feature Voting Operations
// ============================================================

// ---- Admin delta-cache base (IDB-backed persistence for deltaCache) ----

/** Load the persisted delta-cache base for an admin key (e.g. 'user:all'). */
export async function getAdminCache(key: string): Promise<AdminCacheEntry | null> {
  try {
    const db = await getDb()
    return (await db.get('adminCache', key)) ?? null
  } catch (error) {
    logger.error('getAdminCache failed:', error)
    return null
  }
}

/** Persist (replace) the delta-cache base for an admin key. Stamps ts for SWR. */
export async function putAdminCache(key: string, rows: unknown[], hwm: string | null): Promise<void> {
  try {
    const db = await getDb()
    await db.put('adminCache', { key, rows, hwm, ts: Date.now() })
  } catch (error) {
    // Best effort — the in-memory deltaCache layer still applies this session.
    logger.error('putAdminCache failed:', error)
  }
}

/** Drop the persisted base for an admin key (forces a cold full refetch). */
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

// ============================================================
// Shared Utilities
// ============================================================

/**
 * Strip local-only metadata fields from a record before sending to Supabase.
 * Fields prefixed with _ are IndexedDB-only tracking fields.
 */
export function stripLocalFields(record: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith('_')) {
      cleaned[key] = value
    }
  }
  return cleaned
}
