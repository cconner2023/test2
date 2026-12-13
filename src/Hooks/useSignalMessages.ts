
import { useEffect, useRef, useCallback, useMemo } from 'react'
import type { MutableRefObject } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { createLogger } from '../Utilities/Logger'
import { useSupabaseSubscription } from './useSupabaseSubscription'
import { fetchUnreadMessages, fetchVaultTail, markMessagesRead, deleteMessages as hardDeleteMessages, hardDeleteByOriginId } from '../lib/signal/signalService'
import { deleteMessagesByOriginId as deleteMessagesByOriginIdFromDb, hasMessage } from '../lib/signal/messageStore'
import { scheduleBackup, whenRestoreSettled, getRestoredVaultWatermark } from '../lib/signal/backupService'
import { processIncomingMessage, openVaultEnvelope, DuplicateMessageError } from '../lib/signal/session'
import { getVaultDecryptKeys, VaultLockedError, VaultUnavailableError, VAULT_DEVICE_ID, VAULT_UNLOCKED_EVENT } from '../lib/signal/vaultDevice'
import {
  loadVaultCursor, seedVaultCursor, currentVaultCursor, advanceVaultCursor, flushVaultCursor,
  wasVaultRowProcessed, markVaultRowProcessed, CURSOR_OVERLAP_MS,
} from '../lib/signal/vaultCursor'
import { sendToUser, flushPendingVaultSends } from '../lib/signal/vaultSend'
import { useAuthStore } from '../stores/useAuthStore'
import { processClinicIncomingMessage } from '../lib/signal/clinicSession'
import { drainSystemInbox, SYSTEM_USER_ID } from '../lib/signal/systemIdentity'
import { getGroupSecretMeta, setGroupSecret } from '../lib/signal/groupNameCrypto'
import { emitGroupRefresh } from '../lib/signal/groupRefreshBus'
import type { SealedEnvelope } from '../lib/signal/sealedSender'
import type { SignalMessageRow, DecryptedSignalMessage } from '../lib/signal/transportTypes'
import type { SyncMessagePayload } from '../lib/signal/transportTypes'
import { parseMessageContent } from '../lib/signal/messageContent'
import type { MessageContent, OutsideSessionContent, OutsideSessionUpdate } from '../lib/signal/messageContent'
import { emitCallSignal, type CallSignalBody } from '../lib/webrtc/callSignalBus'
import { emitOncallRing } from '../lib/webrtc/oncallSignalBus'
import { emitOutsideCallSignal } from '../lib/webrtc/outsideSessionCallBus'
import { isCalendarEvent, routeCalendarEvent } from '../lib/calendarRouting'
import { isMapOverlay, isMapFeature, routeMapOverlay, routeMapFeature } from '../lib/mapOverlayRouting'
import { isPropertyEvent, routePropertyEvent } from '../lib/propertyEventRouting'
import { isAuditEvent, routeAuditEvent } from '../lib/auditRouting'
import { isReadinessSummary, routeReadinessSummary } from '../lib/echelonRouting'
import { errorBus } from '../lib/errorBus'
import { ErrorCode } from '../lib/errorCodes'
import { serverNowIso } from '../lib/serverClock'

const logger = createLogger('RealtimeSignal')

function isUnrecoverableClinicDecrypt(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return m.includes('No clinic session') ||
    m.includes('has no peerIdentityDhKey') ||
    /pre-key\b.*not found/i.test(m)
}

async function sendDeliveryReceipt(
  senderUuid: string,
  messageIds: string[],
  myUuid: string,
  myDeviceId: string,
  originIds?: string[],
): Promise<void> {
  try {
    const payload = JSON.stringify({
      __type: 'delivery-receipt',
      messageIds,
      ...(originIds && originIds.length > 0 && { originIds }),
      deliveredAt: serverNowIso(),
    })
    await sendToUser(myUuid, myDeviceId, senderUuid, payload, 'receipt', { silent: true })
  } catch {
  }
}

const OUT_OF_BAND_CONTENT_TYPES: ReadonlySet<string> = new Set<MessageContent['type']>([
  'calendar_event', 'map_overlay', 'map_feature', 'property_event', 'reaction',
  'outside_session', 'outside_session_update', 'outside_entity_reply',
])

function isConversationContent(msg: DecryptedSignalMessage, myUuid: string): boolean {
  if (msg.senderId === myUuid || msg._deliveryReceipt || msg._readSync) return false
  if (msg.messageType !== 'message' && msg.messageType !== 'initial' && msg.messageType !== 'request') return false
  return !msg.content || !OUT_OF_BAND_CONTENT_TYPES.has(msg.content.type)
}

interface UseSignalMessagesOptions {
  userId: string | null
  localDeviceId: string | null
  clinicId: string | null
  surrogateClinicIds: string[]
  clinicDeviceId: string | null
  isDevRole: boolean
  isAuthenticated: boolean
  isPageVisible: boolean
  onMessage: (message: DecryptedSignalMessage) => void
  onDelete?: (messageIds: string[]) => void
}

