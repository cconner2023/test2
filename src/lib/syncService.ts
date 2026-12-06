/**
 * Sync service for offline-first data synchronization.
 *
 * Handles:
 * - Processing the sync queue when connectivity returns
 * - Conflict resolution by most-recent timestamp (last-write-wins)
 * - Connectivity detection and automatic sync triggers
 * - Exponential backoff on retries
 * - Batch processing with configurable batch size
 * - Full reconciliation of local IndexedDB vs. Supabase state
 *
 * Security: Only whitelisted tables can be synced to prevent
 * IndexedDB tampering from writing to sensitive tables (e.g. profiles.roles).
 */
import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { getErrorMessage } from '../Utilities/errorUtils'
import {
  getPendingSyncItems,
  markSyncItemSynced,
  markSyncItemFailed,
  resetFailedItemsForRetry,
  cleanupSyncedItems,
  getLocalTrainingCompletions,
  stripLocalFields,
  getNextRetryTime,
  resetAllFailedItems,
  updateFeatureVoteSyncStatus,
  updateFeatureVoteSuggestionSyncStatus,
  type LocalTrainingCompletion,
} from './offlineDb'
import { drainAuditSends, hasPendingAuditSends } from './auditService'

const logger = createLogger('SyncService')

/** Tables that the sync queue is allowed to write to. */
const ALLOWED_SYNC_TABLES = ['feature_votes', 'feature_vote_suggestions'] as const
type SyncableTable = typeof ALLOWED_SYNC_TABLES[number]

/** Maximum number of retries before giving up on a sync item. */
const MAX_RETRIES = 5

/** Base delay for exponential backoff (milliseconds). */
const BASE_BACKOFF_MS = 1000

/** Maximum delay between retries (milliseconds). */
const MAX_BACKOFF_MS = 30000

/** Maximum number of items to process in a single sync batch. */
const BATCH_SIZE = 20

/** Result of a sync operation. */
export interface SyncResult {
  processed: number
  failed: number
  skipped: number
  /** Whether the sync was aborted (e.g., went offline mid-sync). */
  aborted: boolean
}

/**
 * Check if the browser is currently online.
 * Note: navigator.onLine can give false positives (e.g., connected
 * to a LAN with no internet). The sync queue handler catches actual
 * network errors and retries appropriately.
 */
export function isOnline(): boolean {
  return navigator.onLine
}

/**
 * Verify actual Supabase connectivity with a lightweight query.
 * navigator.onLine can report false positives (e.g., connected to
 * a LAN with no internet). This makes a real request to confirm
 * the server is reachable before attempting sync operations.
 */
