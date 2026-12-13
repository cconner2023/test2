import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import type { OutsideEntityMessageEntry, MessageContent, ImageContent, FileContent } from '../../lib/signal/messageContent'
import type { OutsideEntityChannel } from '../../lib/outsideEntityChannelStore'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import { pollOutsideEntityInbound, sendOutsideEntityReply, sendOutsideEntityAttachment } from '../../lib/outsideEntityService'
import { useMessagingStore } from '../../stores/useMessagingStore'
import { fileOutsideEntityMessage } from '../../lib/outsideEntityThread'
import { useAuth } from '../../Hooks/useAuth'
import { ChatDetailView, type ParticipantStatus } from '../ChatDetailView'
import { ConversationInfoPanel } from '../Settings/ConversationInfoPanel'
import { UserAvatar } from '../Settings/UserAvatar'
import { MobilePageHeader, ConversationTitlePill, ConversationActionsReserve } from '@/Components/primitives/MobilePageHeader'
import { ErrorPill } from '@/Components/primitives/ErrorPill'

export type DraftPayload = { text: string } | { content: ImageContent | FileContent; preview: string }

interface Props {
  channel: OutsideEntityChannel | null
  draft?: { id: string; email: string; send: (payload: DraftPayload) => Promise<string | null> }
  clusterName: string
  conversations: Record<string, DecryptedSignalMessage[]>
  medics: ClinicMedic[]
  sendMessage: (peerId: string, text: string, threadId?: string) => Promise<boolean>
  editMessage: (peerId: string, messageId: string, newText: string) => void
  deleteMessages: (peerId: string, messageIds: string[]) => void
  fetchHistory: (peerId: string) => Promise<void>
  deleteConversation: (conversationKey: string) => void
  markAsRead: (conversationKey: string) => void
  showInfo: boolean
  onShowInfo: (show: boolean) => void
  scrollToMessageId?: string | null
  onScrollConsumed?: () => void
  registerThreadBack?: (closer: (() => boolean) | null) => void
  onBack?: () => void
}

const LIVENESS_MS = 30000

const NO_PARTICIPANTS: ParticipantStatus[] = []