async function unwrapGroupPayload(raw: string, groupId: string | null): Promise<string> {
  if (!groupId || !raw.startsWith('{"__g"')) return raw
  try {
    const parsed = JSON.parse(raw) as { __g?: { s?: string; e?: number }; c?: string }
    if (typeof parsed.c !== 'string') return raw
    const secret = parsed.__g?.s
    if (secret) {
      const incomingEpoch = parsed.__g?.e ?? 0
      const existing = await getGroupSecretMeta(groupId)
      if (!existing || incomingEpoch > existing.epoch) {
        await setGroupSecret(groupId, secret, incomingEpoch)
        emitGroupRefresh(groupId)
      }
    }
    return parsed.c
  } catch {
    return raw
  }
}

function isTransientFailure(e: unknown): boolean {
  if (e instanceof VaultUnavailableError) return true
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  return e instanceof TypeError && /fetch|load failed|network/i.test(e.message)
}

const CALL_SIGNAL_MAX_AGE_MS = 60_000

async function decryptRow(
  row: SignalMessageRow,
  myUuid: string,
  onFailed?: () => void,
): Promise<DecryptedSignalMessage | null> {
  try {
    if (row.message_type === 'system') {
      const maybeIntake = row.payload as Record<string, unknown> | null
      if (maybeIntake && maybeIntake.kind === 'intake-delete') {
        const rawOrigins = Array.isArray(maybeIntake.origin_ids) ? maybeIntake.origin_ids : []
        const originIds = rawOrigins.filter((x): x is string => typeof x === 'string')
        return {
          id: row.id,
          senderId: SYSTEM_USER_ID,
          recipientId: row.recipient_id,
          plaintext: JSON.stringify({ originIds }),
          messageType: 'delete' as const,
          createdAt: row.created_at,
          readAt: row.read_at,
        }
      }

      if (maybeIntake && maybeIntake.kind === 'oncall-ring') {
        try {
          emitOncallRing({
            kind: 'ring',
            callId: String(maybeIntake.call_id),
            clinicId: String(maybeIntake.clinic_id),
            requesterName: String(maybeIntake.requester_name ?? ''),
            sdpOffer: maybeIntake.sdp_offer as RTCSessionDescriptionInit,
          })
        } catch (e) {
          logger.warn(`Failed to route oncall-ring ${row.id}:`, e instanceof Error ? e.message : e)
        }
        return null
      }
      if (maybeIntake && maybeIntake.kind === 'oncall-ring-cancel') {
        emitOncallRing({ kind: 'cancel', callId: String(maybeIntake.call_id) })
        return null
      }

      if (maybeIntake && maybeIntake.kind === 'outside-session-open') {
        return {
          id: row.id,
          senderId: SYSTEM_USER_ID,
          recipientId: row.recipient_id,
          plaintext: 'Outside session',
          content: {
            type: 'outside_session',
            session_id: String(maybeIntake.session_id),
            clinic_id: String(maybeIntake.clinic_id ?? ''),
            requester_name: String(maybeIntake.requester_name ?? ''),
            outside_pub: String(maybeIntake.outside_pub ?? ''),
            opened_at: String(maybeIntake.opened_at ?? row.created_at),
            status: 'active',
          } satisfies OutsideSessionContent,
          messageType: 'message' as const,
          createdAt: row.created_at,
          readAt: row.read_at,
          ...(row.group_id && { groupId: row.group_id }),
          originId: row.origin_id ?? undefined,
        }
      }
      if (maybeIntake && maybeIntake.kind === 'outside-session-close') {
        return {
          id: row.id,
          senderId: SYSTEM_USER_ID,
          recipientId: row.recipient_id,
          plaintext: 'Outside session ended',
          content: {
            type: 'outside_session_update',
            session_id: String(maybeIntake.session_id),
            status: 'ended',
            ...(maybeIntake.reason ? { closed_reason: String(maybeIntake.reason) } : {}),
            ...(maybeIntake.closed_at ? { closed_at: String(maybeIntake.closed_at) } : {}),
          } satisfies OutsideSessionUpdate,
          messageType: 'message' as const,
          createdAt: row.created_at,
          readAt: row.read_at,
          ...(row.group_id && { groupId: row.group_id }),
          originId: row.origin_id ?? undefined,
        }
      }
      if (maybeIntake && maybeIntake.kind === 'outside-session-reply-sent') {
        return {
          id: row.id,
          senderId: SYSTEM_USER_ID,
          recipientId: row.recipient_id,
          plaintext: String(maybeIntake.text ?? 'Reply'),
          content: {
            type: 'outside_session_update',
            session_id: String(maybeIntake.session_id),
            reply: {
              reply_id: String(maybeIntake.reply_id),
              from_name: String(maybeIntake.from_name ?? ''),
              text: String(maybeIntake.text ?? ''),
              created_at: String(maybeIntake.created_at ?? row.created_at),
            },
          } satisfies OutsideSessionUpdate,
          messageType: 'message' as const,
          createdAt: row.created_at,
          readAt: row.read_at,
          ...(row.group_id && { groupId: row.group_id }),
          originId: row.origin_id ?? undefined,
        }
      }
      if (maybeIntake && typeof maybeIntake.kind === 'string'
          && (maybeIntake.kind as string).startsWith('outside-session-call-')) {
        const k = (maybeIntake.kind as string).slice('outside-session-call-'.length)
        try {
          const callId = String(maybeIntake.call_id)
          const sessionId = String(maybeIntake.session_id)
          if (k === 'answer') {
            emitOutsideCallSignal({ kind: 'answer', callId, sessionId, sdp: maybeIntake.sdp as RTCSessionDescriptionInit })
          } else if (k === 'decline') {
            emitOutsideCallSignal({ kind: 'decline', callId, sessionId })
          } else if (k === 'hangup') {
            emitOutsideCallSignal({ kind: 'hangup', callId, sessionId })
          }
        } catch (e) {
          logger.warn(`Failed to route outside-session call signal ${row.id}:`, e instanceof Error ? e.message : e)
        }
        return null
      }
    }

    if (row.message_type.startsWith('sender-key')) return null

    const envelope = row.payload as unknown as SealedEnvelope
    const senderDeviceId = row.sender_device_id ?? 'unknown'

    const openRow = async (): Promise<{ plaintext: string; senderUuid: string }> => {
      if (row.recipient_device_id !== VAULT_DEVICE_ID) {
        return processIncomingMessage(senderDeviceId, envelope, myUuid, row.sender_id ?? undefined)
      }
      const keys = await getVaultDecryptKeys(myUuid)
      if (!keys) throw new Error('No vault for this user')
      return openVaultEnvelope(senderDeviceId, envelope, myUuid, keys, row.sender_id ?? undefined)
    }

    if (row.message_type === 'delete') {
      const { plaintext: rawPlaintext, senderUuid } = await openRow()
      const { originIds } = JSON.parse(rawPlaintext) as { originIds: string[] }
      return {
        id: row.id,
        senderId: senderUuid,
        recipientId: row.recipient_id,
        plaintext: JSON.stringify({ originIds }),
        messageType: 'delete' as const,
        createdAt: row.created_at,
        readAt: row.read_at,
      }
    }

    if (row.message_type === 'sync') {
      const { plaintext: rawPlaintext, senderUuid } = await openRow()

      try {
        const parsed = JSON.parse(rawPlaintext) as Record<string, unknown>
        if (parsed.__syncType === 'read') {
          const peerId = parsed.peerId as string
          const messageIds = parsed.messageIds as string[]
          const readAt = parsed.readAt as string
          return {
            id: row.id,
            senderId: senderUuid,
            recipientId: row.recipient_id,
            plaintext: rawPlaintext,
            messageType: 'sync' as const,
            createdAt: row.created_at,
            readAt: serverNowIso(),
            _readSync: { peerId, messageIds, readAt },
          }
        }
      } catch { }

      const sync = JSON.parse(rawPlaintext) as SyncMessagePayload
      const { plaintext, content, replyTo } = parseMessageContent(sync.serialized)

      return {
        id: sync.originalMessageId,
        senderId: senderUuid,
        recipientId: sync.forPeerId,
        plaintext,
        content,
        messageType: sync.originalMessageType,
        createdAt: sync.originalTimestamp,
        readAt: serverNowIso(),
        ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
        ...(sync.forGroupId && { groupId: sync.forGroupId }),
        originId: sync.originId ?? row.origin_id ?? undefined,
      }
    }

    if (row.message_type === 'request') {
      const { plaintext: rawPlaintext, senderUuid } = await openRow()
      const { plaintext, content, replyTo } = parseMessageContent(rawPlaintext)
      return {
        id: row.id,
        senderId: senderUuid,
        recipientId: row.recipient_id,
        plaintext,
        content,
        messageType: row.message_type,
        createdAt: row.created_at,
        readAt: row.read_at,
        ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
        ...(row.group_id && { groupId: row.group_id }),
        originId: row.origin_id ?? undefined,
      }
    }

    if (row.message_type === 'request-accepted') {
      const { senderUuid } = await openRow()
      return {
        id: row.id,
        senderId: senderUuid,
        recipientId: row.recipient_id,
        plaintext: '',
        messageType: row.message_type,
        createdAt: row.created_at,
        readAt: row.read_at,
        ...(row.group_id && { groupId: row.group_id }),
        originId: row.origin_id ?? undefined,
      }
    }

    if (row.message_type === 'receipt') {
      const { plaintext: rawPlaintext, senderUuid } = await openRow()
      const parsed = JSON.parse(rawPlaintext) as Record<string, unknown>
      if (parsed.__type === 'session-reset') return null
      return {
        id: row.id,
        senderId: senderUuid,
        recipientId: row.recipient_id,
        plaintext: rawPlaintext,
        messageType: row.message_type,
        createdAt: row.created_at,
        readAt: row.read_at,
        _deliveryReceipt: {
          messageIds: parsed.messageIds as string[],
          originIds: parsed.originIds as string[] | undefined,
          deliveredAt: parsed.deliveredAt as string,
        },
      }
    }

    if (row.message_type === 'call-signal') {
      if (Date.now() - Date.parse(row.created_at) > CALL_SIGNAL_MAX_AGE_MS) return null
      try {
        const { plaintext: rawPlaintext, senderUuid } = await openRow()
        const body = JSON.parse(rawPlaintext) as CallSignalBody
        emitCallSignal({ ...body, senderId: senderUuid })
      } catch (e) {
        if (e instanceof VaultLockedError) throw e
        logger.warn(`Failed to process call-signal ${row.id}:`, e instanceof Error ? e.message : e)
      }
      return null
    }

    if (row.message_type === 'clinic-vault') {
      return null
    }

    const { plaintext: opened, senderUuid } = await openRow()
    const rawPlaintext = await unwrapGroupPayload(opened, row.group_id ?? null)

    try {
      const parsed = JSON.parse(rawPlaintext) as Record<string, unknown>
      if (parsed.__type === 'delivery-receipt') {
        return {
          id: row.id,
          senderId: senderUuid,
          recipientId: row.recipient_id,
          plaintext: rawPlaintext,
          messageType: row.message_type,
          createdAt: row.created_at,
          readAt: row.read_at,
          _deliveryReceipt: {
            messageIds: parsed.messageIds as string[],
            originIds: parsed.originIds as string[] | undefined,
            deliveredAt: parsed.deliveredAt as string,
          },
        }
      }
    } catch { }

    const { plaintext, content, replyTo } = parseMessageContent(rawPlaintext)

    return {
      id: row.id,
      senderId: senderUuid,
      recipientId: row.recipient_id,
      plaintext,
      content,
      messageType: row.message_type,
      createdAt: row.created_at,
      readAt: row.read_at,
      ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
      ...(row.group_id && { groupId: row.group_id }),
      originId: row.origin_id ?? undefined,
    }
  } catch (e) {
    if (e instanceof VaultLockedError || isTransientFailure(e)) throw e
    if (e instanceof DuplicateMessageError) {
      logger.debug(`Duplicate delivery of ${row.id} — acking`)
      return null
    }
    logger.error(`Failed to decrypt message ${row.id}:`, e instanceof Error ? e.message : e)
    onFailed?.()
    errorBus.emit({
      code: ErrorCode.DECRYPT_FAILED,
      source: 'decryptRow',
      message: 'A message could not be decrypted and was skipped.',
      timestamp: Date.now(),
      metadata: { messageId: row.id, messageType: row.message_type },
    })
    return null
  }
}