async function canReachSupabase(): Promise<boolean> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/`, {
      method: 'HEAD',
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      signal: controller.signal,
    })
    // Any non-5xx response proves the server is reachable. The unauthenticated
    // HEAD has no bearer token, so PostgREST answers 401 — that still means we're
    // online. The old `resp.ok` check treated 401 as unreachable, which kept
    // wasOnline=false and re-fired this probe every 30s indefinitely.
    return resp.status < 500
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

function validateTableName(tableName: string): SyncableTable {
  if (!(ALLOWED_SYNC_TABLES as readonly string[]).includes(tableName)) {
    throw new Error(`Sync not allowed for table: ${tableName}`)
  }
  return tableName as SyncableTable
}

/**
 * Calculate exponential backoff delay with jitter.
 * Formula: min(MAX_BACKOFF, BASE * 2^attempt + random_jitter)
 *
 * attempt 0 → ~1s, attempt 1 → ~2s, attempt 2 → ~4s,
 * attempt 3 → ~8s, attempt 4 → ~16s, attempt 5+ → 30s (capped)
 */
export function getBackoffDelay(attempt: number): number {
  const exponentialDelay = BASE_BACKOFF_MS * Math.pow(2, attempt)
  const jitter = Math.random() * BASE_BACKOFF_MS
  return Math.min(MAX_BACKOFF_MS, exponentialDelay + jitter)
}

// ============================================================
// Core Sync Operations
// ============================================================

/**
 * Process all pending sync queue items for a user.
 * Items are processed in FIFO order by created_at.
 * Uses last-write-wins conflict resolution for updates.
 *
 * The function:
 * 1. Resets eligible failed items back to pending
 * 2. Processes pending items in batches
 * 3. Applies exponential backoff between failed items
 * 4. Updates note sync_status after each item
 * 5. Aborts if connectivity is lost mid-sync
 */
export async function processSyncQueue(userId: string): Promise<SyncResult> {
  if (!isOnline()) {
    return { processed: 0, failed: 0, skipped: 0, aborted: true }
  }

  // 1. Reset failed items that haven't exceeded max retries
  await resetFailedItemsForRetry(userId, MAX_RETRIES)

  // 2. Get all pending items
  const pendingItems = await getPendingSyncItems(userId)

  if (pendingItems.length === 0) {
    // Clean up old synced items while we're at it
    await cleanupSyncedItems()
    return { processed: 0, failed: 0, skipped: 0, aborted: false }
  }

  logger.info(`Processing ${pendingItems.length} pending items`)

  let processed = 0
  let failed = 0
  let skipped = 0

  // 3. Process in batches
  for (let i = 0; i < pendingItems.length; i += BATCH_SIZE) {
    // Check connectivity before each batch
    if (!isOnline()) {
      logger.debug('Went offline, aborting sync')
      return { processed, failed, skipped: pendingItems.length - i, aborted: true }
    }

    const batch = pendingItems.slice(i, i + BATCH_SIZE)

    for (const item of batch) {
      // Skip items that have exceeded max retries
      if (item.retry_count >= MAX_RETRIES) {
        logger.warn(`Skipping item ${item.id} (exceeded ${MAX_RETRIES} retries)`)
        skipped++
        continue
      }

      try {
        const table = validateTableName(item.table_name)

        const cleanPayload = stripLocalFields(item.payload)

        switch (item.action) {
          case 'create':
            await handleCreate(table, cleanPayload)
            break
          case 'update':
            await handleUpdate(table, item.record_id, cleanPayload)
            break
          case 'delete':
            await handleDelete(table, item.record_id, item.payload)
            break
        }

        // Mark queue item as synced (resets backoff)
        await markSyncItemSynced(item.id)

        if (item.retry_count > 0) {
          logger.info(`✓ Sync succeeded for ${item.table_name}/${item.record_id} after ${item.retry_count} retries — backoff reset`)
        }

        // Mark the corresponding record as synced in IndexedDB.
        // For deletes, the record is already hard-deleted from IndexedDB,
        // so the update will silently no-op (record not found).
        if (table === 'feature_votes' && item.action !== 'delete') {
          await updateFeatureVoteSyncStatus(item.record_id, 'synced')
        } else if (table === 'feature_vote_suggestions' && item.action !== 'delete') {
          await updateFeatureVoteSuggestionSyncStatus(item.record_id, 'synced')
        }

        processed++
      } catch (error) {
        const errorMessage = getErrorMessage(error, String(error))

        // Calculate exponential backoff for next retry scheduling
        const backoffDelay = getBackoffDelay(item.retry_count)
        const nextRetryAt = new Date(Date.now() + backoffDelay).toISOString()
        const retryNum = item.retry_count + 1

        logger.info(
          `⏱ Sync failed for ${item.table_name}/${item.record_id} (retry #${retryNum}/${MAX_RETRIES}). ` +
          `Next retry in ${Math.round(backoffDelay)}ms (backoff: ${Math.round(backoffDelay / 1000)}s). ` +
          `Error: ${errorMessage}`
        )

        await markSyncItemFailed(item.id, errorMessage, nextRetryAt)

        // Mark the corresponding record as error in IndexedDB.
        // For deletes, the record is already hard-deleted from IndexedDB,
        // so the update will silently no-op (record not found).
        if (item.table_name === 'feature_votes' && item.action !== 'delete') {
          await updateFeatureVoteSyncStatus(item.record_id, 'error', errorMessage)
        } else if (item.table_name === 'feature_vote_suggestions' && item.action !== 'delete') {
          await updateFeatureVoteSuggestionSyncStatus(item.record_id, 'error', errorMessage)
        }

        failed++
      }
    }
  }

  // 4. Clean up old synced items
  const cleaned = await cleanupSyncedItems()
  if (cleaned > 0) {
    logger.info(`Cleaned up ${cleaned} old synced queue items`)
  }

  logger.info(`Sync complete: ${processed} processed, ${failed} failed, ${skipped} skipped`)
  return { processed, failed, skipped, aborted: false }
}

