
import { useEffect, useRef, useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
} from '@supabase/supabase-js'
import type { REALTIME_SUBSCRIBE_STATES } from '@supabase/realtime-js'
import type { Logger } from '../Utilities/Logger'

interface PostgresChangesFilter {
  schema?: string
  table: string
  filter?: string
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*'
}

interface UseSupabaseSubscriptionOptions<TRow extends Record<string, unknown>> {
  shouldSubscribe: boolean
  channelName: string
  postgresFilter: PostgresChangesFilter
  onPayload: (payload: RealtimePostgresChangesPayload<TRow>) => void
  logger: Logger
  onStatus?: (status: `${REALTIME_SUBSCRIBE_STATES}`) => void
}

const REOPEN_BACKOFF_MS = [3_000, 10_000, 30_000, 60_000]

let topicSeq = 0

export function useSupabaseSubscription<TRow extends Record<string, unknown>>({
  shouldSubscribe,
  channelName,
  postgresFilter,
  onPayload,
  logger,
  onStatus,
}: UseSupabaseSubscriptionOptions<TRow>): void {
  const channelRef = useRef<RealtimeChannel | null>(null)
  const [reopen, setReopen] = useState(0)
  const reopenAttempt = useRef(0)
  const onPayloadRef = useRef(onPayload)
  useEffect(() => {
    onPayloadRef.current = onPayload
  }, [onPayload])

  const onStatusRef = useRef(onStatus)
  useEffect(() => {
    onStatusRef.current = onStatus
  }, [onStatus])

  const cleanup = useCallback(() => {
    if (channelRef.current) {
      logger.debug('Unsubscribing from channel')
      supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }
  }, [logger])

  useEffect(() => {
    if (!shouldSubscribe) {
      cleanup()
      return
    }

    cleanup()

    logger.info(`Subscribing to ${channelName}`)
    let disposed = false
    let reopenTimer: ReturnType<typeof setTimeout> | null = null
    topicSeq += 1
    const topic = `${channelName}:${topicSeq}`

    const channel = supabase
      .channel(topic)
      .on<TRow>(
        'postgres_changes',
        {
          event: postgresFilter.event ?? '*',
          schema: postgresFilter.schema ?? 'public',
          table: postgresFilter.table,
          ...(postgresFilter.filter ? { filter: postgresFilter.filter } : {}),
        },
        (payload) => onPayloadRef.current(payload),
      )
      .subscribe((status, err) => {
        onStatusRef.current?.(status)
        if (status === 'SUBSCRIBED') reopenAttempt.current = 0
        if (status === 'CLOSED' && !disposed && !reopenTimer) {
          const delay = REOPEN_BACKOFF_MS[Math.min(reopenAttempt.current, REOPEN_BACKOFF_MS.length - 1)]
          reopenAttempt.current += 1
          logger.warn(`${channelName} closed by server, reopening in ${delay}ms`)
          reopenTimer = setTimeout(() => { if (!disposed) setReopen(n => n + 1) }, delay)
        }
        if (status === 'SUBSCRIBED') {
          logger.info(`Subscribed to ${channelName}`)
        } else if (status === 'CHANNEL_ERROR') {
          logger.error('Channel error:', err?.message ?? 'unknown')
        } else if (status === 'TIMED_OUT') {
          logger.warn('Subscription timed out, will retry')
        } else {
          logger.debug(`Channel status: ${status}`)
        }
      })

    channelRef.current = channel

    return () => {
      disposed = true
      if (reopenTimer) clearTimeout(reopenTimer)
      cleanup()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldSubscribe, channelName, postgresFilter.schema, postgresFilter.table, postgresFilter.filter, postgresFilter.event, cleanup, reopen])
}