const PERSISTED_CONTENT_TYPES = new Set(['message', 'initial', 'request'])

let decryptChain: Promise<unknown> = Promise.resolve()

function decryptRowInOrder(
  row: SignalMessageRow,
  myUuid: string,
  onFailed?: () => void,
): Promise<DecryptedSignalMessage | null> {
  const run = decryptChain.then(async () => {
    if (PERSISTED_CONTENT_TYPES.has(row.message_type) && await hasMessage(row.id)) return null
    return decryptRow(row, myUuid, onFailed)
  })
  decryptChain = run.catch(() => {})
  return run
}

type DecryptOutcome =
  | { kind: 'ok'; decrypted: DecryptedSignalMessage | null }
  | { kind: 'failed' }
  | { kind: 'transient' }
  | { kind: 'locked' }

async function decryptForDrain(row: SignalMessageRow, myUuid: string): Promise<DecryptOutcome> {
  let failed = false
  try {
    const decrypted = await decryptRowInOrder(row, myUuid, () => { failed = true })
    return failed ? { kind: 'failed' } : { kind: 'ok', decrypted }
  } catch (e) {
    if (e instanceof VaultLockedError) return { kind: 'locked' }
    return isTransientFailure(e) ? { kind: 'transient' } : { kind: 'failed' }
  }
}

