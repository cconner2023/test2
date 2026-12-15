import { useCallback, useRef, useEffect } from 'react'
import { createLogger } from '../Utilities/Logger'
import { useAuth } from './useAuth'
import { usePageVisibility } from './usePageVisibility'
import { useSignalMessages } from './useSignalMessages'
import {
  fetchPeerBundlePublic,
  fetchGroupConversation,
  markMessagesRead,
  hardDeleteByOriginId,
  hardDeleteRecipientOrigin,
  hardDeleteSystemOrigin,
} from '../lib/signal/signalService'
import {
  fetchMyGroups as fetchMyGroupsRpc,
  createGroup as createGroupRpc,
  leaveGroup as leaveGroupRpc,
  renameGroup as renameGroupRpc,
  addGroupMember as addGroupMemberRpc,
  removeGroupMember as removeGroupMemberRpc,
  promoteGroupMember as promoteGroupMemberRpc,
  demoteGroupMember as demoteGroupMemberRpc,
  purgeGroup as purgeGroupRpc,
  fetchGroupMembers as fetchGroupMembersRpc,
} from '../lib/signal/groupService'
import type { GroupInfo, GroupMember } from '../lib/signal/groupTypes'
import {
  getLocalDeviceId,
} from '../lib/signal/keyManager'
import { sendToUser } from '../lib/signal/vaultSend'
import { deleteSenderKeysForGroup } from '../lib/signal/senderKeyStore'
import {
  getGroupSecretMeta,
  setGroupSecret,
  deleteGroupSecret,
  generateGroupSecret,
} from '../lib/signal/groupNameCrypto'
import { onGroupRefresh } from '../lib/signal/groupRefreshBus'
import { VAULT } from '../lib/constants'
import {
  saveMessage,
  updateReadAt,
  updateMessageText,
  markDelivered,
  deleteMessages as deleteMessagesFromDb,
  deleteMessagesByOriginId as deleteMessagesByOriginIdFromDb,
} from '../lib/signal/messageStore'
import {
  serializeContent,
  withReplyTo,
} from '../lib/signal/messageContent'
import type { MessageContent, ImageContent, VoiceContent, ReplyTo, OutsideSessionContent } from '../lib/signal/messageContent'
import type { CallSignalBody } from '../lib/webrtc/callSignalBus'
import { getOrCreateClinicSystemGroup } from '../lib/systemMessageService'
import { revokeOutsideEntity } from '../lib/outsideEntityService'
import { routeOutsideEntityReply } from '../lib/outsideEntityRouting'
import { getOutsideEntityChannel, removeOutsideEntityChannel } from '../lib/outsideEntityChannelStore'
import {
  SYSTEM_USER_ID,
  ensureSystemIdentity,
  encryptAsSystem,
  sendSystemEnvelopeToDevice,
} from '../lib/signal/systemIdentity'
import { useCalendarStore } from '../stores/useCalendarStore'
import { isCalendarEvent, routeCalendarEvent } from '../lib/calendarRouting'
import { isMapOverlay, isMapFeature, routeMapOverlay, routeMapFeature } from '../lib/mapOverlayRouting'
import { isPropertyEvent, routePropertyEvent } from '../lib/propertyEventRouting'
import { isAuditEvent, routeAuditEvent } from '../lib/auditRouting'
import { uploadEncryptedAttachment, attachmentFailureMessage, deleteAttachments } from '../lib/signal/attachmentService'
import { emitErrorToast } from '../lib/errorFeedback'
import { createBackup, markHydrationComplete } from '../lib/signal/backupService'
import { ok as okResult, type Result } from '../lib/result'
import { errorBus } from '../lib/errorBus'
import { ErrorCode } from '../lib/errorCodes'
import { resizeImage, getImageDimensions, generateThumbnail, dataUrlToBlob } from '../Utilities/imageUtils'
import type { VoiceRecordingResult } from '../Utilities/voiceUtils'
import type { DecryptedSignalMessage, SyncMessagePayload } from '../lib/signal/transportTypes'
import { rpcResultToBundle } from '../lib/clinicFanOut'
import { useMessagingStore } from '../stores/useMessagingStore'
import { serverNowIso } from '../lib/serverClock'

const logger = createLogger('Messages')

const GROUP_ANNOUNCE = {
  created: 'created this group',
  memberAdded: 'added a member to this group',
  memberRemoved: 'removed a member from this group',
} as const

export type RequestStatus = 'none' | 'sent' | 'received' | 'accepted'

export function getRequestStatus(
  msgs: DecryptedSignalMessage[] | undefined,
  userId: string
): RequestStatus {
  if (!msgs || msgs.length === 0) return 'none'

  for (const m of msgs) {
    if (m.messageType === 'request-accepted') return 'accepted'
  }

  let weSentRequest = false
  let peerSentRequest = false
  for (const m of msgs) {
    if (m.messageType === 'request' && m.senderId === userId) weSentRequest = true
    if (m.messageType === 'request' && m.senderId !== userId) peerSentRequest = true
  }

  if (weSentRequest && peerSentRequest) return 'accepted'

  if (weSentRequest) {
    for (const m of msgs) {
      if (m.senderId !== userId && (m.messageType === 'message' || m.messageType === 'initial')) return 'accepted'
    }
    return 'sent'
  }
  if (peerSentRequest) return 'received'
  return 'none'
}

async function sendSyncToOwnDevices(
  userId: string,
  localDeviceId: string,
  syncPayload: SyncMessagePayload,
  forGroupId?: string,
  originId?: string
): Promise<void> {
  if (forGroupId) syncPayload.forGroupId = forGroupId
  if (originId) syncPayload.originId = originId
  await sendToUser(userId, localDeviceId, userId, JSON.stringify(syncPayload), 'sync', { originId, silent: true })
}

async function sendReadSyncToOwnDevices(
  userId: string,
  localDeviceId: string,
  serializedPayload: string,
): Promise<void> {
  await sendToUser(userId, localDeviceId, userId, serializedPayload, 'sync', { silent: true })
}

async function encryptAndSendToPeer(
  userId: string,
  localDeviceId: string,
  peerId: string,
  serialized: string,
  messageType: 'message' | 'request',
  groupId?: string,
  originId?: string,
): Promise<Result<string>> {
  return sendToUser(userId, localDeviceId, peerId, serialized, messageType, { groupId, originId })
}

async function encryptAndSendCallSignal(
  userId: string,
  localDeviceId: string,
  peerId: string,
  serialized: string,
): Promise<Result<string>> {
  return sendToUser(userId, localDeviceId, peerId, serialized, 'call-signal', { silent: true })
}

async function wrapGroupPayload(groupId: string, serialized: string): Promise<string> {
  const secretMeta = await getGroupSecretMeta(groupId)
  if (!secretMeta) return serialized
  return JSON.stringify({ __g: { s: secretMeta.secret, e: secretMeta.epoch }, c: serialized })
}

async function encryptAndSendToGroupMembers(
  userId: string,
  localDeviceId: string,
  groupId: string,
  serialized: string,
  originId: string,
  members: GroupMember[],
  silent?: boolean,
): Promise<Result<string>> {
  const wrapped = await wrapGroupPayload(groupId, serialized)
  let firstServerId: string | null = null
  const unreachable: string[] = []
  for (const member of members) {
    if (member.userId === userId) continue
    const result = await sendToUser(userId, localDeviceId, member.userId, wrapped, 'message', { groupId, originId, silent })
    if (result.ok) {
      firstServerId ??= result.data
    } else {
      unreachable.push(member.userId)
    }
  }
  if (unreachable.length > 0) {
    logger.info(`Group ${groupId}: ${unreachable.length} member(s) unreachable, skipped.`)
  }

  return okResult(firstServerId ?? crypto.randomUUID())
}

export async function resizeAndThumbnail(file: File, original = false): Promise<{
  resizedDataUrl: string
  width: number
  height: number
  thumbnail: string
}> {
  const resizedDataUrl = original ? await resizeImage(file, 4096, 0.92) : await resizeImage(file, 800, 0.7)
  const { width, height } = await getImageDimensions(resizedDataUrl)
  const thumbnail = await generateThumbnail(resizedDataUrl, 60, 0.5)
  return { resizedDataUrl, width, height, thumbnail }
}