// ============================================================
// CRUD Handlers
// ============================================================

async function handleCreate(tableName: SyncableTable, payload: Record<string, unknown>): Promise<void> {
  // Use upsert to handle the case where the record was already created
  // on the server (e.g., from another device). This prevents duplicate
  // key errors when retrying a create that partially succeeded. For
  // append-only tables we ignore duplicates (DO NOTHING) so the conflict
  // never takes the UPDATE branch — which RLS forbids on those tables.
  const { error } = await supabase
    .from(tableName as any)
    .upsert(payload as never, { onConflict: 'id' })

  if (error) throw new Error(`Create failed: ${error.message}`)
}

async function handleUpdate(
  tableName: SyncableTable,
  recordId: string,
  payload: Record<string, unknown>
): Promise<void> {
  // Last-write-wins conflict resolution:
  // Compare local updated_at against server updated_at.
  // Only apply the update if the local change is more recent.
  const { data: existing } = await supabase
    .from(tableName as any)
    .select('updated_at' as '*')
    .eq('id' as never, recordId)
    .maybeSingle()

  if (existing) {
    const serverUpdatedAt = (existing as unknown as Record<string, unknown>).updated_at as string | undefined
    const localUpdatedAt = payload.updated_at as string | undefined

    if (serverUpdatedAt && localUpdatedAt) {
      const serverTime = new Date(serverUpdatedAt).getTime()
      const localTime = new Date(localUpdatedAt).getTime()

      if (localTime <= serverTime) {
        // Server has a more recent version -- skip this update.
        // This is not an error; the server version wins.
        logger.debug(`Skipping update for ${recordId}: server version is newer`)
        return
      }
    }
  } else {
    // Record doesn't exist on the server.
    //
    // A SOFT-DELETE (payload carries `deleted_at`) has nothing to soft-delete
    // when there's no server row — and its partial { deleted_at, updated_at }
    // payload is NOT a valid insert (no id / clinic_id), so upserting it violates
    // NOT NULL + RLS WITH CHECK and retries forever (the observed
    // "Upsert failed: new row violates row-level security policy for table
    // property_locations" loop, e.g. deleting a zone whose create never synced or
    // FK-failed). No-op it: peers learn of the delete via the property 'd' vault
    // envelope, and the download-only bootstrap is tombstone-guarded so nothing
    // resurrects. Mirrors handleDelete's absent-row no-op.
    if (payload.deleted_at != null) {
      logger.debug(`Skipping soft-delete upsert for absent ${tableName}/${recordId} (no server row)`)
      return
    }

    // Otherwise this is a full-row update for a record created offline whose
    // create never synced (e.g. a self-note edited before its create landed) --
    // upsert the full row.
    const { error } = await supabase
      .from(tableName as any)
      .upsert(payload as never, { onConflict: 'id' })

    if (error) throw new Error(`Upsert failed: ${error.message}`)
    return
  }

  const { error } = await supabase
    .from(tableName as any)
    .update(payload as never)
    .eq('id' as never, recordId)

  if (error) throw new Error(`Update failed: ${error.message}`)
}