const VAULT_PAGE_SIZE = 200

const ROW_MAX_ATTEMPTS = 3

const ROW_ATTEMPT_SPACING_MS = 60_000

type RowFailures = Record<string, { n: number; at: number }>

const rowFailuresKey = (scope: string) => `vault_failures:${scope}`

function readRowFailures(scope: string): RowFailures {
  try {
    const raw = localStorage.getItem(rowFailuresKey(scope))
    return raw ? JSON.parse(raw) as RowFailures : {}
  } catch { return {} }
}

function writeRowFailures(scope: string, map: RowFailures): void {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(rowFailuresKey(scope))
    else localStorage.setItem(rowFailuresKey(scope), JSON.stringify(map))
  } catch { }
}

function recordRowFailure(scope: string, rowId: string): number | null {
  const stored = readRowFailures(scope)
  const now = Date.now()
  const prev = stored[rowId]
  const attempts = prev && now - prev.at < ROW_ATTEMPT_SPACING_MS ? prev.n : (prev?.n ?? 0) + 1
  if (attempts < ROW_MAX_ATTEMPTS) {
    if (attempts !== prev?.n) {
      stored[rowId] = { n: attempts, at: now }
      writeRowFailures(scope, stored)
    }
    return null
  }
  delete stored[rowId]
  writeRowFailures(scope, stored)
  return attempts
}

