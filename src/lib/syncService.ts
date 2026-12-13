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

const ALLOWED_SYNC_TABLES = ['feature_votes', 'feature_vote_suggestions'] as const
type SyncableTable = typeof ALLOWED_SYNC_TABLES[number]

const MAX_RETRIES = 5

const BASE_BACKOFF_MS = 1000

const MAX_BACKOFF_MS = 30000

const BATCH_SIZE = 20

export interface SyncResult {
  processed: number
  failed: number
  skipped: number
  aborted: boolean
}

export function isOnline(): boolean {
  return navigator.onLine
}

async function canReachSupabase(): Promise<boolean> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/`, {
      method: 'HEAD',
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      signal: controller.signal,
    })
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

export function getBackoffDelay(attempt: number): number {
  const exponentialDelay = BASE_BACKOFF_MS * Math.pow(2, attempt)
  const jitter = Math.random() * BASE_BACKOFF_MS
  return Math.min(MAX_BACKOFF_MS, exponentialDelay + jitter)
}


export async function processSyncQueue(userId: string): Promise<SyncResult> {
  if (!isOnline()) {
    return { processed: 0, failed: 0, skipped: 0, aborted: true }
  }

  await resetFailedItemsForRetry(userId, MAX_RETRIES)

  const pendingItems = await getPendingSyncItems(userId)

  if (pendingItems.length === 0) {
    await cleanupSyncedItems()
    return { processed: 0, failed: 0, skipped: 0, aborted: false }
  }

  logger.info(`Processing ${pendingItems.length} pending items`)

  let processed = 0
  let failed = 0
  let skipped = 0

  for (let i = 0; i < pendingItems.length; i += BATCH_SIZE) {
    if (!isOnline()) {
      logger.debug('Went offline, aborting sync')
      return { processed, failed, skipped: pendingItems.length - i, aborted: true }
    }

    const batch = pendingItems.slice(i, i + BATCH_SIZE)

    for (const item of batch) {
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

        await markSyncItemSynced(item.id)

        if (item.retry_count > 0) {
          logger.info(`Sync succeeded for ${item.table_name}/${item.record_id} after ${item.retry_count} retries — backoff reset`)
        }

        if (table === 'feature_votes' && item.action !== 'delete') {
          await updateFeatureVoteSyncStatus(item.record_id, 'synced')
        } else if (table === 'feature_vote_suggestions' && item.action !== 'delete') {
          await updateFeatureVoteSuggestionSyncStatus(item.record_id, 'synced')
        }

        processed++
      } catch (error) {
        const errorMessage = getErrorMessage(error, String(error))

        const backoffDelay = getBackoffDelay(item.retry_count)
        const nextRetryAt = new Date(Date.now() + backoffDelay).toISOString()
        const retryNum = item.retry_count + 1

        logger.info(
          `⏱ Sync failed for ${item.table_name}/${item.record_id} (retry #${retryNum}/${MAX_RETRIES}). ` +
          `Next retry in ${Math.round(backoffDelay)}ms (backoff: ${Math.round(backoffDelay / 1000)}s). ` +
          `Error: ${errorMessage}`
        )

        await markSyncItemFailed(item.id, errorMessage, nextRetryAt)

        if (item.table_name === 'feature_votes' && item.action !== 'delete') {
          await updateFeatureVoteSyncStatus(item.record_id, 'error', errorMessage)
        } else if (item.table_name === 'feature_vote_suggestions' && item.action !== 'delete') {
          await updateFeatureVoteSuggestionSyncStatus(item.record_id, 'error', errorMessage)
        }

        failed++
      }
    }
  }

  const cleaned = await cleanupSyncedItems()
  if (cleaned > 0) {
    logger.info(`Cleaned up ${cleaned} old synced queue items`)
  }

  logger.info(`Sync complete: ${processed} processed, ${failed} failed, ${skipped} skipped`)
  return { processed, failed, skipped, aborted: false }
}


async function handleCreate(tableName: SyncableTable, payload: Record<string, unknown>): Promise<void> {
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
        logger.debug(`Skipping update for ${recordId}: server version is newer`)
        return
      }
    }
  } else {
    if (payload.deleted_at != null) {
      logger.debug(`Skipping soft-delete upsert for absent ${tableName}/${recordId} (no server row)`)
      return
    }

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
          logger.debug(`Skipping delete for ${recordId}: server version is newer (${serverUpdatedAt} > ${deletedAtTimestamp})`)
          return
        }
      }
    } else {
      logger.debug(`Record ${recordId} not found on server, skipping delete`)
      return
    }
  }

  const { error } = await supabase
    .from(tableName as any)
    .delete()
    .eq('id' as never, recordId)

  if (error && !error.message.includes('0 rows')) {
    throw new Error(`Delete failed: ${error.message}`)
  }
}


export async function reconcileTrainingCompletionsWithServer(
  userId: string
): Promise<LocalTrainingCompletion[]> {
  return getLocalTrainingCompletions(userId)
}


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
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let sessionResetDone = false
  let disposed = false

  const scheduleNextRetry = async () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }

    const nextRetryTime = await getNextRetryTime(userId, MAX_RETRIES)
    if (nextRetryTime !== null) {
      const delayMs = Math.max(100, nextRetryTime - Date.now())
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

      const result = await processSyncQueue(userId)
      callbacks?.onSyncComplete?.(result)

      logger.info(`Full sync completed: ${result.processed} pushed, ${result.failed} failed`)

      if (result.failed > 0) {
        await scheduleNextRetry()
      }
    } catch (error) {
      logger.error('Sync on reconnect failed:', error)
      callbacks?.onSyncComplete?.({ processed: 0, failed: 0, skipped: 0, aborted: true })
      await scheduleNextRetry()
    } finally {
      syncInProgress = false
    }
  }

  const handleOnline = async () => {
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

  const PERIODIC_CHECK_MS = 30_000
  const periodicTimer = setInterval(async () => {
    if (syncInProgress) return
    if (typeof document !== 'undefined' && document.hidden) return

    const pendingItems = await getPendingSyncItems(userId)
    const hasPending = pendingItems.length > 0
    const hasDeferredAudit = await hasPendingAuditSends()
    const possiblyReconnected = !wasOnline && navigator.onLine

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

export async function fullSync(
  userId: string,
  onTrainingReconcileComplete?: (completions: LocalTrainingCompletion[]) => void
): Promise<SyncResult> {
  if (!isOnline()) {
    return { processed: 0, failed: 0, skipped: 0, aborted: true }
  }

  const reconciledCompletions = await reconcileTrainingCompletionsWithServer(userId)
  onTrainingReconcileComplete?.(reconciledCompletions)

  await drainAuditSends(userId)

  return processSyncQueue(userId)
}