async function handleDelete(
  tableName: SyncableTable,
  recordId: string,
  payload: Record<string, unknown>
): Promise<void> {
  // Timestamp-based conflict resolution: if the server has a version
  // newer than our delete timestamp, the server version wins.
  const deletedAtTimestamp = payload._deleted_at_timestamp as string | undefined
  if (deletedAtTimestamp) {
    const { data: existing } = await supabase
      .from(tableName as any)
      .select('updated_at' as '*')
      .eq('id' as never, recordId)
      .maybeSingle()

    if (existing) {
      const serverUpdatedAt = (existing as unknown as Record<string, unknown>).updated_at as string | undefined
      if (serverUpdatedAt) {
        const serverTime = new Date(serverUpdatedAt).getTime()
        const deleteTime = new Date(deletedAtTimestamp).getTime()
        if (serverTime > deleteTime) {
          // Server has a newer version than our delete -- skip the delete.
          // The note will reappear on next reconciliation.
          logger.debug(`Skipping delete for ${recordId}: server version is newer (${serverUpdatedAt} > ${deletedAtTimestamp})`)
          return
        }
      }
    } else {
      // Record doesn't exist on server -- already deleted or never created.
      // Nothing to do; treat as success.
      logger.debug(`Record ${recordId} not found on server, skipping delete`)
      return
    }
  }

  // Hard delete: actually remove the row from the database.
  const { error } = await supabase
    .from(tableName as any)
    .delete()
    .eq('id' as never, recordId)

  // If the record doesn't exist on the server, that's fine -- it may
  // have been created and deleted offline before any sync occurred,
  // or another user in the same clinic already deleted it.
  if (error && !error.message.includes('0 rows')) {
    throw new Error(`Delete failed: ${error.message}`)
  }
}

// ============================================================
// Reconciliation: Pull Server State into IndexedDB
// ============================================================

export async function reconcileTrainingCompletionsWithServer(
  userId: string
): Promise<LocalTrainingCompletion[]> {
  // training_completions is RETIRED. Training state now lives in audit_log and is
  // pulled via the event fold (read-through cached in auditService). There is no
  // server table to reconcile — this is a no-op kept for its existing callers.
  return getLocalTrainingCompletions(userId)
}

// ============================================================
// Connectivity Listeners
// ============================================================

/**
 * Set up online/offline event listeners that trigger sync.
 *
 * When coming back online:
 * 1. Reconcile with server (pull)
 * 2. Process sync queue (push)
 * 3. Notify caller of result
 *
 * Returns a cleanup function to remove the listeners.
 */
let syncChain: Promise<void> = Promise.resolve()