function clearRowFailure(scope: string, rowId: string): void {
  const stored = readRowFailures(scope)
  if (!(rowId in stored)) return
  delete stored[rowId]
  writeRowFailures(scope, stored)
}

const PART_VAULT = 1
const PART_DEVICE = 2
const PART_VAULT_FULL = 4
const ALL_PARTS = PART_VAULT | PART_DEVICE | PART_VAULT_FULL

const DOORBELL_OVERLAP_MS = 10_000

const RETRY_BACKOFF_MS = [2_000, 5_000, 15_000, 30_000, 60_000]

function useDrainScheduler(
  label: string,
  run: (parts: number) => Promise<number>,
  isPageVisible: boolean,
): (parts?: number) => void {
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  }, [run])

  const state = useRef({
    alive: true,
    visible: isPageVisible,
    running: false,
    pending: 0,
    failed: 0,
    attempt: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
  })

  const clearRetry = useCallback(() => {
    const s = state.current
    if (s.timer) { clearTimeout(s.timer); s.timer = null }
  }, [])

  const trigger = useCallback((parts: number = ALL_PARTS) => {
    const s = state.current
    s.pending |= parts
    if (s.running || !s.alive || (s.pending | s.failed) === 0) return
    clearRetry()
    s.pending |= s.failed
    s.failed = 0
    s.running = true
    const todo = s.pending
    s.pending = 0
    void runRef.current(todo)
      .catch((e) => {
        logger.warn(`${label} drain threw:`, e instanceof Error ? e.message : e)
        return todo
      })
      .then((failed) => {
        s.running = false
        if (failed === 0) s.attempt = 0
        if (s.pending) {
          trigger(failed)
          return
        }
        if (failed && s.visible && s.alive) {
          s.failed |= failed
          const delay = RETRY_BACKOFF_MS[Math.min(s.attempt, RETRY_BACKOFF_MS.length - 1)]
          s.attempt++
          s.timer = setTimeout(() => {
            s.timer = null
            trigger(0)
          }, delay)
        }
      })
  }, [label, clearRetry])

  useEffect(() => {
    state.current.visible = isPageVisible
    if (!isPageVisible) {
      clearRetry()
      state.current.attempt = 0
    }
  }, [isPageVisible, clearRetry])

  useEffect(() => {
    const s = state.current
    s.alive = true
    return () => {
      s.alive = false
      clearRetry()
    }
  }, [clearRetry])

  return trigger
}

const PROCESSED_GUARD_MAX = 1000

function trackProcessed(guard: MutableRefObject<Set<string>>, id: string): void {
  guard.current.add(id)
  if (guard.current.size > PROCESSED_GUARD_MAX) {
    guard.current = new Set(Array.from(guard.current).slice(-PROCESSED_GUARD_MAX / 2))
  }
}

async function ackRows(ids: string[], recipientId: string, source: string): Promise<boolean> {
  if (ids.length === 0) return true
  const result = await markMessagesRead(ids, recipientId)
  if (result.ok) return true
  errorBus.emit({ code: ErrorCode.SYNC_FAILED, source, message: 'Failed to mark processed messages as read', timestamp: Date.now(), metadata: { error: result.error } })
  return false
}