export interface UseMessagesReturn {
  sendMessage: (peerId: string, text: string, threadId?: string) => Promise<boolean>
  sendImage: (peerId: string, file: File, opts?: { original?: boolean; threadId?: string }) => Promise<boolean>
  sendStructured: (peerId: string, content: MessageContent, originId: string, preview: string, opts?: { openAsRequest?: boolean; threadId?: string }) => Promise<boolean>
  reactToMessage: (conversationKey: string, message: DecryptedSignalMessage, emoji: string) => void
  sendVoice: (peerId: string, recording: VoiceRecordingResult, opts?: { threadId?: string }) => Promise<boolean>
  sendCallSignal: (peerId: string, signal: CallSignalBody) => Promise<boolean>
  acceptRequest: (peerId: string) => Promise<void>
  getRequestStatusForPeer: (peerId: string) => RequestStatus
  fetchHistory: (peerId: string) => Promise<void>
  markAsRead: (peerId: string) => void
  editMessage: (peerId: string, messageId: string, newText: string) => void
  deleteMessages: (peerId: string, messageIds: string[]) => Promise<void>
  deleteConversation: (conversationKey: string) => Promise<void>
  sendSystemMessageToUser: (peerId: string, text: string) => Promise<boolean>
  sendSystemMessageToClinic: (clinicId: string, text: string) => Promise<boolean>
  sendGroupStructured: (groupId: string, content: MessageContent, originId: string, preview: string, opts?: { threadId?: string }) => Promise<boolean>
  sendGroupMessage: (groupId: string, text: string, threadId?: string) => Promise<boolean>
  sendGroupImage: (groupId: string, file: File, opts?: { original?: boolean; threadId?: string }) => Promise<boolean>
  sendGroupVoice: (groupId: string, recording: VoiceRecordingResult, opts?: { threadId?: string }) => Promise<boolean>
  createGroup: (name: string, memberIds: string[]) => Promise<string | null>
  leaveGroup: (groupId: string) => Promise<void>
  renameGroup: (groupId: string, name: string) => Promise<void>
  addGroupMember: (groupId: string, userId: string) => Promise<void>
  removeGroupMember: (groupId: string, userId: string) => Promise<void>
  promoteGroupMember: (groupId: string, userId: string) => Promise<{ ok: boolean; error?: string }>
  demoteGroupMember: (groupId: string, userId: string) => Promise<{ ok: boolean; error?: string }>
  purgeGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>
  fetchGroupMembers: (groupId: string) => Promise<GroupMember[]>
  fetchGroupHistory: (groupId: string) => Promise<void>
  refreshGroups: () => Promise<void>
  onIncomingRef: React.MutableRefObject<((msg: DecryptedSignalMessage) => void) | null>
  activePeerRef: React.MutableRefObject<string | null>
}

const store = useMessagingStore.getState

async function purgeLocalGroup(groupId: string): Promise<void> {
  await store().deleteConversation(groupId).catch(() => {})
  store().removeGroup(groupId)
  await deleteSenderKeysForGroup(groupId).catch(() => {})
  await deleteGroupSecret(groupId).catch(() => {})
}

