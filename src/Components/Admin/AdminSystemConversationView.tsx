
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { HeaderPill } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
import { fail, succeed } from '../../lib/result'
import { ChatDetailView, type ParticipantStatus } from '../ChatDetailView'
import { UserAvatar } from '../Settings/UserAvatar'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useMessagingStore } from '../../stores/useMessagingStore'
import { isSystemMessage } from '../../Hooks/useAdminSystemConversations'
import { getDisplayName } from '../../Utilities/nameUtils'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'

export interface AdminSystemConversationViewProps {
  peerId: string
  onBack?: () => void
  onHeaderActions?: (node: ReactNode | null) => void
  onDeleted?: () => void
}

const EMPTY_MESSAGES: DecryptedSignalMessage[] = []

export function AdminSystemConversationView({ peerId, onBack, onHeaderActions, onDeleted }: AdminSystemConversationViewProps) {
  const ctx = useMessagesContext()
  const rawMessages = useMessagingStore(s => s.conversations[peerId] ?? EMPTY_MESSAGES)
  const sending = useMessagingStore(s => s.sendingMap[peerId] ?? false)
  const peerProfile = useMessagingStore(s => s.peerProfiles[peerId] ?? null)

  const filteredMessages = useMemo(
    () => rawMessages.filter(isSystemMessage),
    [rawMessages],
  )

  const conversations = useMemo<Record<string, DecryptedSignalMessage[]>>(
    () => ({ [peerId]: filteredMessages }),
    [peerId, filteredMessages],
  )

  const peerName = peerProfile ? getDisplayName(peerProfile) : 'Unknown user'

  const sendMessage = useCallback(async (_id: string, text: string): Promise<boolean> => {
    if (!ctx) return false
    return ctx.sendSystemMessageToUser(peerId, text)
  }, [ctx, peerId])

  const sendImage = useCallback(async (): Promise<boolean> => false, [])

  const editMessage = useCallback((_id: string, msgId: string, text: string) => {
    if (!ctx) return
    ctx.editMessage(peerId, msgId, text)
  }, [ctx, peerId])

  const deleteMessages = useCallback((_id: string, msgIds: string[]) => {
    if (!ctx) return
    ctx.deleteMessages(peerId, msgIds)
  }, [ctx, peerId])

  const markAsRead = useCallback(() => {
    if (!ctx) return
    ctx.markAsRead(peerId)
  }, [ctx, peerId])

  const fetchHistory = useCallback(async () => { }, [])

  const participants = useMemo<ParticipantStatus[]>(
    () => [{ userId: peerId, displayName: peerName, available: true }],
    [peerId, peerName],
  )

  const resolveAvatar = useCallback((_msg: DecryptedSignalMessage, isOwn: boolean, sizeClass = 'w-7 h-7') => {
    if (isOwn) return undefined
    return (
      <UserAvatar
        avatarId={peerProfile?.avatarId ?? null}
        avatarBlob={peerProfile?.avatarBlob ?? null}
        userId={peerProfile?.id ?? null}
        firstName={peerProfile?.firstName ?? null}
        lastName={peerProfile?.lastName ?? null}
        className={sizeClass}
      />
    )
  }, [peerProfile])

  const { request: requestDelete, dialog: deleteDialog } = useConfirmAction<string[]>({
    title: () => 'Delete this system thread?',
    subtitle: 'Removes the thread from both sides. Permanent.',
    confirmLabel: 'Delete',
    run: async ids => {
      if (!ctx) return fail('Messaging is not ready.')
      if (ids.length > 0) await ctx.deleteMessages(peerId, ids)
      return succeed()
    },
    onDone: onDeleted,
  })
  const messageIdsRef = useRef<string[]>([])
  messageIdsRef.current = filteredMessages.map(m => m.id)

  useEffect(() => {
    onHeaderActions?.(ctx ? (
      <HeaderPill>
        <OverlayHeaderMenu items={[{ key: 'delete', label: 'Delete thread', icon: Trash2, destructive: true, onAction: () => requestDelete(messageIdsRef.current) }]} />
      </HeaderPill>
    ) : null)
    return () => onHeaderActions?.(null)
  }, [ctx, requestDelete, onHeaderActions])

  return (
    <>
    <ChatDetailView
      conversationId={peerId}
      conversations={conversations}
      medics={[]}
      sendMessage={sendMessage}
      sendImage={sendImage}
      editMessage={editMessage}
      deleteMessages={deleteMessages}
      markAsRead={markAsRead}
      fetchHistory={fetchHistory}
      sending={sending}
      onBack={onBack}
      participants={participants}
      resolveAvatar={resolveAvatar}
      isSelfChat={false}
      showForward={false}
      hideImageUpload
      intakeActionable={false}
      canReact={false}
      emptyText="No system messages yet"
      mobileHeader={null}
      desktopHeader={null}
    />
    {deleteDialog}
    </>
  )
}