export function useSignalMessages({
  userId,
  localDeviceId,
  clinicId,
  surrogateClinicIds,
  clinicDeviceId,
  isDevRole,
  isAuthenticated,
  isPageVisible,
  onMessage,
  onDelete,
}: UseSignalMessagesOptions): void {
  const onMessageRef = useRef(onMessage)
  useEffect(() => {
    onMessageRef.current = onMessage
  }, [onMessage])

  const onDeleteRef = useRef(onDelete)
  useEffect(() => {
    onDeleteRef.current = onDelete
  }, [onDelete])

  const isAuthenticatedRef = useRef(isAuthenticated)
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated
  }, [isAuthenticated])

  const localDeviceIdRef = useRef(localDeviceId)
  useEffect(() => {
    localDeviceIdRef.current = localDeviceId
  }, [localDeviceId])

  const userIdRef = useRef(userId)
  useEffect(() => {
    userIdRef.current = userId
  }, [userId])

  const surrogateKey = surrogateClinicIds.join(',')
  const clinicIds = useMemo(
    () => Array.from(new Set([clinicId, ...surrogateClinicIds].filter((x): x is string => !!x))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinicId, surrogateKey],
  )
  const clinicIdsRef = useRef(clinicIds)
  useEffect(() => {
    clinicIdsRef.current = clinicIds
  }, [clinicIds])

  const clinicDeviceIdRef = useRef(clinicDeviceId)
  useEffect(() => {
    clinicDeviceIdRef.current = clinicDeviceId
  }, [clinicDeviceId])

  const processedIds = useRef(new Set<string>())

  const restoreWaitedFor = useRef<string | null>(null)

  const applyDecrypted = useCallback((
    row: SignalMessageRow,
    decrypted: DecryptedSignalMessage,
    myUuid: string,
    myDeviceId: string,
  ) => {
    if (decrypted.messageType === 'delete') {
      try {
        const { originIds } = JSON.parse(decrypted.plaintext) as { originIds: string[] }
        deleteMessagesByOriginIdFromDb(originIds).catch(e => errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useSignalMessages.apply', message: 'Failed to delete messages from local DB', timestamp: Date.now(), metadata: { error: e } }))
        onDeleteRef.current?.(originIds)
        hardDeleteByOriginId(originIds).catch(e => errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useSignalMessages.apply', message: 'Failed to hard-delete origin messages from server', timestamp: Date.now(), metadata: { error: e } }))
        if (row.recipient_device_id !== VAULT_DEVICE_ID) {
          hardDeleteMessages([decrypted.id]).catch(e => errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useSignalMessages.apply', message: 'Failed to hard-delete processed message from server', timestamp: Date.now(), metadata: { error: e } }))
        }
        if (userIdRef.current) scheduleBackup(userIdRef.current)
      } catch { }
      return
    }

    onMessageRef.current(decrypted)

    if (isConversationContent(decrypted, myUuid)) {
      sendDeliveryReceipt(
        decrypted.senderId,
        [row.id],
        myUuid,
        myDeviceId,
        row.origin_id ? [row.origin_id] : undefined,
      ).catch(() => {})
    }
  }, [])


  const drainVault = useCallback(async (myUuid: string, myDeviceId: string, overlapMs: number): Promise<boolean> => {
    if (restoreWaitedFor.current !== myUuid) {
      await Promise.race([whenRestoreSettled(), new Promise(r => setTimeout(r, 15_000))])
      restoreWaitedFor.current = myUuid
      if (userIdRef.current !== myUuid) return true
    }

    let cursor
    try {
      cursor = await loadVaultCursor(myUuid, myDeviceId)
    } catch {
      return false
    }
    if (!cursor) {
      const watermark = getRestoredVaultWatermark()
      if (watermark) seedVaultCursor(myUuid, myDeviceId, watermark)
      cursor = currentVaultCursor()
    }
    let since = cursor
      ? new Date(Date.parse(cursor.createdAt) - overlapMs).toISOString()
      : null

    const scope = `${myUuid}:${myDeviceId}`
    let holdCursor = false
    try {
      for (;;) {
        const page = await fetchVaultTail(myUuid, since, VAULT_PAGE_SIZE)
        if (!page.ok) {
          logger.warn('Vault drain fetch failed:', page.error)
          return false
        }
        for (const row of page.data) {
          if (userIdRef.current !== myUuid) return true
          const advance = () => { if (!holdCursor) advanceVaultCursor(row) }

          if (wasVaultRowProcessed(row.id)) { advance(); continue }
          if (row.sender_device_id === myDeviceId) {
            markVaultRowProcessed(row.id)
            advance()
            continue
          }

          const outcome = await decryptForDrain(row, myUuid)
          if (outcome.kind === 'locked') {
            useAuthStore.getState().setVaultKeyPromptNeeded(true)
            return true
          }
          if (outcome.kind === 'transient') return false
          if (outcome.kind === 'failed') {
            const attempts = recordRowFailure(scope, row.id)
            if (attempts === null) {
              holdCursor = true
              continue
            }
            logger.warn(`Vault row ${row.id} undecryptable after ${attempts} attempts — skipping`)
          } else {
            clearRowFailure(scope, row.id)
          }

          markVaultRowProcessed(row.id)
          if (outcome.kind === 'ok' && outcome.decrypted) applyDecrypted(row, outcome.decrypted, myUuid, myDeviceId)
          advance()
        }
        if (page.data.length < VAULT_PAGE_SIZE) break
        const last = page.data[page.data.length - 1].created_at
        if (last === since) break
        since = last
      }
    } finally {
      void flushVaultCursor()
    }
    return !holdCursor
  }, [applyDecrypted])

  const drainDeviceInbox = useCallback(async (myUuid: string, myDeviceId: string): Promise<boolean> => {
    const result = await fetchUnreadMessages(myUuid, myDeviceId)
    if (!result.ok) {
      logger.warn('Device inbox fetch failed:', result.error)
      return false
    }
    if (result.data.length > 0) logger.debug(`Device inbox: ${result.data.length} unread`)

    const scope = `${myUuid}:${myDeviceId}`
    const ack: string[] = []
    let retry = false
    const queued = result.data
      .filter(row => {
        if (row.recipient_device_id === VAULT_DEVICE_ID) return false
        if (processedIds.current.has(row.id)) { ack.push(row.id); return false }
        return true
      })
      .map(row => ({ row, pending: decryptForDrain(row, myUuid) }))

    for (const { row, pending } of queued) {
      const outcome = await pending
      if (userIdRef.current !== myUuid) return true
      if (outcome.kind === 'transient' || outcome.kind === 'locked') { retry = true; continue }
      if (outcome.kind !== 'ok') {
        const attempts = recordRowFailure(scope, row.id)
        if (attempts === null) { retry = true; continue }
        logger.warn(`Device row ${row.id} undecryptable after ${attempts} attempts — acking`)
      } else {
        clearRowFailure(scope, row.id)
        if (outcome.decrypted) applyDecrypted(row, outcome.decrypted, myUuid, myDeviceId)
      }
      trackProcessed(processedIds, row.id)
      ack.push(row.id)
    }

    return (await ackRows(ack, myUuid, 'useSignalMessages.deviceInbox')) && !retry
  }, [applyDecrypted])

  const drainPersonal = useCallback(async (parts: number): Promise<number> => {
    const myUuid = userIdRef.current
    const myDeviceId = localDeviceIdRef.current
    if (!isAuthenticatedRef.current || !myUuid || !myDeviceId) return 0
    void flushPendingVaultSends().catch(() => {})
    let failed = 0
    if ((parts & PART_DEVICE) && !(await drainDeviceInbox(myUuid, myDeviceId))) failed |= PART_DEVICE
    const overlapMs = parts & PART_VAULT_FULL ? CURSOR_OVERLAP_MS : DOORBELL_OVERLAP_MS
    if ((parts & (PART_VAULT | PART_VAULT_FULL)) && !(await drainVault(myUuid, myDeviceId, overlapMs))) {
      failed |= PART_VAULT | PART_VAULT_FULL
    }
    return failed
  }, [drainVault, drainDeviceInbox])


  const drainClinics = useCallback(async (): Promise<number> => {
    const myClinicDeviceId = clinicDeviceIdRef.current
    const ids = clinicIdsRef.current
    if (!isAuthenticatedRef.current || !userIdRef.current || !myClinicDeviceId || ids.length === 0) return 0

    const results = await Promise.all(
      ids.map(cId => fetchUnreadMessages(cId, myClinicDeviceId).then(r => ({ cId, r }))),
    )

    let failed = 0
    for (const { cId, r } of results) {
      if (!r.ok) {
        logger.warn(`Clinic drain ${cId} fetch failed:`, r.error)
        failed = ALL_PARTS
        continue
      }
      if (r.data.length > 0) logger.debug(`Clinic drain ${cId}: ${r.data.length} unread`)

      const scope = `${cId}:${myClinicDeviceId}`
      const ack: string[] = []
      for (const row of r.data) {
        if (processedIds.current.has(row.id)) { ack.push(row.id); continue }
        try {
          const envelope = row.payload as unknown as SealedEnvelope
          const senderDeviceId = row.sender_device_id ?? 'unknown'
          const { plaintext: rawPlaintext } = await processClinicIncomingMessage(senderDeviceId, envelope, cId, undefined, undefined, row.sender_id ?? undefined)
          clearRowFailure(scope, row.id)
          const { content } = parseMessageContent(rawPlaintext)
          if (isCalendarEvent(content)) {
            routeCalendarEvent(content)
          } else if (isMapOverlay(content)) {
            await routeMapOverlay(content).catch(() => {})
          } else if (isMapFeature(content)) {
            await routeMapFeature(content).catch(() => {})
          } else if (isPropertyEvent(content)) {
            await routePropertyEvent(content).catch(() => {})
          } else if (isAuditEvent(content)) {
            await routeAuditEvent(content).catch(() => {})
          } else if (isReadinessSummary(content)) {
            await routeReadinessSummary(content).catch(() => {})
          }
        } catch (e) {
          if (isTransientFailure(e)) {
            failed = ALL_PARTS
            continue
          }
          if (isUnrecoverableClinicDecrypt(e)) {
            logger.warn(`Dropping undecryptable clinic message ${row.id} (marking read):`, e instanceof Error ? e.message : e)
          } else {
            const attempts = recordRowFailure(scope, row.id)
            if (attempts === null) {
              logger.warn(`Failed to decrypt clinic message ${row.id}:`, e instanceof Error ? e.message : e)
              failed = ALL_PARTS
              continue
            }
            logger.warn(`Clinic row ${row.id} undecryptable after ${attempts} attempts — acking`)
          }
        }
        trackProcessed(processedIds, row.id)
        ack.push(row.id)
      }

      if (!(await ackRows(ack, cId, 'useSignalMessages.clinicDrain'))) failed = ALL_PARTS
    }
    return failed
  }, [])

  const triggerPersonal = useDrainScheduler('personal', drainPersonal, isPageVisible)
  const triggerClinic = useDrainScheduler('clinic', drainClinics, isPageVisible)


  useEffect(() => {
    if (isAuthenticated && userId && localDeviceId) triggerPersonal()
  }, [isAuthenticated, userId, localDeviceId, triggerPersonal])

  useEffect(() => {
    if (isAuthenticated && userId && clinicIds.length > 0 && clinicDeviceId) triggerClinic()
  }, [isAuthenticated, userId, clinicIds, clinicDeviceId, triggerClinic])

  const prevVisibleRef = useRef(isPageVisible)
  useEffect(() => {
    if (isPageVisible && !prevVisibleRef.current) {
      triggerPersonal()
      triggerClinic()
    } else if (!isPageVisible) {
      void flushVaultCursor()
    }
    prevVisibleRef.current = isPageVisible
  }, [isPageVisible, triggerPersonal, triggerClinic])

  useEffect(() => {
    const drainAll = () => {
      triggerPersonal()
      triggerClinic()
    }
    window.addEventListener('online', drainAll)
    window.addEventListener('backup-restored', drainAll)
    window.addEventListener(VAULT_UNLOCKED_EVENT, drainAll)
    return () => {
      window.removeEventListener('online', drainAll)
      window.removeEventListener('backup-restored', drainAll)
      window.removeEventListener(VAULT_UNLOCKED_EVENT, drainAll)
    }
  }, [triggerPersonal, triggerClinic])

  const handlePersonalStatus = useCallback((status: string) => {
    if (status === 'SUBSCRIBED') triggerPersonal(PART_VAULT | PART_DEVICE)
  }, [triggerPersonal])
  const handleClinicStatus = useCallback((status: string) => {
    if (status === 'SUBSCRIBED') triggerClinic()
  }, [triggerClinic])


  const handlePayload = useCallback(
    (payload: RealtimePostgresChangesPayload<SignalMessageRow>) => {
      if (payload.eventType !== 'INSERT') return
      const row = payload.new as SignalMessageRow
      const myDeviceId = localDeviceIdRef.current
      if (row.sender_device_id && row.sender_device_id === myDeviceId) return
      if (row.recipient_device_id === VAULT_DEVICE_ID) triggerPersonal(PART_VAULT)
      else if (!row.recipient_device_id || row.recipient_device_id === myDeviceId) triggerPersonal(PART_DEVICE)
    },
    [triggerPersonal],
  )

  const postgresFilter = useMemo(
    () => ({
      table: 'signal_messages',
      filter: `recipient_id=eq.${userId}`,
      event: 'INSERT' as const,
    }),
    [userId],
  )

  const handleClinicPayload = useCallback(
    (payload: RealtimePostgresChangesPayload<SignalMessageRow>) => {
      if (payload.eventType !== 'INSERT') return
      const row = payload.new as SignalMessageRow
      const myClinicDeviceId = clinicDeviceIdRef.current
      if (!myClinicDeviceId) return
      if (!row.recipient_id || !clinicIdsRef.current.includes(row.recipient_id)) return
      if (row.recipient_device_id && row.recipient_device_id !== myClinicDeviceId) return
      triggerClinic()
    },
    [triggerClinic],
  )

  const clinicPostgresFilter = useMemo(
    () => ({
      table: 'signal_messages',
      filter: `recipient_device_id=eq.${clinicDeviceId}`,
      event: 'INSERT' as const,
    }),
    [clinicDeviceId],
  )

  useSupabaseSubscription<SignalMessageRow>({
    shouldSubscribe: isAuthenticated && clinicIds.length > 0 && !!clinicDeviceId && isPageVisible,
    channelName: `clinic-signal:${clinicIds.join('-')}`,
    postgresFilter: clinicPostgresFilter,
    onPayload: handleClinicPayload,
    logger,
    onStatus: handleClinicStatus,
  })

  useSupabaseSubscription<SignalMessageRow>({
    shouldSubscribe: isAuthenticated && !!userId && isPageVisible,
    channelName: `signal-messages:${userId}`,
    postgresFilter,
    onPayload: handlePayload,
    logger,
    onStatus: handlePersonalStatus,
  })


  const handleSystemPayload = useCallback(
    (payload: RealtimePostgresChangesPayload<SignalMessageRow>) => {
      if (payload.eventType !== 'INSERT') return
      drainSystemInbox().catch(e =>
        logger.warn('system realtime drain failed:', e instanceof Error ? e.message : e),
      )
    },
    [],
  )

  const systemPostgresFilter = useMemo(
    () => ({
      table: 'signal_messages',
      filter: `recipient_id=eq.${SYSTEM_USER_ID}`,
      event: 'INSERT' as const,
    }),
    [],
  )

  useSupabaseSubscription<SignalMessageRow>({
    shouldSubscribe: isAuthenticated && isDevRole && isPageVisible,
    channelName: `signal-system:${userId ?? 'anon'}`,
    postgresFilter: systemPostgresFilter,
    onPayload: handleSystemPayload,
    logger,
  })
}