export function useMessages(): UseMessagesReturn {
  const { user, localSession, isAuthenticated, clinicId, surrogateClinicIds, isDevRole } = useAuth()
  const userId = user?.id ?? null

  const hydrationUserId = user?.id ?? localSession?.userId ?? null
  const isPageVisible = usePageVisibility()

  useEffect(() => {
    if (clinicId) {
      useMessagingStore.getState().setSystemGroupIds(new Set([clinicId]))
    }
  }, [clinicId])

  const activePeerRef = useRef<string | null>(null)

  const serverGroupIdsRef = useRef<Set<string>>(new Set())

  const onIncomingRef = useRef<((msg: DecryptedSignalMessage) => void) | null>(null)

  const acceptRequestRef = useRef<((peerId: string) => Promise<void>) | null>(null)

  const mutualRepairedRef = useRef(false)
  const hydrated = useMessagingStore(s => s.hydrated)
  const storeLocalDeviceId = useMessagingStore(s => s.localDeviceId)
  const storeClinicDeviceId = useMessagingStore(s => s.clinicDeviceId)

  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>

    const load = async () => {
      const id = await getLocalDeviceId()
      if (cancelled) return
      if (id) {
        useMessagingStore.getState().setLocalDeviceId(id)
      } else {
        timer = setTimeout(load, 300)
      }
    }

    load()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [isAuthenticated])

  const addMessage = useCallback((msg: DecryptedSignalMessage) => {
    store().addMessage(msg)

    if (msg.status === 'sending') return

    if (userId) {
      saveMessage(msg, userId).catch(e =>
        errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.addMessage', message: 'Failed to save message locally', timestamp: Date.now(), metadata: { error: e } })
      )
    }
  }, [userId])

  const handleIncomingMessage = useCallback(async (msg: DecryptedSignalMessage) => {
    if (msg._deliveryReceipt) {
      const { messageIds, originIds } = msg._deliveryReceipt
      const deliveredBy = msg.senderId
      const affected = store().applyDeliveryReceipt({ messageIds, originIds, deliveredBy })
      if (affected.length > 0) markDelivered(affected, deliveredBy).catch(() => {})
      markMessagesRead([msg.id]).catch(() => {})
      return
    }

    if (msg._readSync) {
      const { peerId, messageIds, readAt } = msg._readSync

      let originIds: string[] = []
      try {
        const parsed = JSON.parse(msg.plaintext) as { originIds?: unknown }
        if (Array.isArray(parsed.originIds)) {
          originIds = parsed.originIds.filter((x): x is string => typeof x === 'string')
        }
      } catch {  }
      const idSet = new Set(messageIds)
      const originSet = new Set(originIds)
      const localIds = (store().conversations[peerId] ?? [])
        .filter(m => idSet.has(m.id) || (m.originId && originSet.has(m.originId)))
        .map(m => m.id)
      updateReadAt(localIds, readAt).catch(e =>
        errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.handleIncomingMessage', message: 'Failed to apply remote read sync to IDB', timestamp: Date.now(), metadata: { error: e } })
      )
      store().applyReadSync(peerId, localIds, readAt)
      markMessagesRead([msg.id]).catch(() => {})
      return
    }

    if (msg.messageType === 'sync') {
      try {
        const parsed = JSON.parse(msg.plaintext) as Record<string, unknown>
        if (parsed.__syncType === 'conversation-deleted') {
          const conversationKey = parsed.conversationKey as string

          const through = typeof parsed.through === 'string' ? parsed.through
            : typeof parsed.deletedAt === 'string' ? parsed.deletedAt
            : undefined
          const origins = Array.isArray(parsed.origins)
            ? parsed.origins.filter((x): x is string => typeof x === 'string')
            : []
          const accepted = !store().groups[conversationKey] && !!userId
            && getRequestStatus(store().conversations[conversationKey], userId) === 'accepted'

          await store().deleteConversation(conversationKey, {
            ...(through && { bound: { through, origins } }),
            preserveAcceptance: accepted,
          })
          await removeOutsideEntityChannel(conversationKey).catch(() => {})
          markMessagesRead([msg.id]).catch(() => {})
          return
        }
      } catch {  }
    }

    if (isCalendarEvent(msg.content)) {
      routeCalendarEvent(msg.content)
      return
    }

    if (isMapOverlay(msg.content)) {
      await routeMapOverlay(msg.content).catch(() => {})
      return
    }

    if (isMapFeature(msg.content)) {
      await routeMapFeature(msg.content).catch(() => {})
      return
    }

    if (isPropertyEvent(msg.content)) {
      await routePropertyEvent(msg.content).catch(() => {})
      return
    }

    if (isAuditEvent(msg.content)) {
      await routeAuditEvent(msg.content).catch(() => {})
      return
    }

    if (msg.content?.type === 'reaction') {
      const { targetId, emoji, remove } = msg.content
      const conversationKey = msg.groupId ?? (msg.senderId === userId ? msg.recipientId : msg.senderId)
      store().applyReaction(conversationKey, targetId, emoji, msg.senderId, !!remove)
      const updated = store().conversations[conversationKey]?.find(
        m => m.id === targetId || m.originId === targetId,
      )
      if (updated && userId) saveMessage(updated, userId).catch(() => {})
      markMessagesRead([msg.id]).catch(() => {})
      return
    }

    if (msg.content?.type === 'outside_session') {
      const c = msg.content
      const conversationKey = msg.groupId ?? msg.recipientId
      const exists = (store().conversations[conversationKey] ?? []).some(
        m => m.content?.type === 'outside_session' && m.content.session_id === c.session_id,
      )
      if (!exists) addMessage(msg)
      markMessagesRead([msg.id]).catch(() => {})
      return
    }
    if (msg.content?.type === 'outside_session_update') {
      const upd = msg.content
      const conversationKey = msg.groupId ?? msg.recipientId
      const card = store().conversations[conversationKey]?.find(
        m => m.content?.type === 'outside_session' && m.content.session_id === upd.session_id,
      )
      if (card && card.content?.type === 'outside_session') {
        const prev = card.content
        const replies = upd.reply && !(prev.replies ?? []).some(r => r.reply_id === upd.reply!.reply_id)
          ? [...(prev.replies ?? []), upd.reply]
          : prev.replies
        const merged: OutsideSessionContent = {
          ...prev,
          ...(upd.status === 'ended' ? { status: 'ended' as const } : {}),
          ...(upd.closed_reason ? { closed_reason: upd.closed_reason } : {}),
          ...(upd.closed_at ? { closed_at: upd.closed_at } : {}),
          ...(replies ? { replies } : {}),
        }
        store().updateMessageContent(conversationKey, card.id, merged)
        const updated = store().conversations[conversationKey]?.find(m => m.id === card.id)
        if (updated && userId) saveMessage(updated, userId).catch(() => {})
      }
      markMessagesRead([msg.id]).catch(() => {})
      return
    }

    if (msg.content?.type === 'outside_entity_reply') {
      const reply = msg.content

      markMessagesRead([msg.id]).catch(() => {})
      const text = await routeOutsideEntityReply(reply)

      if (text === null) return
      if (!userId) return

      const relayed: DecryptedSignalMessage = {
        id: reply.message_id,
        senderId: reply.entity_id,
        recipientId: userId,
        plaintext: text,
        content: { type: 'text', text },
        messageType: 'message',
        createdAt: reply.created_at,
        readAt: activePeerRef.current === reply.entity_id ? serverNowIso() : null,
        originId: reply.message_id,
      }
      addMessage(relayed)
      if (activePeerRef.current !== reply.entity_id) onIncomingRef.current?.(relayed)
      return
    }

    if (msg.senderId === userId && msg.recipientId === userId && !msg.readAt) {
      msg.readAt = serverNowIso()
      markMessagesRead([msg.id]).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.handleIncomingMessage', message: 'Failed to mark self-note as read', timestamp: Date.now(), metadata: { error: e } })
      )
    }

    if (
      msg.senderId !== userId &&
      !msg.readAt &&
      activePeerRef.current === (msg.groupId ?? msg.senderId)
    ) {
      const readAtTs = serverNowIso()
      msg.readAt = readAtTs
      markMessagesRead([msg.id]).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.handleIncomingMessage', message: 'Failed to mark message as read on server', timestamp: Date.now(), metadata: { error: e } })
      )
      updateReadAt([msg.id], readAtTs).catch(e =>
        errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.handleIncomingMessage', message: 'Failed to mark message as read in IDB', timestamp: Date.now(), metadata: { error: e } })
      )
    }

    addMessage(msg)

    if (msg.messageType === 'request' && msg.senderId !== userId && userId) {
      const peerMsgs = store().conversations[msg.senderId] ?? []
      const weAlsoRequested = peerMsgs.some(m => m.messageType === 'request' && m.senderId === userId)
      if (weAlsoRequested) void acceptRequestRef.current?.(msg.senderId)
    }

    if (
      msg.senderId !== userId &&
      msg.messageType !== 'request-accepted' &&
      msg.messageType !== 'sync'
    ) {
      onIncomingRef.current?.(msg)
    }
  }, [userId, addMessage])

  const removeMessagesByOriginIds = useCallback((originIds: string[]) => {
    store().removeMessagesByOriginIds(originIds)

    const originSet = new Set(originIds)
    const calendarStore = useCalendarStore.getState()
    for (const event of calendarStore.events) {
      if (event.originId && originSet.has(event.originId)) {
        calendarStore.removeEvent(event.id)
      }
    }
  }, [])

  useSignalMessages({
    userId,
    localDeviceId: useMessagingStore.getState().localDeviceId,
    clinicId: clinicId ?? null,
    surrogateClinicIds,
    clinicDeviceId: storeClinicDeviceId,
    isDevRole,
    isAuthenticated: isAuthenticated && !!useMessagingStore.getState().localDeviceId,
    isPageVisible,
    onMessage: handleIncomingMessage,
    onDelete: removeMessagesByOriginIds,
  })

  useEffect(() => {
    if (!hydrationUserId) return

    let cancelled = false

    async function hydrate() {
      await useMessagingStore.getState().hydrateFromIdb(hydrationUserId!)
      if (!cancelled) markHydrationComplete()
    }

    hydrate().catch(err => logger.warn('IDB hydration failed:', err))

    const onBackupRestored = () => {
      hydrate().catch(err => logger.warn('Post-backup IDB hydration failed:', err))
    }
    window.addEventListener('backup-restored', onBackupRestored)

    return () => {
      cancelled = true
      window.removeEventListener('backup-restored', onBackupRestored)
    }
  }, [hydrationUserId])

  const refreshGroups = useCallback(async () => {
    const result = await fetchMyGroupsRpc()
    if (!result.ok) {
      logger.warn('Failed to fetch groups:', result.error)
      return
    }
    const map: Record<string, GroupInfo> = {}
    for (const g of result.data) {
      map[g.groupId] = g
    }
    const currentIds = new Set(result.data.map(g => g.groupId))

    const prevServerIds = serverGroupIdsRef.current
    const prevGroups = store().groups
    const known = new Set([...prevServerIds, ...Object.keys(prevGroups)])
    const vanished = [...known].filter(id => !currentIds.has(id))
    serverGroupIdsRef.current = currentIds

    useMessagingStore.getState().setGroups(map)

    for (const gid of vanished) {
      if (prevGroups[gid]?.systemType != null) continue
      logger.info(`Group ${gid} no longer accessible — purging local group state`)
      await purgeLocalGroup(gid)
    }
  }, [])

  useEffect(() => {
    if (!userId || !isPageVisible) return
    refreshGroups().catch(e => logger.warn('Group hydration failed:', e))
  }, [userId, isPageVisible, refreshGroups])

  useEffect(() => {
    if (!userId) return
    return onGroupRefresh((groupId) => {
      refreshGroups().catch(e =>
        logger.warn(`Group re-hydration after secret adoption failed (${groupId}):`, e)
      )
    })
  }, [userId, refreshGroups])

  const buildReplyTo = useCallback((peerId: string, threadId: string): ReplyTo | undefined => {
    const msgs = useMessagingStore.getState().conversations[peerId]
    const root = msgs?.find(m => m.originId === threadId) ?? msgs?.find(m => m.id === threadId)
    if (!root) return { messageId: threadId, preview: '' }
    const preview = (root.plaintext || 'Photo').slice(0, 50)
    return { messageId: root.originId ?? root.id, preview }
  }, [])

  const updateMessageStatus = useCallback((
    peerId: string,
    localId: string,
    serverId: string,
  ) => {
    store().updateMessageStatus(peerId, localId, serverId)

    if (userId) {
      const msgs = useMessagingStore.getState().conversations[peerId]
      const confirmed = msgs?.find(m => m.id === serverId)
      if (confirmed) {
        saveMessage(confirmed, userId).catch(e =>
          errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.updateMessageStatus', message: 'Failed to persist confirmed message', timestamp: Date.now(), metadata: { error: e } })
        )
      }
    }
  }, [userId])

  const removeOptimisticMessage = useCallback((peerId: string, localId: string) => {
    store().removeOptimisticMessage(peerId, localId)
  }, [])

  const sendMessage = useCallback(async (peerId: string, text: string, threadId?: string): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) {
      logger.error('sendMessage blocked: userId=', userId, 'localDeviceId=', localDeviceId)
      return false
    }

    const replyTo = threadId ? buildReplyTo(peerId, threadId) : undefined

    if (peerId === userId) {
      const localId = crypto.randomUUID()
      const originId = crypto.randomUUID()
      const now = serverNowIso()
      addMessage({
        id: localId,
        senderId: userId,
        recipientId: userId,
        plaintext: text,
        content: { type: 'text', text, ...(replyTo && { replyTo }) },
        messageType: 'message',
        createdAt: now,
        readAt: now,
        status: 'sending',
        originId,
        ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
      })

      const serialized = serializeContent({ type: 'text', text, ...(replyTo && { replyTo }) })

      try {
        const sendResult = await sendToUser(userId, localDeviceId, userId, serialized, 'message', { originId, silent: true })
        if (!sendResult.ok) {
          logger.error('Self-note fan-out failed:', sendResult.error)
        }

        const confirmedId = crypto.randomUUID()
        updateMessageStatus(userId, localId, confirmedId)

        saveMessage({
          id: confirmedId,
          senderId: userId,
          recipientId: userId,
          plaintext: text,
          content: { type: 'text', text, ...(replyTo && { replyTo }) },
          messageType: 'message',
          createdAt: now,
          readAt: now,
          originId,
          ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
        }, userId).catch(e =>
          errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.sendSelfNote', message: 'Failed to save self-note locally', timestamp: Date.now(), metadata: { error: e } })
        )

        return true
      } catch (e) {
        logger.error('Self-note error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(userId, localId)
        return false
      }
    }

    if (peerId === SYSTEM_USER_ID) {
      const localId = crypto.randomUUID()
      const originId = crypto.randomUUID()
      const now = serverNowIso()
      const content: MessageContent = { type: 'text', text, ...(replyTo && { replyTo }) }
      addMessage({
        id: localId,
        senderId: userId,
        recipientId: SYSTEM_USER_ID,
        plaintext: text,
        content,
        messageType: 'message',
        createdAt: now,
        readAt: null,
        status: 'sending',
        originId,
        ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
      })

      store().setSending(SYSTEM_USER_ID, true)
      try {
        const serialized = serializeContent(content)
        const result = await encryptAndSendToPeer(
          userId, localDeviceId, SYSTEM_USER_ID, serialized, 'message', undefined, originId,
        )
        if (!result.ok) {
          logger.error('System reply send failed:', result.error)
          removeOptimisticMessage(SYSTEM_USER_ID, localId)
          return false
        }
        updateMessageStatus(SYSTEM_USER_ID, localId, result.data)
        return true
      } catch (e) {
        logger.error('System reply error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(SYSTEM_USER_ID, localId)
        return false
      } finally {
        store().setSending(SYSTEM_USER_ID, false)
      }
    }

    const status = getRequestStatus(useMessagingStore.getState().conversations[peerId], userId)

    if (status === 'sent') return false

    if (status === 'none') {
      const localId = crypto.randomUUID()
      const originId = crypto.randomUUID()
      addMessage({
        id: localId,
        senderId: userId,
        recipientId: peerId,
        plaintext: text,
        messageType: 'request',
        createdAt: serverNowIso(),
        readAt: null,
        status: 'sending',
        originId,
        ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
      })

      store().setSending(peerId, true)
      try {
        const serialized = serializeContent({ type: 'text', text, ...(replyTo && { replyTo }) })
        const result = await encryptAndSendToPeer(userId, localDeviceId, peerId, serialized, 'request', undefined, originId)
        if (!result.ok) {
          logger.error('Failed to send request:', result.error)
          removeOptimisticMessage(peerId, localId)
          return false
        }

        updateMessageStatus(peerId, localId, result.data)
        sendSyncToOwnDevices(userId, localDeviceId, {
          forPeerId: peerId, serialized, originalMessageType: 'request',
          originalTimestamp: serverNowIso(), originalMessageId: result.data,
        }, undefined, originId).catch(e =>
          errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendRequest', message: 'Failed to sync request to own devices', timestamp: Date.now(), metadata: { error: e } })
        )
        return true
      } catch (e) {
        logger.error('sendMessage (request) error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(peerId, localId)
        return false
      } finally {
        store().setSending(peerId, false)
      }
    }

    const localId = crypto.randomUUID()
    const originId = crypto.randomUUID()
    const textContent: MessageContent = { type: 'text', text, ...(replyTo && { replyTo }) }
    addMessage({
      id: localId,
      senderId: userId,
      recipientId: peerId,
      plaintext: text,
      content: textContent,
      messageType: 'message',
      createdAt: serverNowIso(),
      readAt: null,
      status: 'sending',
      originId,
      ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
    })

    store().setSending(peerId, true)
    try {
      const serialized = serializeContent(textContent)
      const result = await encryptAndSendToPeer(userId, localDeviceId, peerId, serialized, 'message', undefined, originId)
      if (!result.ok) {
        logger.error('Failed to send message:', result.error)
        removeOptimisticMessage(peerId, localId)
        return false
      }

      updateMessageStatus(peerId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: peerId, serialized, originalMessageType: 'message',
        originalTimestamp: serverNowIso(), originalMessageId: result.data,
      }, undefined, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendMessage', message: 'Failed to sync message to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendMessage error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(peerId, localId)
      return false
    } finally {
      store().setSending(peerId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const sendStructured = useCallback(async (
    peerId: string,
    incoming: MessageContent,
    originId: string,
    preview: string,
    opts?: { openAsRequest?: boolean; threadId?: string },
  ): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(peerId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}
    const content = withReplyTo(incoming, replyTo)

    if (peerId === userId) {
      const localId = crypto.randomUUID()
      const now = serverNowIso()
      addMessage({
        id: localId, senderId: userId, recipientId: userId, plaintext: preview,
        content, messageType: 'message', createdAt: now, readAt: now,
        status: 'sending', originId, ...threaded,
      })
      try {
        const serialized = serializeContent(content)
        await sendToUser(userId, localDeviceId, userId, serialized, 'message', { originId, silent: true })
        const confirmedId = crypto.randomUUID()
        updateMessageStatus(userId, localId, confirmedId)
        saveMessage({
          id: confirmedId, senderId: userId, recipientId: userId, plaintext: preview,
          content, messageType: 'message', createdAt: now, readAt: now, originId, ...threaded,
        }, userId).catch(() => {})
        return true
      } catch (e) {
        logger.error('sendStructured (self) error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(userId, localId)
        return false
      }
    }

    const status = getRequestStatus(useMessagingStore.getState().conversations[peerId], userId)
    if (status === 'sent') return false

    const messageType: 'message' | 'request' = status === 'none' ? 'request' : 'message'
    if (status === 'none' && !opts?.openAsRequest) return false

    const localId = crypto.randomUUID()
    const now = serverNowIso()
    addMessage({
      id: localId, senderId: userId, recipientId: peerId, plaintext: preview,
      content, messageType, createdAt: now, readAt: null,
      status: 'sending', originId, ...threaded,
    })

    store().setSending(peerId, true)
    try {
      const serialized = serializeContent(content)
      const result = await encryptAndSendToPeer(userId, localDeviceId, peerId, serialized, messageType, undefined, originId)
      if (!result.ok) {
        logger.error('Failed to send structured message:', result.error)
        removeOptimisticMessage(peerId, localId)
        return false
      }
      updateMessageStatus(peerId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: peerId, serialized, originalMessageType: messageType,
        originalTimestamp: now, originalMessageId: result.data,
      }, undefined, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendStructured', message: 'Failed to sync structured message to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendStructured error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(peerId, localId)
      return false
    } finally {
      store().setSending(peerId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const reactToMessage = useCallback((conversationKey: string, message: DecryptedSignalMessage, emoji: string) => {
    if (!userId) return
    const targetId = message.originId ?? message.id
    const remove = (message.reactions?.[emoji] ?? []).includes(userId)

    store().applyReaction(conversationKey, targetId, emoji, userId, remove)
    const updatedTarget = store().conversations[conversationKey]?.find(
      m => m.id === message.id || m.originId === targetId,
    )
    if (updatedTarget) saveMessage(updatedTarget, userId).catch(() => {})

    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!localDeviceId) return

    const content: MessageContent = { type: 'reaction', targetId, emoji, ...(remove ? { remove: true } : {}) }
    const serialized = serializeContent(content)
    const originId = crypto.randomUUID()
    const isGroup = !!useMessagingStore.getState().groups[conversationKey]

    void (async () => {
      try {
        if (conversationKey === userId) {
          await sendToUser(userId, localDeviceId, userId, serialized, 'message', { originId, silent: true })
          return
        }

        if (isGroup) {
          const membersResult = await fetchGroupMembersRpc(conversationKey)
          if (!membersResult.ok) return
          const result = await encryptAndSendToGroupMembers(userId, localDeviceId, conversationKey, serialized, originId, membersResult.data)
          if (!result.ok) return
          sendSyncToOwnDevices(userId, localDeviceId, {
            forPeerId: conversationKey, serialized, originalMessageType: 'message',
            originalTimestamp: serverNowIso(), originalMessageId: result.data,
          }, conversationKey, originId).catch(() => {})
          return
        }

        const result = await encryptAndSendToPeer(userId, localDeviceId, conversationKey, serialized, 'message', undefined, originId)
        if (!result.ok) return
        sendSyncToOwnDevices(userId, localDeviceId, {
          forPeerId: conversationKey, serialized, originalMessageType: 'message',
          originalTimestamp: serverNowIso(), originalMessageId: result.data,
        }, undefined, originId).catch(() => {})
      } catch (e) {
        logger.error('reactToMessage error:', e instanceof Error ? e.message : e)
      }
    })()
  }, [userId])

  const sendSystemMessageToUser = useCallback(async (peerId: string, text: string): Promise<boolean> => {
    if (!userId) return false

    const ensure = await ensureSystemIdentity()
    if (!ensure.ok) {
      logger.error('System identity unavailable:', ensure.error)
      return false
    }

    const localId = crypto.randomUUID()
    const originId = crypto.randomUUID()
    const now = serverNowIso()
    const content: MessageContent = { type: 'text', text }

    addMessage({
      id: localId,
      senderId: userId,
      recipientId: peerId,
      plaintext: text,
      content,
      messageType: 'system',
      createdAt: now,
      readAt: null,
      status: 'sending',
      originId,
    })

    store().setSending(peerId, true)
    try {
      const serialized = serializeContent(content)

      let firstServerId: string | null = null
      const bundleResult = await fetchPeerBundlePublic(peerId, VAULT.DEVICE_ID)
      if (bundleResult.ok) {
        const enc = await encryptAsSystem(peerId, VAULT.DEVICE_ID, rpcResultToBundle(bundleResult.data), serialized)
        if (enc.ok) {
          const sendRes = await sendSystemEnvelopeToDevice(peerId, VAULT.DEVICE_ID, enc.data, undefined, originId)
          if (sendRes.ok) firstServerId = sendRes.data
        } else {
          logger.warn(`encryptAsSystem failed for ${peerId}: ${enc.error}`)
        }
      } else {
        logger.warn(`No vault bundle for ${peerId}`)
      }

      if (!firstServerId) {
        removeOptimisticMessage(peerId, localId)
        return false
      }

      updateMessageStatus(peerId, localId, firstServerId)

      const localDeviceId = useMessagingStore.getState().localDeviceId
      if (localDeviceId) {
        const sentCopy = JSON.stringify({
          __systemSentCopy: true,
          forPeerId: peerId,
          serialized,
          originalMessageId: firstServerId,
          originalTimestamp: now,
        })
        try {
          await encryptAndSendToPeer(userId, localDeviceId, SYSTEM_USER_ID, sentCopy, 'message', undefined, originId)
        } catch (e) {
          logger.warn('Failed to author system sent-copy:', e instanceof Error ? e.message : e)
        }
      }

      return true
    } catch (e) {
      logger.error('sendSystemMessageToUser error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(peerId, localId)
      return false
    } finally {
      store().setSending(peerId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage])

  const sendSystemMessageToClinic = useCallback(async (clinicId: string, text: string): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const groupResolve = await getOrCreateClinicSystemGroup(clinicId)
    if (!groupResolve.ok) {
      logger.error('Failed to resolve clinic system group:', groupResolve.error)
      return false
    }
    const { groupId } = groupResolve.data

    const localId = crypto.randomUUID()
    const originId = crypto.randomUUID()
    const now = serverNowIso()
    const content: MessageContent = { type: 'text', text }

    addMessage({
      id: localId,
      senderId: userId,
      recipientId: userId,
      plaintext: text,
      content,
      messageType: 'system',
      createdAt: now,
      readAt: now,
      status: 'sending',
      groupId,
      originId,
    })

    store().setSending(groupId, true)
    try {
      const serialized = serializeContent(content)

      const membersResult = await fetchGroupMembersRpc(groupId)
      if (!membersResult.ok) {
        logger.error('Failed to fetch system group members:', membersResult.error)
        removeOptimisticMessage(groupId, localId)
        return false
      }

      let firstServerId: string | null = null
      for (const member of membersResult.data) {
        const sendResult = await sendToUser(userId, localDeviceId, member.userId, serialized, 'system', { groupId, originId })
        if (sendResult.ok && !firstServerId) firstServerId = sendResult.data
      }

      const confirmedId = firstServerId ?? crypto.randomUUID()
      updateMessageStatus(groupId, localId, confirmedId)

      saveMessage({
        id: confirmedId,
        senderId: userId,
        recipientId: userId,
        plaintext: text,
        content,
        messageType: 'system',
        createdAt: now,
        readAt: now,
        groupId,
        originId,
      }, userId).catch(e =>
        errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.sendSystemMessageToClinic', message: 'Failed to save system message locally', timestamp: Date.now(), metadata: { error: e } })
      )

      return true
    } catch (e) {
      logger.error('sendSystemMessageToClinic error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(groupId, localId)
      return false
    } finally {
      store().setSending(groupId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage])

  const sendImage = useCallback(async (peerId: string, file: File, opts?: { original?: boolean; threadId?: string }): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(peerId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}

    if (peerId === userId) {
      const localId = crypto.randomUUID()
      const originId = crypto.randomUUID()
      const now = serverNowIso()
      store().setSending(peerId, true)
      try {
        const { resizedDataUrl, width, height, thumbnail } = await resizeAndThumbnail(file, opts?.original)

        const placeholderContent: ImageContent = {
          type: 'image', mime: 'image/jpeg', key: '', path: '', width, height, thumbnail,
          ...(replyTo && { replyTo }),
        }
        addMessage({
          id: localId,
          senderId: userId,
          recipientId: userId,
          plaintext: 'Photo',
          content: placeholderContent,
          messageType: 'message',
          createdAt: now,
          readAt: now,
          status: 'sending',
          originId,
          ...threaded,
        })

        const imageBlob = dataUrlToBlob(resizedDataUrl)
        const uploadResult = await uploadEncryptedAttachment(userId, imageBlob, { class: 'm' })
        if (!uploadResult.ok) {
          logger.error('Self-note image upload failed:', uploadResult.error)
          emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
          removeOptimisticMessage(userId, localId)
          return false
        }

        const { path, key, store: attStore } = uploadResult.data
        const imageContent: ImageContent = {
          type: 'image', mime: 'image/jpeg', key, path, store: attStore, width, height, thumbnail,
          ...(replyTo && { replyTo }),
        }

        store().updateMessageContent(userId, localId, imageContent)

        const serialized = serializeContent(imageContent)

        const sendResult = await sendToUser(userId, localDeviceId, userId, serialized, 'message', { originId, silent: true })
        if (!sendResult.ok) {
          logger.error('Self-note image fan-out failed:', sendResult.error)
        }

        const confirmedId = crypto.randomUUID()
        updateMessageStatus(userId, localId, confirmedId)

        saveMessage({
          id: confirmedId,
          senderId: userId,
          recipientId: userId,
          plaintext: 'Photo',
          content: imageContent,
          messageType: 'message',
          createdAt: now,
          readAt: now,
          originId,
          ...threaded,
        }, userId).catch(e =>
          errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.sendSelfNoteImage', message: 'Failed to save self-note image locally', timestamp: Date.now(), metadata: { error: e } })
        )

        return true
      } catch (e) {
        logger.error('Self-note image error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(userId, localId)
        return false
      } finally {
        store().setSending(peerId, false)
      }
    }

    const status = getRequestStatus(useMessagingStore.getState().conversations[peerId], userId)
    if (status !== 'accepted' && status !== 'received') {
      logger.warn('Cannot send image: conversation not yet accepted')
      return false
    }

    let localId: string | null = null
    const originId = crypto.randomUUID()
    store().setSending(peerId, true)
    try {
      const { resizedDataUrl, width, height, thumbnail } = await resizeAndThumbnail(file, opts?.original)

      localId = crypto.randomUUID()
      const placeholderContent: ImageContent = {
        type: 'image', mime: 'image/jpeg', key: '', path: '', width, height, thumbnail,
        ...(replyTo && { replyTo }),
      }
      addMessage({
        id: localId,
        senderId: userId,
        recipientId: peerId,
        plaintext: 'Photo',
        content: placeholderContent,
        messageType: 'message',
        createdAt: serverNowIso(),
        readAt: null,
        status: 'sending',
        originId,
        ...threaded,
      })

      const imageBlob = dataUrlToBlob(resizedDataUrl)
      const uploadResult = await uploadEncryptedAttachment(userId, imageBlob, { class: 'm' })
      if (!uploadResult.ok) {
        logger.error('Image upload failed:', uploadResult.error)
        emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
        removeOptimisticMessage(peerId, localId)
        return false
      }

      const { path, key, store: attStore } = uploadResult.data
      const imageContent: ImageContent = {
        type: 'image', mime: 'image/jpeg', key, path, store: attStore, width, height, thumbnail,
        ...(replyTo && { replyTo }),
      }

      store().updateMessageContent(peerId, localId, imageContent)

      const serialized = serializeContent(imageContent)
      const result = await encryptAndSendToPeer(userId, localDeviceId, peerId, serialized, 'message', undefined, originId)
      if (!result.ok) {
        logger.error('Failed to send image:', result.error)
        removeOptimisticMessage(peerId, localId)
        return false
      }

      updateMessageStatus(peerId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: peerId, serialized, originalMessageType: 'message',
        originalTimestamp: serverNowIso(), originalMessageId: result.data,
      }, undefined, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendImage', message: 'Failed to sync image to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendImage error:', e instanceof Error ? e.message : e)
      if (localId) removeOptimisticMessage(peerId, localId)
      return false
    } finally {
      store().setSending(peerId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const sendCallSignal = useCallback(async (peerId: string, signal: CallSignalBody): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false
    try {
      const result = await encryptAndSendCallSignal(userId, localDeviceId, peerId, JSON.stringify(signal))
      if (!result.ok) {
        logger.warn('sendCallSignal failed:', result.error)
        return false
      }
      return true
    } catch (e) {
      logger.error('sendCallSignal error:', e instanceof Error ? e.message : e)
      return false
    }
  }, [userId])

  const sendVoice = useCallback(async (peerId: string, recording: VoiceRecordingResult, opts?: { threadId?: string }): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(peerId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}

    if (peerId === userId) {
      const localId = crypto.randomUUID()
      const originId = crypto.randomUUID()
      const now = serverNowIso()
      store().setSending(peerId, true)
      try {
        const placeholderContent: VoiceContent = {
          type: 'voice', mime: recording.mime, key: '', path: '',
          duration: recording.duration, waveform: recording.waveform,
          ...(replyTo && { replyTo }),
        }
        addMessage({
          id: localId, senderId: userId, recipientId: userId,
          plaintext: 'Voice message', content: placeholderContent,
          messageType: 'message', createdAt: now, readAt: now,
          status: 'sending', originId, ...threaded,
        })

        const uploadResult = await uploadEncryptedAttachment(userId, recording.blob, { class: 'm' })
        if (!uploadResult.ok) {
          logger.error('Self-note voice upload failed:', uploadResult.error)
          emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
          removeOptimisticMessage(userId, localId)
          return false
        }

        const { path, key, store: attStore } = uploadResult.data
        const voiceContent: VoiceContent = {
          type: 'voice', mime: recording.mime, key, path, store: attStore,
          duration: recording.duration, waveform: recording.waveform,
          ...(replyTo && { replyTo }),
        }

        store().updateMessageContent(userId, localId, voiceContent)

        const serialized = serializeContent(voiceContent)

        const sendResult = await sendToUser(userId, localDeviceId, userId, serialized, 'message', { originId, silent: true })
        if (!sendResult.ok) {
          logger.error('Self-note voice fan-out failed:', sendResult.error)
        }

        const confirmedId = crypto.randomUUID()
        updateMessageStatus(userId, localId, confirmedId)

        saveMessage({
          id: confirmedId, senderId: userId, recipientId: userId,
          plaintext: 'Voice message', content: voiceContent,
          messageType: 'message', createdAt: now, readAt: now, originId, ...threaded,
        }, userId).catch(e =>
          errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.sendSelfNoteVoice', message: 'Failed to save self-note voice locally', timestamp: Date.now(), metadata: { error: e } })
        )

        return true
      } catch (e) {
        logger.error('Self-note voice error:', e instanceof Error ? e.message : e)
        removeOptimisticMessage(userId, localId)
        return false
      } finally {
        store().setSending(peerId, false)
      }
    }

    const status = getRequestStatus(useMessagingStore.getState().conversations[peerId], userId)
    if (status !== 'accepted' && status !== 'received') {
      logger.warn('Cannot send voice: conversation not yet accepted')
      return false
    }

    let localId: string | null = null
    const originId = crypto.randomUUID()
    store().setSending(peerId, true)
    try {
      localId = crypto.randomUUID()
      const placeholderContent: VoiceContent = {
        type: 'voice', mime: recording.mime, key: '', path: '',
        duration: recording.duration, waveform: recording.waveform,
        ...(replyTo && { replyTo }),
      }
      addMessage({
        id: localId, senderId: userId, recipientId: peerId,
        plaintext: 'Voice message', content: placeholderContent,
        messageType: 'message', createdAt: serverNowIso(),
        readAt: null, status: 'sending', originId, ...threaded,
      })

      const uploadResult = await uploadEncryptedAttachment(userId, recording.blob, { class: 'm' })
      if (!uploadResult.ok) {
        logger.error('Voice upload failed:', uploadResult.error)
        emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
        removeOptimisticMessage(peerId, localId)
        return false
      }

      const { path, key, store: attStore } = uploadResult.data
      const voiceContent: VoiceContent = {
        type: 'voice', mime: recording.mime, key, path, store: attStore,
        duration: recording.duration, waveform: recording.waveform,
        ...(replyTo && { replyTo }),
      }

      store().updateMessageContent(peerId, localId, voiceContent)

      const serialized = serializeContent(voiceContent)
      const result = await encryptAndSendToPeer(userId, localDeviceId, peerId, serialized, 'message', undefined, originId)
      if (!result.ok) {
        logger.error('Failed to send voice:', result.error)
        removeOptimisticMessage(peerId, localId)
        return false
      }

      updateMessageStatus(peerId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: peerId, serialized, originalMessageType: 'message',
        originalTimestamp: serverNowIso(), originalMessageId: result.data,
      }, undefined, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendVoice', message: 'Failed to sync voice to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendVoice error:', e instanceof Error ? e.message : e)
      if (localId) removeOptimisticMessage(peerId, localId)
      return false
    } finally {
      store().setSending(peerId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const fetchHistory = useCallback(async (_peerId: string) => {
    logger.debug('fetchHistory: no-op (IDB + catch-up handle hydration)')
  }, [])

  const markAsRead = useCallback((peerId: string) => {
    activePeerRef.current = peerId

    const state = useMessagingStore.getState()
    const msgs = state.conversations[peerId]
    if (!msgs) return

    const unreadMsgs = msgs.filter(m => m.senderId !== userId && !m.readAt)
    const unreadIds = unreadMsgs.map(m => m.id)

    if (unreadIds.length === 0 && !(peerId in state.unreadCounts)) return

    store().markAsRead(peerId, unreadIds, serverNowIso())

    if (unreadIds.length > 0) {
      const readAtTs = serverNowIso()

      markMessagesRead(unreadIds).then(result => {
        if (!result.ok) logger.warn('markMessagesRead failed:', result.error)
      })

      updateReadAt(unreadIds, readAtTs).catch(e =>
        errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.markConversationRead', message: 'Failed to persist read status locally', timestamp: Date.now(), metadata: { error: e } })
      )

      const localDeviceId = useMessagingStore.getState().localDeviceId
      if (userId && localDeviceId) {
        const readSyncPayload = JSON.stringify({
          __syncType: 'read',
          peerId,
          messageIds: unreadIds,
          originIds: unreadMsgs.map(m => m.originId).filter(Boolean),
          readAt: readAtTs,
        })
        sendReadSyncToOwnDevices(userId, localDeviceId, readSyncPayload).catch(() => {})
      }
    }
  }, [userId])

  const acceptingRef = useRef<Set<string>>(new Set())

  const acceptRequest = useCallback(async (peerId: string): Promise<void> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return

    const peerMsgs = useMessagingStore.getState().conversations[peerId]
    if (peerMsgs?.some(m => m.messageType === 'request-accepted')) {
      logger.info(`Request from ${peerId} already accepted, skipping`)
      return
    }
    if (acceptingRef.current.has(peerId)) {
      logger.info(`Accept already in-flight for ${peerId}, skipping`)
      return
    }
    acceptingRef.current.add(peerId)

    try {
      const serialized = serializeContent({ type: 'text', text: '' })
      const originId = crypto.randomUUID()
      const sendResult = await sendToUser(userId, localDeviceId, peerId, serialized, 'request-accepted', { originId })
      if (!sendResult.ok) {
        logger.error('Failed to send request-accepted:', sendResult.error)
        return
      }

      const messageId = sendResult.data

      addMessage({
        id: messageId,
        senderId: userId,
        recipientId: peerId,
        plaintext: '',
        messageType: 'request-accepted',
        createdAt: serverNowIso(),
        readAt: null,
      })

      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: peerId, serialized, originalMessageType: 'request-accepted',
        originalTimestamp: serverNowIso(), originalMessageId: messageId,
      }).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.acceptRequest', message: 'Failed to sync accept to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
    } catch (e) {
      logger.error('acceptRequest error:', e instanceof Error ? e.message : e)
    } finally {
      acceptingRef.current.delete(peerId)
    }
  }, [userId, addMessage])

  useEffect(() => {
    acceptRequestRef.current = acceptRequest
  }, [acceptRequest])

  useEffect(() => {
    if (!userId || !hydrated || !storeLocalDeviceId || mutualRepairedRef.current) return
    mutualRepairedRef.current = true
    const { conversations, groups } = useMessagingStore.getState()
    for (const [peerId, msgs] of Object.entries(conversations)) {
      if (peerId === userId || groups[peerId] || !msgs) continue
      if (msgs.some(m => m.messageType === 'request-accepted')) continue
      const weRequested = msgs.some(m => m.messageType === 'request' && m.senderId === userId)
      const peerRequested = msgs.some(m => m.messageType === 'request' && m.senderId !== userId)
      if (weRequested && peerRequested) {
        logger.info(`Crossed requests with ${peerId} — emitting accept`)
        void acceptRequest(peerId)
      }
    }
  }, [userId, hydrated, storeLocalDeviceId, acceptRequest])

  const getRequestStatusForPeer = useCallback((peerId: string): RequestStatus => {
    return getRequestStatus(useMessagingStore.getState().conversations[peerId], userId ?? '')
  }, [userId])

  const editMessage = useCallback((peerId: string, messageId: string, newText: string) => {
    const msgs = useMessagingStore.getState().conversations[peerId]
    if (msgs) {
      const updated = msgs.map(m => m.id === messageId ? { ...m, plaintext: newText } : m)
      useMessagingStore.setState(s => ({
        conversations: { ...s.conversations, [peerId]: updated },
      }))
    }

    updateMessageText(messageId, newText).catch(e =>
      errorBus.emit({ code: ErrorCode.STORAGE_ERROR, source: 'useMessages.editMessage', message: 'Failed to persist message edit locally', timestamp: Date.now(), metadata: { error: e } })
    )
  }, [])

  const deleteMessages = useCallback(async (peerId: string, messageIds: string[]) => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return

    const msgs = useMessagingStore.getState().conversations[peerId] ?? []

    const originIds = messageIds
      .map(id => msgs.find(m => m.id === id)?.originId)
      .filter((oid): oid is string => !!oid)

    store().deleteMessages(peerId, messageIds)

    const deletedAt = serverNowIso()
    const idbDeletes: Promise<unknown>[] = []
    if (originIds.length > 0) {
      idbDeletes.push(deleteMessagesByOriginIdFromDb(originIds, deletedAt))
    }
    const messageIdsWithoutOrigin = messageIds.filter(id => {
      const m = msgs.find(m => m.id === id)
      return !m?.originId
    })
    if (messageIdsWithoutOrigin.length > 0) {
      idbDeletes.push(deleteMessagesFromDb(messageIdsWithoutOrigin))
    }
    Promise.all(idbDeletes)
      .then(() => createBackup(userId))
      .catch(e => logger.warn('Failed to delete/re-sync:', e instanceof Error ? e.message : e))

    if (originIds.length === 0) return

    const deletePayload = JSON.stringify({ originIds })
    const deleteOriginId = crypto.randomUUID()

    const isGroup = !!useMessagingStore.getState().groups[peerId]

    const isSystemCard = peerId === SYSTEM_USER_ID

    try {
      if (isSystemCard) {
        const clinicIds = new Set<string>()
        for (const id of messageIds) {
          const c = (msgs.find(m => m.id === id)?.content as { clinic_id?: string } | undefined)?.clinic_id
          if (c) clinicIds.add(c)
        }

        const groups = useMessagingStore.getState().groups
        const clusterGroups = Object.values(groups).filter(
          g => g.systemType === 'oncall' || g.systemType === 'system',
        )
        const targetGroups = clinicIds.size > 0
          ? clusterGroups.filter(g => clinicIds.has(g.clinicId))
          : clusterGroups

        const memberIds = new Set<string>()
        for (const g of targetGroups) {
          const membersResult = await fetchGroupMembersRpc(g.groupId)
          if (!membersResult.ok) continue
          for (const member of membersResult.data) {
            if (member.userId !== userId) memberIds.add(member.userId)
          }
        }

        for (const memberUserId of memberIds) {
          const sent = await sendToUser(userId, localDeviceId, memberUserId, deletePayload, 'delete', { originId: deleteOriginId, silent: true })
          if (!sent.ok) logger.warn(`Failed to send cluster delete to ${memberUserId}:`, sent.error)
        }
      } else if (isGroup) {
        const membersResult = await fetchGroupMembersRpc(peerId)
        if (membersResult.ok) {
          for (const member of membersResult.data) {
            if (member.userId === userId) continue
            const sent = await sendToUser(userId, localDeviceId, member.userId, deletePayload, 'delete', { groupId: peerId, originId: deleteOriginId, silent: true })
            if (!sent.ok) logger.warn(`Failed to send group delete to ${member.userId}:`, sent.error)
          }
        }
      } else {
        const sent = await sendToUser(userId, localDeviceId, peerId, deletePayload, 'delete', { originId: deleteOriginId, silent: true })
        if (!sent.ok) logger.warn('Failed to send delete to peer:', sent.error)
      }
    } catch (e) {
      logger.warn('Failed to send delete to peer:', e instanceof Error ? e.message : e)
    }

    try {
      const synced = await sendToUser(userId, localDeviceId, userId, deletePayload, 'delete', { originId: deleteOriginId, silent: true })
      if (!synced.ok) logger.warn('Failed to sync delete to own devices:', synced.error)
    } catch (e) {
      logger.warn('Failed to sync delete to own devices:', e instanceof Error ? e.message : e)
    }

    const purge = isSystemCard ? hardDeleteRecipientOrigin : hardDeleteByOriginId
    purge(originIds).catch(e =>
      logger.warn('Failed to hard-delete from Supabase:', e instanceof Error ? e.message : e)
    )

    const hasSystemAuthored = isDevRole && messageIds.some(
      id => msgs.find(m => m.id === id)?.messageType === 'system',
    )
    if (hasSystemAuthored) {
      hardDeleteSystemOrigin(originIds).catch(e =>
        logger.warn('Failed to hard-delete SYSTEM-authored rows:', e instanceof Error ? e.message : e)
      )
    }
  }, [userId, isDevRole])

  const deleteConversation = useCallback(async (conversationKey: string) => {
    const localDeviceId = useMessagingStore.getState().localDeviceId

    const msgs = useMessagingStore.getState().conversations[conversationKey] ?? []
    const originIds = msgs.map(m => m.originId).filter((oid): oid is string => !!oid)

    const channel = await getOutsideEntityChannel(conversationKey).catch(() => null)
    if (channel) {
      const revoked = await revokeOutsideEntity(conversationKey)
      if (!revoked.ok) {
        logger.warn('Aborting conversation delete — outside channel could not be revoked')
        errorBus.emit({
          code: ErrorCode.SYNC_FAILED,
          source: 'useMessages.deleteConversation',
          message: 'This secure contact could not be ended. Check your connection and try again.',
          timestamp: Date.now(),
          metadata: { conversationKey },
        })
        return
      }
      const sentKeys = msgs.flatMap(m =>
        m.senderId === userId && (m.content?.type === 'image' || m.content?.type === 'file') && m.content.store === 'r2'
          ? [m.content.path] : [])
      for (let i = 0; i < sentKeys.length; i += 50) void deleteAttachments(sentKeys.slice(i, i + 50)).catch(() => {})
    }
    await removeOutsideEntityChannel(conversationKey).catch(() => {})

    const preserveAcceptance = !channel && !!userId && conversationKey !== userId
      && !store().groups[conversationKey]
      && getRequestStatus(msgs, userId) === 'accepted'

    const bound = await store().deleteConversation(conversationKey, { preserveAcceptance })

    if (originIds.length > 0) {
      hardDeleteByOriginId(originIds).catch(e =>
        logger.warn('Failed to hard-delete conversation from Supabase:', e instanceof Error ? e.message : e)
      )
    }

    if (userId && localDeviceId) {
      const deletedAt = serverNowIso()
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: conversationKey,

        serialized: JSON.stringify({
          __syncType: 'conversation-deleted', conversationKey, deletedAt,
          through: bound.through, origins: bound.origins,
        }),
        originalMessageType: 'sync',
        originalTimestamp: deletedAt,
        originalMessageId: crypto.randomUUID(),
      }).catch(() => {})
    }

    if (userId) {
      createBackup(userId).catch(e =>
        logger.warn('Failed to re-sync backup after conversation delete:', e instanceof Error ? e.message : e)
      )
    }
  }, [userId])

  const sendGroupStructured = useCallback(async (
    groupId: string,
    incoming: MessageContent,
    originId: string,
    preview: string,
    opts?: { threadId?: string },
  ): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(groupId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}
    const content = withReplyTo(incoming, replyTo)

    const localId = crypto.randomUUID()
    const now = serverNowIso()

    addMessage({
      id: localId,
      senderId: userId,
      recipientId: groupId,
      plaintext: preview,
      content,
      messageType: 'message',
      createdAt: now,
      readAt: now,
      status: 'sending',
      groupId,
      originId,
      ...threaded,
    })

    store().setSending(groupId, true)
    try {
      const serialized = serializeContent(content)

      const membersResult = await fetchGroupMembersRpc(groupId)
      if (!membersResult.ok) {
        logger.error('Failed to fetch group members for structured send:', membersResult.error)
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const result = await encryptAndSendToGroupMembers(userId, localDeviceId, groupId, serialized, originId, membersResult.data)
      if (!result.ok) {
        removeOptimisticMessage(groupId, localId)
        return false
      }

      updateMessageStatus(groupId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: groupId, serialized, originalMessageType: 'message',
        originalTimestamp: now, originalMessageId: result.data,
      }, groupId, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendGroupStructured', message: 'Failed to sync structured group message to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendGroupStructured error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(groupId, localId)
      return false
    } finally {
      store().setSending(groupId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const sendGroupMessage = useCallback(async (groupId: string, text: string, threadId?: string): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = threadId ? buildReplyTo(groupId, threadId) : undefined

    const localId = crypto.randomUUID()
    const originId = crypto.randomUUID()
    const now = serverNowIso()
    const textContent: MessageContent = { type: 'text', text, ...(replyTo && { replyTo }) }

    addMessage({
      id: localId,
      senderId: userId,
      recipientId: groupId,
      plaintext: text,
      content: textContent,
      messageType: 'message',
      createdAt: now,
      readAt: now,
      status: 'sending',
      groupId,
      originId,
      ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
    })

    store().setSending(groupId, true)
    try {
      const serialized = serializeContent(textContent)

      const membersResult = await fetchGroupMembersRpc(groupId)
      if (!membersResult.ok) {
        logger.error('Failed to fetch group members:', membersResult.error)
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const result = await encryptAndSendToGroupMembers(userId, localDeviceId, groupId, serialized, originId, membersResult.data)
      if (!result.ok) {
        removeOptimisticMessage(groupId, localId)
        return false
      }

      updateMessageStatus(groupId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: groupId, serialized, originalMessageType: 'message',
        originalTimestamp: now, originalMessageId: result.data,
      }, groupId, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendGroupMessage', message: 'Failed to sync group message to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendGroupMessage error:', e instanceof Error ? e.message : e)
      removeOptimisticMessage(groupId, localId)
      return false
    } finally {
      store().setSending(groupId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const sendGroupImage = useCallback(async (groupId: string, file: File, opts?: { original?: boolean; threadId?: string }): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(groupId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}

    let localId: string | null = null
    const originId = crypto.randomUUID()
    store().setSending(groupId, true)
    try {
      const { resizedDataUrl, width, height, thumbnail } = await resizeAndThumbnail(file, opts?.original)

      localId = crypto.randomUUID()
      const placeholderContent: ImageContent = {
        type: 'image', mime: 'image/jpeg', key: '', path: '', width, height, thumbnail,
        ...(replyTo && { replyTo }),
      }
      addMessage({
        id: localId,
        senderId: userId,
        recipientId: groupId,
        plaintext: 'Photo',
        content: placeholderContent,
        messageType: 'message',
        createdAt: serverNowIso(),
        readAt: serverNowIso(),
        status: 'sending',
        groupId,
        originId,
        ...threaded,
      })

      const imageBlob = dataUrlToBlob(resizedDataUrl)
      const uploadResult = await uploadEncryptedAttachment(userId, imageBlob, { class: 'm' })
      if (!uploadResult.ok) {
        logger.error('Group image upload failed:', uploadResult.error)
        emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const { path, key, store: attStore } = uploadResult.data
      const imageContent: ImageContent = {
        type: 'image', mime: 'image/jpeg', key, path, store: attStore, width, height, thumbnail,
        ...(replyTo && { replyTo }),
      }

      store().updateMessageContent(groupId, localId, imageContent)

      const serialized = serializeContent(imageContent)

      const membersResult = await fetchGroupMembersRpc(groupId)
      if (!membersResult.ok) {
        logger.error('Failed to fetch group members for image:', membersResult.error)
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const result = await encryptAndSendToGroupMembers(userId, localDeviceId, groupId, serialized, originId, membersResult.data)
      if (!result.ok) {
        removeOptimisticMessage(groupId, localId)
        return false
      }

      updateMessageStatus(groupId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: groupId, serialized, originalMessageType: 'message',
        originalTimestamp: serverNowIso(), originalMessageId: result.data,
      }, groupId, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendGroupImage', message: 'Failed to sync group image to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendGroupImage error:', e instanceof Error ? e.message : e)
      if (localId) removeOptimisticMessage(groupId, localId)
      return false
    } finally {
      store().setSending(groupId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const sendGroupVoice = useCallback(async (groupId: string, recording: VoiceRecordingResult, opts?: { threadId?: string }): Promise<boolean> => {
    const localDeviceId = useMessagingStore.getState().localDeviceId
    if (!userId || !localDeviceId) return false

    const replyTo = opts?.threadId ? buildReplyTo(groupId, opts.threadId) : undefined
    const threaded = replyTo ? { threadId: replyTo.messageId, replyPreview: replyTo.preview } : {}

    let localId: string | null = null
    const originId = crypto.randomUUID()
    store().setSending(groupId, true)
    try {
      localId = crypto.randomUUID()
      const placeholderContent: VoiceContent = {
        type: 'voice', mime: recording.mime, key: '', path: '',
        duration: recording.duration, waveform: recording.waveform,
        ...(replyTo && { replyTo }),
      }
      addMessage({
        id: localId, senderId: userId, recipientId: groupId,
        plaintext: 'Voice message', content: placeholderContent,
        messageType: 'message', createdAt: serverNowIso(),
        readAt: serverNowIso(), status: 'sending',
        groupId, originId, ...threaded,
      })

      const uploadResult = await uploadEncryptedAttachment(userId, recording.blob, { class: 'm' })
      if (!uploadResult.ok) {
        logger.error('Group voice upload failed:', uploadResult.error)
        emitErrorToast('Couldn’t send attachment', attachmentFailureMessage(uploadResult.error))
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const { path, key, store: attStore } = uploadResult.data
      const voiceContent: VoiceContent = {
        type: 'voice', mime: recording.mime, key, path, store: attStore,
        duration: recording.duration, waveform: recording.waveform,
        ...(replyTo && { replyTo }),
      }

      store().updateMessageContent(groupId, localId, voiceContent)

      const serialized = serializeContent(voiceContent)

      const membersResult = await fetchGroupMembersRpc(groupId)
      if (!membersResult.ok) {
        logger.error('Failed to fetch group members for voice:', membersResult.error)
        removeOptimisticMessage(groupId, localId)
        return false
      }

      const result = await encryptAndSendToGroupMembers(userId, localDeviceId, groupId, serialized, originId, membersResult.data)
      if (!result.ok) {
        removeOptimisticMessage(groupId, localId)
        return false
      }

      updateMessageStatus(groupId, localId, result.data)
      sendSyncToOwnDevices(userId, localDeviceId, {
        forPeerId: groupId, serialized, originalMessageType: 'message',
        originalTimestamp: serverNowIso(), originalMessageId: result.data,
      }, groupId, originId).catch(e =>
        errorBus.emit({ code: ErrorCode.SYNC_FAILED, source: 'useMessages.sendGroupVoice', message: 'Failed to sync group voice to own devices', timestamp: Date.now(), metadata: { error: e } })
      )
      return true
    } catch (e) {
      logger.error('sendGroupVoice error:', e instanceof Error ? e.message : e)
      if (localId) removeOptimisticMessage(groupId, localId)
      return false
    } finally {
      store().setSending(groupId, false)
    }
  }, [userId, addMessage, updateMessageStatus, removeOptimisticMessage, buildReplyTo])

  const createGroup = useCallback(async (name: string, memberIds: string[]): Promise<string | null> => {
    const result = await createGroupRpc({ name, memberIds })
    if (!result.ok) {
      logger.error('createGroup failed:', result.error)
      return null
    }
    await refreshGroups()

    await sendGroupMessage(result.data.groupId, GROUP_ANNOUNCE.created).catch(e =>
      logger.warn('Group-created announcement failed:', e instanceof Error ? e.message : e)
    )
    return result.data.groupId
  }, [refreshGroups, sendGroupMessage])

  const leaveGroupFn = useCallback(async (groupId: string): Promise<void> => {
    const result = await leaveGroupRpc(groupId)
    if (!result.ok) {
      logger.error('leaveGroup failed:', result.error)
      return
    }

    await purgeLocalGroup(groupId)
  }, [])

  const renameGroupFn = useCallback(async (groupId: string, name: string): Promise<void> => {
    const result = await renameGroupRpc(groupId, name)
    if (!result.ok) {
      logger.error('renameGroup failed:', result.error)
      return
    }
    const existing = useMessagingStore.getState().groups[groupId]
    if (existing) {
      store().addGroup({ ...existing, name })
    }
  }, [])

  const addGroupMemberFn = useCallback(async (groupId: string, memberId: string): Promise<void> => {
    const result = await addGroupMemberRpc(groupId, memberId)
    if (!result.ok) {
      logger.error('addGroupMember failed:', result.error)
      return
    }
    await refreshGroups()

    await sendGroupMessage(groupId, GROUP_ANNOUNCE.memberAdded).catch(e =>
      logger.warn('Member-added announcement failed:', e instanceof Error ? e.message : e)
    )
  }, [refreshGroups, sendGroupMessage])

  const removeGroupMemberFn = useCallback(async (groupId: string, memberId: string): Promise<void> => {
    const result = await removeGroupMemberRpc(groupId, memberId)
    if (!result.ok) {
      logger.error('removeGroupMember failed:', result.error)
      return
    }

    await refreshGroups()

    try {
      const g = useMessagingStore.getState().groups[groupId]
      const oldMeta = await getGroupSecretMeta(groupId)
      const newEpoch = g?.keyEpoch ?? 0
      if (g && oldMeta && g.name && !g.name.startsWith('genc:')) {
        const newSecret = generateGroupSecret()
        await setGroupSecret(groupId, newSecret, newEpoch)
        const renameResult = await renameGroupRpc(groupId, g.name)
        if (!renameResult.ok) {
          await setGroupSecret(groupId, oldMeta.secret, oldMeta.epoch)
          logger.warn('Group-name secret rotation rename failed; rolled back:', renameResult.error)
        }
      }
    } catch (e) {
      logger.warn('Group-name secret rotation skipped:', e instanceof Error ? e.message : e)
    }

    await sendGroupMessage(groupId, GROUP_ANNOUNCE.memberRemoved).catch(e =>
      logger.warn('Member-removed announcement failed:', e instanceof Error ? e.message : e)
    )
  }, [refreshGroups, sendGroupMessage])

  const promoteGroupMemberFn = useCallback(async (groupId: string, memberId: string): Promise<{ ok: boolean; error?: string }> => {
    const result = await promoteGroupMemberRpc(groupId, memberId)
    if (!result.ok) {
      logger.error('promoteGroupMember failed:', result.error)
      return { ok: false, error: result.error }
    }
    await refreshGroups()
    return { ok: true }
  }, [refreshGroups])

  const demoteGroupMemberFn = useCallback(async (groupId: string, memberId: string): Promise<{ ok: boolean; error?: string }> => {
    const result = await demoteGroupMemberRpc(groupId, memberId)
    if (!result.ok) {
      logger.error('demoteGroupMember failed:', result.error)
      return { ok: false, error: result.error }
    }
    await refreshGroups()
    return { ok: true }
  }, [refreshGroups])

  const purgeGroupFn = useCallback(async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
    const result = await purgeGroupRpc(groupId)
    if (!result.ok) {
      logger.error('purgeGroup failed:', result.error)
      return { ok: false, error: result.error }
    }

    await purgeLocalGroup(groupId)
    return { ok: true }
  }, [])

  const fetchGroupMembersFn = useCallback(async (groupId: string): Promise<GroupMember[]> => {
    const result = await fetchGroupMembersRpc(groupId)
    if (!result.ok) {
      logger.warn('fetchGroupMembers failed:', result.error)
      return []
    }
    return result.data
  }, [])

  const fetchGroupHistory = useCallback(async (groupId: string): Promise<void> => {
    if (!userId) return

    const result = await fetchGroupConversation(groupId)
    if (!result.ok) {
      logger.warn('fetchGroupHistory failed:', result.error)
      return
    }

    logger.info(`fetchGroupHistory: ${result.data.length} rows for group ${groupId}`)
  }, [userId])

  useEffect(() => {
    return () => { activePeerRef.current = null }
  }, [])

  return {
    sendMessage,
    sendImage,
    sendStructured,
    reactToMessage,
    sendVoice,
    sendCallSignal,
    sendSystemMessageToUser,
    sendSystemMessageToClinic,
    acceptRequest,
    getRequestStatusForPeer,
    fetchHistory,
    markAsRead,
    editMessage,
    deleteMessages,
    deleteConversation,
    sendGroupMessage,
    sendGroupStructured,
    sendGroupImage,
    sendGroupVoice,
    createGroup,
    leaveGroup: leaveGroupFn,
    renameGroup: renameGroupFn,
    addGroupMember: addGroupMemberFn,
    removeGroupMember: removeGroupMemberFn,
    promoteGroupMember: promoteGroupMemberFn,
    demoteGroupMember: demoteGroupMemberFn,
    purgeGroup: purgeGroupFn,
    fetchGroupMembers: fetchGroupMembersFn,
    fetchGroupHistory,
    refreshGroups,
    onIncomingRef,
    activePeerRef,
  }
}