export function OutsideEntityConversation({
  channel,
  draft,
  clusterName,
  conversations,
  medics,
  sendMessage,
  editMessage,
  deleteMessages,
  fetchHistory,
  deleteConversation,
  markAsRead,
  showInfo,
  onShowInfo,
  scrollToMessageId,
  onScrollConsumed,
  registerThreadBack,
  onBack,
}: Props) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const peerId = channel?.entity_id ?? draft?.id ?? ''
  const recipientEmail = channel?.recipient_email ?? draft?.email ?? ''

  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ended, setEnded] = useState(false)
  const [mediaJumpId, setMediaJumpId] = useState<string | null>(null)

  const expired = !!channel && (ended || new Date(channel.expires_at).getTime() <= Date.now())
  const active = !expired

  const thread = useMemo(
    () => (conversations[peerId] ?? []).filter(m => m.content?.type !== 'outside_entity'),
    [conversations, peerId],
  )
  const viewConversations = useMemo(
    () => ({ ...conversations, [peerId]: thread }),
    [conversations, peerId, thread],
  )

  const fileMessage = useCallback((entry: OutsideEntityMessageEntry, attached?: { content: MessageContent; preview: string }) => {
    if (!userId) return
    fileOutsideEntityMessage(entry, peerId, userId, attached)
  }, [peerId, userId])

  useEffect(() => {
    if (!active || !channel) return
    let cancelled = false
    const lastSeen = () => {
      let latest: string | null = null
      for (const m of useMessagingStore.getState().conversations[peerId] ?? []) {
        if (m.senderId === peerId && m.createdAt && (!latest || m.createdAt > latest)) latest = m.createdAt
      }
      return latest
    }
    const tick = async () => {
      const res = await pollOutsideEntityInbound(channel, lastSeen())
      if (cancelled || !res) return
      if (!res.active) { setEnded(true); return }
      for (const e of res.entries) fileMessage(e)
    }
    const timer = setInterval(() => { void tick() }, LIVENESS_MS)
    void tick()
    return () => { cancelled = true; clearInterval(timer) }
  }, [active, channel, peerId, fileMessage])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(null), 5000)
    return () => clearTimeout(timer)
  }, [error])

  const handleSend = useCallback(async (id: string, text: string, threadId?: string) => {
    if (id !== peerId) return sendMessage(id, text, threadId)
    if (!active) return false
    if (!channel) {
      if (!draft) return false
      setSending(true)
      setError(null)
      const err = await draft.send({ text })
      setSending(false)
      if (err) { setError(err); return false }
      return true
    }
    setSending(true)
    setError(null)
    const res = await sendOutsideEntityReply(channel, text)
    setSending(false)
    if (!res.ok) { setError(res.error ?? 'Could not send.'); return false }
    fileMessage(res.data)
    return true
  }, [peerId, sendMessage, active, channel, draft, fileMessage])

  const handleSendStructured = useCallback(async (id: string, content: MessageContent, _originId: string, preview: string) => {
    if (id !== peerId || !active) return false
    if (content.type !== 'image' && content.type !== 'file') return false
    if (!channel) {
      if (!draft) return false
      setSending(true)
      setError(null)
      const err = await draft.send({ content, preview })
      setSending(false)
      if (err) { setError(err); return false }
      return true
    }
    setSending(true)
    setError(null)
    const res = await sendOutsideEntityAttachment(channel, content)
    setSending(false)
    if (!res.ok) { setError(res.error ?? 'Could not send.'); return false }
    fileMessage(res.data, { content, preview })
    return true
  }, [peerId, active, channel, draft, fileMessage])

  const handleSendImage = useCallback(async () => false, [])

  const resolveAvatar = useCallback((_msg: DecryptedSignalMessage, isOwn: boolean, sizeClass = 'w-7 h-7') => {
    if (isOwn) return undefined
    return <UserAvatar avatarId={null} firstName={recipientEmail} lastName={null} className={sizeClass} />
  }, [recipientEmail])

  const mobileHeader = (
    <MobilePageHeader
      className="md:hidden"
      onBack={onBack}
      title={
        <ConversationTitlePill
          avatar={<UserAvatar avatarId={null} firstName={recipientEmail} lastName={null} className="w-8 h-8" />}
          title={clusterName}
          onClick={() => onShowInfo(true)}
        />
      }
      actions={<ConversationActionsReserve />}
    />
  )

  const threadHeader = ({ onBack: popThread, sender, avatar }: { onBack: () => void; sender: string; avatar: ReactNode }) => (
    <MobilePageHeader
      className="md:hidden"
      onBack={popThread}
      title={<ConversationTitlePill avatar={avatar} title={`${sender} · thread`} />}
      actions={<ConversationActionsReserve />}
    />
  )

  return (
    <ChatDetailView
      conversationId={peerId}
      conversations={viewConversations}
      medics={medics}
      sendMessage={handleSend}
      sendImage={handleSendImage}
      sendStructured={handleSendStructured}
      editMessage={editMessage}
      deleteMessages={deleteMessages}
      markAsRead={markAsRead}
      fetchHistory={fetchHistory}
      sending={sending}
      onBack={onBack}
      participants={NO_PARTICIPANTS}
      resolveAvatar={resolveAvatar}
      showForward
      emptyText={`No messages yet. Anything you send is private to you and ${recipientEmail}.`}
      mobileHeader={mobileHeader}
      threadHeader={threadHeader}
      desktopHeader={null}
      registerThreadBack={registerThreadBack}
      mediaOnlyAttach
      canReact={false}
      conversationIsGroup={false}
      conversationPeerName={clusterName}
      composerBlockedReason={active ? undefined : 'This secure contact has ended.'}
      scrollToMessageId={mediaJumpId ?? scrollToMessageId}
      onScrollConsumed={() => { setMediaJumpId(null); onScrollConsumed?.() }}
    >
      {error && (
        <div className="absolute inset-x-0 bottom-[calc(4.75rem+var(--sab,0px))] md:bottom-[4.5rem] z-20 flex justify-center px-4 pointer-events-none">
          <ErrorPill>{error}</ErrorPill>
        </div>
      )}
      <ConversationInfoPanel
        isOpen={showInfo}
        onClose={() => onShowInfo(false)}
        messages={thread}
        onJumpToMessage={setMediaJumpId}
        peer={{
          userId: peerId,
          name: clusterName,
          sub: recipientEmail,
          avatarId: null,
          firstName: recipientEmail,
          lastName: null,
        }}
        directAction={channel ? {
          label: 'Delete contact',
          confirmTitle: 'Delete this secure contact for everyone?',
          confirmSubtitle: 'The channel is revoked, the key is destroyed, and the thread is removed on both sides. This can\'t be undone.',
          confirmLabel: 'Delete',
          onConfirm: () => { deleteConversation(peerId); onBack?.() },
        } : undefined}
      />
    </ChatDetailView>
  )
}