export function setupConnectivityListeners(
  userId: string,
  callbacks?: {
    onStatusChange?: (online: boolean) => void
    onSyncStart?: () => void
    onSyncComplete?: (result: SyncResult) => void
    onTrainingReconcileComplete?: (completions: LocalTrainingCompletion[]) => void
    clinicId?: string
  }
): () => void {
  let syncInProgress = false
  let wasOnline = navigator.onLine
  /** Timer for the next scheduled backoff retry. */
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  /** Whether we've done the one-time session reset of permanently failed items. */
  let sessionResetDone = false
  let disposed = false

  /** Schedule the next retry based on the soonest failed item's backoff time. */
  const scheduleNextRetry = async () => {
    // Clear any existing timer
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }

    const nextRetryTime = await getNextRetryTime(userId, MAX_RETRIES)
    if (nextRetryTime !== null) {
      const delayMs = Math.max(100, nextRetryTime - Date.now()) // floor at 100ms
      logger.info(`⏱ Next sync retry scheduled in ${Math.round(delayMs)}ms (${Math.round(delayMs / 1000)}s)`)
      retryTimer = setTimeout(() => {
        retryTimer = null
        performSync()
      }, delayMs)
    }
  }

  const performSync = async () => {
    if (syncInProgress) return
    syncInProgress = true

    // Clear retry timer — we're syncing now
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }

    const run = syncChain.then(runSync)
    syncChain = run.catch(() => {})
    await run
  }

  const runSync = async () => {
    if (disposed) {
      syncInProgress = false
      return
    }
    try {
      callbacks?.onSyncStart?.()

      // On first sync of a new session, reset permanently-failed items
      // so they get a fresh set of retry attempts (app restart recovery).
      if (!sessionResetDone) {
        sessionResetDone = true
        const resetCount = await resetAllFailedItems(userId)
        if (resetCount > 0) {
          logger.info(`Session start: reset ${resetCount} permanently-failed sync items for retry`)
        }
      }

      const reconciledCompletions = await reconcileTrainingCompletionsWithServer(userId)
      callbacks?.onTrainingReconcileComplete?.(reconciledCompletions)

      await drainAuditSends(userId)

      // 2. Push local changes
      const result = await processSyncQueue(userId)
      callbacks?.onSyncComplete?.(result)

      logger.info(`Full sync completed: ${result.processed} pushed, ${result.failed} failed`)

      // 3. If there are failed items with backoff, schedule the next retry
      if (result.failed > 0) {
        await scheduleNextRetry()
      }
    } catch (error) {
      logger.error('Sync on reconnect failed:', error)
      callbacks?.onSyncComplete?.({ processed: 0, failed: 0, skipped: 0, aborted: true })
      // Still try to schedule retries for any previously failed items
      await scheduleNextRetry()
    } finally {
      syncInProgress = false
    }
  }

  const handleOnline = async () => {
    // Verify actual server connectivity before triggering sync.
    // navigator.onLine can report true even without real internet access.
    const reachable = await canReachSupabase()
    if (!reachable) {
      logger.debug('online event fired but Supabase is unreachable')
      return
    }

    wasOnline = true
    callbacks?.onStatusChange?.(true)
    await performSync()
  }

  const handleOffline = () => {
    wasOnline = false
    callbacks?.onStatusChange?.(false)
  }

  // Periodic check for pending items that need syncing.
  // Catches cases where the browser 'online' event was never fired
  // (common on some mobile browsers and PWAs), or where the event
  // fired but Supabase was briefly unreachable at that moment.
  const PERIODIC_CHECK_MS = 30_000
  const periodicTimer = setInterval(async () => {
    if (syncInProgress) return
    // Don't probe/sync while backgrounded — the 'online' event + a foreground
    // tick will catch up when the tab is visible again.
    if (typeof document !== 'undefined' && document.hidden) return

    const pendingItems = await getPendingSyncItems(userId)
    const hasPending = pendingItems.length > 0
    // Pending audit fan-outs are NOT in the sync queue, so the queue length
    // alone would let a backlog sit forever on an otherwise idle device.
    const hasDeferredAudit = await hasPendingAuditSends()
    // Detect reconnection that the 'online' event may have missed
    const possiblyReconnected = !wasOnline && navigator.onLine

    // Only make a network request when there's a reason to sync
    if (!hasPending && !hasDeferredAudit && !possiblyReconnected) return

    const reachable = await canReachSupabase()
    if (!reachable) {
      if (wasOnline) {
        wasOnline = false
        callbacks?.onStatusChange?.(false)
      }
      return
    }

    if (!wasOnline) {
      wasOnline = true
      callbacks?.onStatusChange?.(true)
    }

    logger.debug(
      `Periodic check: ${
        hasPending
          ? pendingItems.length + ' pending items'
          : hasDeferredAudit
            ? 'deferred audit backlog'
            : 'reconnect detected'
      }, syncing`
    )
    await performSync()
  }, PERIODIC_CHECK_MS)

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)

  return () => {
    disposed = true
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    clearInterval(periodicTimer)
    if (retryTimer) clearTimeout(retryTimer)
  }
}

/**
 * Perform a full sync cycle: reconcile then push.
 * Use this for manual "sync now" triggers or periodic background sync.
 */
export async function fullSync(
  userId: string,
  onTrainingReconcileComplete?: (completions: LocalTrainingCompletion[]) => void
): Promise<SyncResult> {
  if (!isOnline()) {
    return { processed: 0, failed: 0, skipped: 0, aborted: true }
  }

  // 1. Pull
  const reconciledCompletions = await reconcileTrainingCompletionsWithServer(userId)
  onTrainingReconcileComplete?.(reconciledCompletions)

  await drainAuditSends(userId)

  // 2. Push
  return processSyncQueue(userId)
}
