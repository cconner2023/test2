import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react'
import { ArrowUp, Check, RefreshCw, X, Plus, Mic, Copy, Pencil, Download, Reply, Trash2, Forward, CalendarPlus, ScanLine, Calendar, Package, Map as MapIcon, Building2, FileText, Share2, ExternalLink, type LucideIcon } from 'lucide-react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackScreen } from '@/Components/stackNav'
import { PanelFade } from '@/Components/primitives/PanelFade'
import { PANEL_MS, PANEL_SHIFT_PX, PANEL_TRANSITION } from '@/Hooks/useColumnSwipe'
import { MessageBubble } from './Settings/MessageBubble'
import { DeletedRootBubble } from './Messages/ThreadAffordance'
import { ThreadRootCard } from './Messages/ThreadRootCard'
import { SharedMediaGrid } from './Messages/SharedMediaGrid'
import { AttachmentViewer } from './Messages/AttachmentViewer'
import { UserAvatar } from './Settings/UserAvatar'
import { SharedObjectPicker } from './Messages/SharedObjectPicker'
import { previewable } from './Messages/FileAttachmentBubble'
import { downloadBlob } from '../Utilities/downloadUtils'
import type { MessageContent, SharedBundleContent, SharedRefContent, FileContent, ImageContent } from '../lib/signal/messageContent'
import { attachmentFailureMessage, deleteAttachments } from '../lib/signal/attachmentService'
import { UploadChip, useUploadTask } from '@/Components/primitives/UploadProgress'
import { emitErrorToast } from '../lib/errorFeedback'
import { ErrorDisplay } from './primitives/ErrorDisplay'
import { packBundle, bundleSourceToBundle, type BundleSource } from '../lib/objectBundle'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu, MenuListRow } from '@/Components/primitives/AnchoredMenu'
import { ReactionGlyph, REACTION_CODES, REACTION_LABELS } from './Messages/ReactionGlyphs'
import { useMessagesContext } from '../Hooks/MessagesContext'
import { RecipientPicker } from './Messages/RecipientPicker'
import { useAuth } from '../Hooks/useAuth'
import { useAuthStore } from '../stores/useAuthStore'
import { useMediaPickers, uploadMedia, type MediaSource } from '../Hooks/useMediaPickers'
import { useSendFileToChat } from './Messages/ChatSendPicker'
import { useChatInteractions } from '../Hooks/useChatInteractions'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useSharedObjectActions } from '../Hooks/useSharedObjectActions'
import { detectFirstDate } from '../Utilities/dateDetect'
import { detectEncodedNote } from '../Utilities/noteDecode'
import { calendarArgsForMessage } from '../Utilities/messageCalendar'
import { useDecodeSharedNote } from '../Hooks/useDecodeSharedNote'
import { useSwipeBack } from '../Hooks/useSwipeBack'
import { useVoiceRecorder } from '../Hooks/useVoiceRecorder'
import type { VoiceRecordingResult } from '../Hooks/useVoiceRecorder'
import { playSendSound } from '../lib/soundService'
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'
import type { UnavailableReason } from '../Hooks/usePeerAvailability'
import type { RequestStatus } from '../Hooks/useMessages'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

export interface ParticipantStatus {
  userId: string
  displayName: string
  available: boolean
  reason?: UnavailableReason
}

type StagedSource =
  | MediaSource
  | { kind: 'ref'; content: SharedRefContent; preview?: undefined }
  | { kind: 'bundle'; source: BundleSource; preview?: undefined }

type StagedContent = FileContent | ImageContent | SharedRefContent | SharedBundleContent

const REF_ICONS: Record<SharedRefContent['refKind'], LucideIcon> = {
  'calendar-event': Calendar,
  'map-overlay': MapIcon,
  'property-item': Package,
}

export interface ChatDetailViewProps {
  conversationId: string
  conversations: Record<string, DecryptedSignalMessage[]>
  medics: ClinicMedic[]
  sendMessage: (id: string, text: string, threadId?: string) => Promise<boolean>
  sendImage: (id: string, file: File, opts?: { original?: boolean; threadId?: string }) => Promise<boolean>
  sendStructured?: (id: string, content: MessageContent, originId: string, preview: string, opts?: { threadId?: string }) => Promise<boolean>
  sendVoice?: (id: string, recording: VoiceRecordingResult, opts?: { threadId?: string }) => Promise<boolean>
  editMessage: (id: string, msgId: string, text: string) => void
  deleteMessages: (id: string, msgIds: string[]) => void
  markAsRead: (id: string) => void
  fetchHistory: (id: string) => Promise<void>
  sending: boolean
  onBack?: () => void
  participants: ParticipantStatus[]
  resolveAvatar: (msg: DecryptedSignalMessage, isOwn: boolean, sizeClass?: string) => ReactNode | undefined
  resolveSenderName?: (msg: DecryptedSignalMessage) => string | undefined
  requestFlow?: {
    status: RequestStatus
    peerName?: string
    onAccept: () => void
    onDecline: () => void
  }
  isSelfChat?: boolean
  showForward?: boolean
  emptyText?: string
  introCard?: ReactNode
  mobileHeader: ReactNode
  desktopHeader?: ReactNode
  threadHeader?: (ctx: { onBack: () => void; sender: string; avatar: ReactNode }) => ReactNode
  registerThreadBack?: (closer: (() => boolean) | null) => void
  hideImageUpload?: boolean
  mediaOnlyAttach?: boolean
  intakeActionable?: boolean
  canReact?: boolean
  conversationIsGroup?: boolean
  conversationPeerName?: string | null
  scrollToMessageId?: string | null
  onScrollConsumed?: () => void
  composerBlockedReason?: string
  children?: ReactNode
}


function UnavailableBanner({ participants, peerName }: { participants: ParticipantStatus[]; peerName?: string }) {
  const unavailable = participants.filter(p => !p.available)
  if (unavailable.length === 0) return null

  const allUnavailable = unavailable.length === participants.length

  if (allUnavailable && participants.length === 1) {
    const p = unavailable[0]
    const message = p.reason === 'no_keys'
      ? `${peerName ?? p.displayName} hasn't set up messaging keys yet. Messages can't be delivered until they log in.`
      : `${peerName ?? p.displayName} hasn't set up a device yet. Messages can't be delivered until they log in.`
    return (
      <div className="shrink-0 px-4 py-3 border-t border-primary/10">
        <ErrorDisplay type="warning" message={message} />
      </div>
    )
  }

  const names = unavailable.map(p => p.displayName).join(', ')
  return (
    <div className="shrink-0 px-4 py-1.5">
      <ErrorDisplay type="warning" message={`${names} can't receive messages`} />
    </div>
  )
}


export function ChatDetailView({
  conversationId,
  conversations,
  sendMessage,
  sendImage,
  sendStructured,
  sendVoice,
  editMessage,
  deleteMessages,
  markAsRead,
  fetchHistory,
  sending,
  onBack,
  participants,
  resolveAvatar,
  resolveSenderName,
  requestFlow,
  isSelfChat,
  showForward,
  emptyText = 'No messages',
  introCard,
  mobileHeader,
  desktopHeader,
  threadHeader,
  registerThreadBack,
  hideImageUpload,
  mediaOnlyAttach,
  intakeActionable = true,
  canReact = true,
  conversationIsGroup = false,
  conversationPeerName,
  scrollToMessageId,
  onScrollConsumed,
  composerBlockedReason,
  children,
}: ChatDetailViewProps) {
  const { user, profile, clinicId } = useAuth()
  const userId = user?.id ?? ''
  const reactToMessage = useMessagesContext()?.reactToMessage
  const handleReact = useCallback((message: DecryptedSignalMessage, emoji: string) => {
    reactToMessage?.(conversationId, message, emoji)
  }, [reactToMessage, conversationId])
  const reactionsEnabled = canReact && !!reactToMessage
  const signalReady = useAuthStore(s => s.signalReady)
  const [text, setText] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileUpload = useUploadTask<StagedContent>()
  const [stagedSource, setStagedSource] = useState<StagedSource | null>(null)
  const [stagedContent, setStagedContentState] = useState<StagedContent | null>(null)
  const stagedContentRef = useRef<StagedContent | null>(null)
  const stagedSourceRef = useRef<StagedSource | null>(null)
  const setStagedContent = useCallback((c: StagedContent | null) => {
    stagedContentRef.current = c
    setStagedContentState(c)
  }, [])
  const setStaged = useCallback((s: StagedSource | null) => {
    stagedSourceRef.current = s
    setStagedSource(s)
  }, [])
  const releaseStaged = useCallback((deleteObject: boolean) => {
    fileUpload.clear()
    const content = stagedContentRef.current
    if (deleteObject && content && content.type !== 'shared_ref') void deleteAttachments([content.path])
    const preview = stagedSourceRef.current?.preview
    if (preview) URL.revokeObjectURL(preview)
    setStaged(null)
    setStagedContent(null)
  }, [fileUpload.clear, setStaged, setStagedContent])
  const [attachOpen, setAttachOpen] = useState(false)
  const attachBtnRef = useRef<HTMLButtonElement>(null)

  const [threadClosing, setThreadClosing] = useState(false)
  const [threadMediaOpen, setThreadMediaOpen] = useState(false)
  const [viewerMessageId, setViewerMessageId] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const messages = conversations[conversationId] ?? []

  const {
    contextMenu, contextMsg,
    handleLongPress, handleCopy, handleStartEdit, handleSaveImage, handleCopyImage, closeContextMenu,
    contextFile, prepareContextFile,
    editingMessageId, editText, setEditText, handleSaveEdit, handleCancelEdit,
    showForwardPicker, handleContextForward, handleForwardSelect, closeForwardPicker,
    replyingTo, setReplyingTo, handleContextReply,
    activeThreadId, setActiveThreadId, handleOpenThread,
    pendingDelete, handleContextDelete, handleConfirmDelete, closePendingDelete,
    handleSwipeAction,
    threadReplyCounts, threadLastReply, threadMessages, mainViewMessages,
  } = useChatInteractions({
    conversationKey: conversationId,
    userId,
    messages,
    editMessage,
    deleteMessages,
    inputRef,
    sendMessage,
    sendStructured,
  })

  const requestNewCalendarEvent = useNavigationStore(s => s.requestNewCalendarEvent)
  const isDevRole = useAuthStore(s => s.isDevRole)
  const sharedActions = useSharedObjectActions()
  const decodeSharedNote = useDecodeSharedNote()

  const handleFileOpen = useCallback(async () => {
    closeContextMenu()
    const f = contextFile ?? await prepareContextFile()
    if (!f) return
    const objectUrl = URL.createObjectURL(f)
    window.open(objectUrl, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  }, [contextFile, prepareContextFile, closeContextMenu])

  const handleFileShare = useCallback(async () => {
    closeContextMenu()
    const f = contextFile ?? await prepareContextFile()
    if (!f) return
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: f.name }).catch(() => {})
      return
    }
    downloadBlob(f, f.name)
  }, [contextFile, prepareContextFile, closeContextMenu])

  const handleFileSave = useCallback(async () => {
    closeContextMenu()
    const f = contextFile ?? await prepareContextFile()
    if (f) downloadBlob(f, f.name)
  }, [contextFile, prepareContextFile, closeContextMenu])

  const handleMenuAddToCalendar = useCallback(() => {
    if (!contextMsg) return
    const detected = detectFirstDate(contextMsg.plaintext ?? '')
    if (!detected) return
    requestNewCalendarEvent(
      ...calendarArgsForMessage(contextMsg.plaintext ?? '', detected, {
        conversationId,
        conversationIsGroup,
        conversationPeerName,
        messageId: contextMsg.id,
      }),
    )
    closeContextMenu()
  }, [contextMsg, requestNewCalendarEvent, conversationId, conversationIsGroup, conversationPeerName, closeContextMenu])

  const handleMenuDecode = useCallback(() => {
    if (!contextMsg) return
    const hit = detectEncodedNote(contextMsg.plaintext ?? '')
    if (!hit) return
    closeContextMenu()
    decodeSharedNote(hit.token)
  }, [contextMsg, closeContextMenu, decodeSharedNote])

  const {
    isRecording, duration: recDuration, amplitude,
    startRecording, stopRecording, cancelRecording,
  } = useVoiceRecorder()

  useEffect(() => {
    const el = inputRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`
    }
  }, [text])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [activeThreadId ? messages.length : mainViewMessages.length])

  useEffect(() => {
    if (!scrollToMessageId) return
    const target = messages.find(m => m.id === scrollToMessageId)
    if (target?.threadId && activeThreadId !== target.threadId) {
      handleOpenThread(target.threadId)
      return
    }
    const container = scrollRef.current
    if (!container) return
    const el = container.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(scrollToMessageId)}"]`)
    if (!el) return
    requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    setHighlightId(scrollToMessageId)
    onScrollConsumed?.()
    const timer = setTimeout(() => setHighlightId(null), 1600)
    return () => clearTimeout(timer)
  }, [scrollToMessageId, mainViewMessages.length, threadMessages.length, activeThreadId, handleOpenThread, messages, onScrollConsumed])

  useEffect(() => {
    markAsRead(conversationId)
    fetchHistory(conversationId)
  }, [conversationId, markAsRead, fetchHistory])

  useEffect(() => {
    closeForwardPicker()
    setReplyingTo(null)
    setActiveThreadId(null)
    setThreadClosing(false)
    setThreadMediaOpen(false)
    setViewerMessageId(null)
  }, [conversationId]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCloseThread = useCallback(() => {
    setThreadClosing(true)
    setThreadMediaOpen(false)
    setTimeout(() => {
      setActiveThreadId(null)
      setThreadClosing(false)
    }, PANEL_MS)
  }, [setActiveThreadId])

  const threadRoot = threadMessages[0]
  const rootIsOwn = !!threadRoot && threadRoot.senderId === userId
  const ownAvatar = (sizeClass: string) => (
    <UserAvatar
      avatarId={profile?.avatarId}
      avatarBlob={profile?.avatarBlob}
      userId={userId}
      firstName={profile?.firstName}
      lastName={profile?.lastName}
      className={sizeClass}
    />
  )
  const rootAuthor = !threadRoot
    ? ''
    : rootIsOwn ? 'You' : resolveSenderName?.(threadRoot) ?? conversationPeerName ?? 'Unknown'
  const rootAvatar = (sizeClass: string) => {
    if (!threadRoot) return null
    if (rootIsOwn) return ownAvatar(sizeClass)
    return resolveAvatar(threadRoot, false, sizeClass)
      ?? <UserAvatar avatarId={null} firstName={rootAuthor} lastName={null} className={sizeClass} />
  }

  const viewerMessage = viewerMessageId ? messages.find(m => m.id === viewerMessageId) ?? null : null

  const jumpInThread = useCallback((messageId: string) => {
    setThreadMediaOpen(false)
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setHighlightId(messageId)
    setTimeout(() => setHighlightId(null), 1600)
  }, [])

  const threadAttachmentScreens: Record<string, StackScreen> = {
    root: {
      title: 'Thread attachments',
      render: () => (
        <SharedMediaGrid
          messages={threadMessages}
          onSelect={setViewerMessageId}
          emptyLabel="No attachments in this thread"
        />
      ),
    },
  }

  useEffect(() => {
    if (!registerThreadBack) return
    registerThreadBack(activeThreadId
      ? () => { handleCloseThread(); return true }
      : () => false)
    return () => registerThreadBack(null)
  }, [registerThreadBack, activeThreadId, handleCloseThread])

  const composerThreadId = activeThreadId ?? replyingTo?.originId ?? replyingTo?.id ?? undefined

  const sendFailureReason = requestFlow?.status === 'sent'
    ? `${requestFlow.peerName ?? 'This user'} hasn’t accepted your request yet, so nothing more can be sent until they do.`
    : 'The message did not send. Try again.'

  const handleSend = useCallback(async () => {
    const trimmed = text.trim()
    if (sending) return
    if (fileUpload.task && !stagedContent) return
    if (!trimmed && !stagedContent) return
    const threadId = composerThreadId

    if (stagedContent && sendStructured) {
      const content = stagedContent
      const preview = content.type === 'image' ? 'Photo'
        : content.type === 'file' ? `File: ${content.name}`
        : content.label
      const sent = await sendStructured(conversationId, content, crypto.randomUUID(), preview, threadId ? { threadId } : undefined)
      if (!sent) {
        emitErrorToast('Couldn’t send', sendFailureReason)
        return
      }
      releaseStaged(false)
      if (!trimmed) {
        setReplyingTo(null)
        playSendSound()
        return
      }
    }

    setText('')
    setReplyingTo(null)
    const success = await sendMessage(conversationId, trimmed, threadId)
    if (success) {
      playSendSound()
    } else {
      setText(trimmed)
      emitErrorToast('Couldn’t send', sendFailureReason)
    }
    inputRef.current?.focus()
  }, [text, sending, sendMessage, conversationId, composerThreadId, fileUpload.task, releaseStaged, stagedContent, sendStructured, sendFailureReason])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }, [handleSend])

  const uploadStaged = useCallback(async (source: StagedSource) => {
    setStagedContent(null)
    const meta = source.kind === 'image' ? { name: 'Photo', size: source.file.size, preview: source.preview }
      : source.kind === 'file' ? { name: source.file.name, size: source.file.size }
      : source.kind === 'ref' ? { name: source.content.label, size: 0, icon: REF_ICONS[source.content.refKind], detail: source.content.subLabel }
      : { name: source.source.kind === 'note-blocks' ? source.source.label : 'Shared item', size: 0, icon: FileText,
          detail: source.source.kind === 'note-blocks' ? source.source.subLabel : undefined }
    const content = await fileUpload.start(meta, async ({ onProgress, signal }) => {
      if (source.kind === 'ref') return { ok: true, data: source.content }
      if (source.kind === 'bundle') {
        const bundle = bundleSourceToBundle(source.source, profile.clinicName ?? 'another cluster', new Date().toISOString())
        const packed = await packBundle(userId, bundle, { onProgress, signal })
        if (!packed.ok) return { ok: false, error: attachmentFailureMessage(packed.error) }
        return {
          ok: true,
          data: {
            type: 'shared_bundle',
            bundleKind: packed.data.kind,
            path: packed.data.path,
            key: packed.data.key,
            ...(packed.data.store ? { store: packed.data.store } : {}),
            contentHash: packed.data.contentHash,
            label: packed.data.label,
            ...(packed.data.subLabel ? { subLabel: packed.data.subLabel } : {}),
            sourceCluster: packed.data.sourceCluster,
          },
        }
      }
      return uploadMedia(userId, source, { onProgress, signal })
    })
    if (content) setStagedContent(content)
  }, [fileUpload.start, userId, profile.clinicName, setStagedContent])

  const stage = useCallback((source: StagedSource) => {
    releaseStaged(true)
    setStaged(source)
    void uploadStaged(source)
    inputRef.current?.focus()
  }, [releaseStaged, setStaged, uploadStaged])

  const clearStaged = useCallback(() => releaseStaged(true), [releaseStaged])

  const handleEditedImage = useCallback(async (edited: File, original: boolean) => {
    if (sendStructured && userId) {
      stage({ kind: 'image', file: edited, original, preview: URL.createObjectURL(edited) })
      return
    }
    const success = await sendImage(conversationId, edited, {
      ...(original ? { original: true } : {}),
      ...(composerThreadId ? { threadId: composerThreadId } : {}),
    })
    if (success) { setReplyingTo(null); playSendSound() }
  }, [sendStructured, userId, stage, sendImage, conversationId, composerThreadId, setReplyingTo])

  const stageDoc = useCallback((file: File) => {
    if (!sendStructured || !userId) return
    stage({ kind: 'file', file })
  }, [sendStructured, userId, stage])

  const handleShareObject = useCallback((content: SharedRefContent) => {
    if (!sendStructured) return
    stage({ kind: 'ref', content })
  }, [sendStructured, stage])

  const handleShareBundle = useCallback((source: BundleSource) => {
    if (!sendStructured || !userId) return
    stage({ kind: 'bundle', source })
  }, [sendStructured, userId, stage])

  useEffect(() => clearStaged, [conversationId, clearStaged])

  const handleSendVoice = useCallback(async () => {
    const result = await stopRecording()
    if (result && sendVoice) {
      const success = await sendVoice(conversationId, result, composerThreadId ? { threadId: composerThreadId } : undefined)
      if (success) { setReplyingTo(null); playSendSound() }
      else emitErrorToast('Couldn’t send', sendFailureReason)
    }
  }, [stopRecording, sendVoice, conversationId, composerThreadId, setReplyingTo, sendFailureReason])

  const mainSwipeBack = useSwipeBack(onBack)
  const threadSwipeBack = useSwipeBack(activeThreadId ? handleCloseThread : undefined)

  const unavailableParticipants = participants.filter(p => !p.available)
  const allUnavailable = participants.length > 0 && unavailableParticipants.length === participants.length

  const blockOnUnavailable = allUnavailable && !isSelfChat && !conversationIsGroup
  const showUnavailableBanner = unavailableParticipants.length > 0 && !blockOnUnavailable

  const inputDisabled = sending
    || !signalReady
    || blockOnUnavailable

  const canUploadImage = !hideImageUpload && (!requestFlow || requestFlow.status === 'accepted' || requestFlow.status === 'none' || !!isSelfChat)

  const { sendFile: sendFileInApp, picker: sendFilePicker } = useSendFileToChat()

  const media = useMediaPickers({
    enabled: canUploadImage && !sending,
    onImage: handleEditedImage,
    onFile: stageDoc,
  })

  const mediaPaste = media.onPaste
  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (mediaPaste(e)) return
    const plain = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (!plain) return
    e.preventDefault()
    const el = e.currentTarget
    const start = el.selectionStart ?? text.length
    const end = el.selectionEnd ?? text.length
    const next = text.slice(0, start) + plain + text.slice(end)
    setText(next)
    requestAnimationFrame(() => {
      const pos = start + plain.length
      el.setSelectionRange(pos, pos)
    })
  }, [text, mediaPaste])

  const canSendVoice = !!sendVoice && (
    !requestFlow || requestFlow.status === 'accepted' || requestFlow.status === 'none' || !!isSelfChat
  )

  const placeholder = fileUpload.task ? 'Add a message...'
    : activeThreadId ? 'Reply in thread...' : 'Type a message...'

  const blockedReason: string | null = (() => {
    if (composerBlockedReason) return composerBlockedReason
    if (requestFlow?.status === 'sent') {
      return `Waiting for ${requestFlow.peerName ?? 'this user'} to accept your request`
    }
    if (blockOnUnavailable) {
      if (unavailableParticipants.length === 1 && participants.length === 1) {
        const p = unavailableParticipants[0]
        const name = requestFlow?.peerName ?? p.displayName
        return p.reason === 'no_keys'
          ? `${name} hasn't set up messaging keys yet. Messages can't be delivered until they log in.`
          : `${name} hasn't set up a device yet. Messages can't be delivered until they log in.`
      }
      const names = unavailableParticipants.map(p => p.displayName).join(', ')
      return `${names} can't receive messages`
    }
    return null
  })()


  const requestItems: ContextMenuItem[] = requestFlow?.status === 'received' ? [
    { key: 'accept', label: 'Accept', icon: Check, onAction: requestFlow.onAccept },
    { key: 'decline', label: 'Decline', icon: X, destructive: true, onAction: requestFlow.onDecline },
  ] : []

  const renderInputArea = () => {
    if (blockedReason) return null

    if (requestFlow?.status === 'received') return null

    return (
      <div className="absolute inset-x-0 bottom-0 z-10 pb-[max(0rem,var(--sab,0px))]">
        <GlassBand edge="bottom" className="inset-0" />
        {showUnavailableBanner && <UnavailableBanner participants={participants} />}

        {replyingTo && !activeThreadId && (
          <div className="px-4 pt-2 flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 min-w-0 bg-themewhite2 rounded-lg px-3 py-1.5">
              <div className="w-0.5 self-stretch rounded-full bg-themeblue2 shrink-0" />
              <div className="min-w-0">
                <p className="text-[9pt] font-medium text-themeblue2">Replying to</p>
                <p className="text-[9pt] text-tertiary truncate">
                  {(replyingTo.plaintext || 'Photo').slice(0, 60)}
                </p>
              </div>
            </div>
            <button onClick={() => setReplyingTo(null)} className="p-1 rounded-full hover:bg-primary/5 active:scale-95 transition-all shrink-0">
              <X size={14} className="text-tertiary" />
            </button>
          </div>
        )}

        <div
          className="px-4 pt-3 pb-3"
        >
          {media.inputs}
          <UploadChip
            task={fileUpload.task}
            onDismiss={clearStaged}
            onRetry={stagedSource ? () => void uploadStaged(stagedSource) : undefined}
          />

          {isRecording ? (
            <div className="flex items-center gap-2">
              <button
                onClick={cancelRecording}
                className="w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0"
              >
                <X size={18} className="text-tertiary" />
              </button>

              <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-full border border-themeredred/20 bg-themeredred/5">
                <div className="w-2 h-2 rounded-full bg-themeredred animate-pulse shrink-0" />
                <span className="text-sm font-medium text-themeredred tabular-nums">
                  {Math.floor(recDuration / 60)}:{String(Math.floor(recDuration % 60)).padStart(2, '0')}
                </span>
                <div className="flex-1 flex items-center gap-px h-4">
                  {Array.from({ length: 24 }, (_, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-full bg-themeredred/40 transition-all duration-75"
                      style={{ height: `${Math.max(8, (i < 12 ? amplitude : amplitude * 0.6) * 100)}%` }}
                    />
                  ))}
                </div>
              </div>

              <button
                onClick={handleSendVoice}
                className="animate-spring-in w-10 h-10 rounded-full bg-themeredred flex items-center justify-center active:scale-95 transition-all shrink-0"
              >
                <ArrowUp size={18} className="text-white" />
              </button>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              {canUploadImage && (
                <button
                  ref={attachBtnRef}
                  onClick={() => sendStructured ? setAttachOpen(true) : media.pickPhoto()}
                  disabled={sending}
                  className={`w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0
                              ${attachOpen ? 'rotate-45' : ''}`}
                >
                  <Plus size={18} className="text-tertiary" />
                </button>
              )}
              <div className="chat-input-bar relative flex flex-1 items-center rounded-[22px] border border-themeblue3/20 shadow-xs bg-themewhite
                  focus-within:border-themeblue1/40 focus-within:bg-themewhite2 transition-all duration-300">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={text}
                  onChange={e => setText(e.target.value)}
                  onPaste={handlePaste}
                  onKeyDown={handleKeyDown}
                  onFocus={() => requestAnimationFrame(() => {
                    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
                  })}
                  placeholder={placeholder}
                  className="w-full bg-transparent outline-none text-[12pt] text-tertiary px-3.5 py-2.5
                      rounded-[22px] min-w-0 placeholder:text-tertiary resize-none leading-snug"
                  disabled={inputDisabled}
                />
              </div>
              {stagedContent || (text.trim() && !fileUpload.task) ? (
                <button
                  onClick={handleSend}
                  aria-label="Send"
                  disabled={inputDisabled}
                  className="animate-spring-in w-10 h-10 rounded-full bg-themeblue3 flex items-center justify-center active:scale-95 transition-all shrink-0"
                >
                  {sending ? <RefreshCw size={18} className="text-white animate-spin" /> : <ArrowUp size={18} className="text-white" />}
                </button>
              ) : canSendVoice && !fileUpload.task ? (
                <button
                  onClick={startRecording}
                  disabled={inputDisabled}
                  className="w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0"
                >
                  <Mic size={18} className="text-tertiary" />
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    )
  }


  const renderThreadRoot = (rootMsg: DecryptedSignalMessage) => {
    const isText = !rootMsg.content || rootMsg.content.type === 'text'
    const message = rootMsg._deletedRoot
      ? <span className="italic text-tertiary">Message deleted</span>
      : isText ? rootMsg.plaintext : undefined
    const body = rootMsg._deletedRoot || isText ? undefined : (
      <div data-message-id={rootMsg.id}>
        <MessageBubble
          message={rootMsg}
          isOwn={rootIsOwn}
          onLongPress={handleLongPress}
          onSwipeAction={handleSwipeAction}
          intakeActionable={intakeActionable}
          conversationId={conversationId}
          conversationIsGroup={conversationIsGroup}
          conversationPeerName={conversationPeerName}
          highlighted={highlightId === rootMsg.id}
          onReact={reactionsEnabled ? handleReact : undefined}
          myUserId={userId}
          onSendInApp={sendFileInApp}
        />
      </div>
    )

    return (
      <ThreadRootCard
        avatar={rootAvatar('w-14 h-14')}
        author={rootAuthor}
        message={message}
        body={body}
        onOpenAttachments={() => setThreadMediaOpen(true)}
      />
    )
  }


  const renderMessageList = (msgs: DecryptedSignalMessage[], emptyLabel: string, showHeaders = false, headerOverride?: ReactNode, pinnedRoot = false) => {
    const rootMsg = pinnedRoot && msgs.length > 0 ? msgs[0] : null
    const listMsgs = pinnedRoot ? msgs.slice(1) : msgs

    const bubbleRow = (msg: DecryptedSignalMessage, idx: number) => {
      const own = msg.senderId === userId

      let dateSeparator: ReactNode = null
      const msgDate = new Date(msg.createdAt)
      const prevDate = idx > 0 ? new Date(listMsgs[idx - 1].createdAt) : null
      const showDate = idx === 0 || !prevDate
        || msgDate.getFullYear() !== prevDate.getFullYear()
        || msgDate.getMonth() !== prevDate.getMonth()
        || msgDate.getDate() !== prevDate.getDate()
      if (showDate) {
        const today = new Date()
        const yesterday = new Date()
        yesterday.setDate(yesterday.getDate() - 1)
        const isToday = msgDate.toDateString() === today.toDateString()
        const isYesterday = msgDate.toDateString() === yesterday.toDateString()
        const label = isToday ? 'Today'
          : isYesterday ? 'Yesterday'
          : msgDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
        dateSeparator = (
          <div className="flex justify-center my-2">
            <span className="text-[9pt] font-medium text-tertiary px-2.5 py-0.5 rounded-full bg-themewhite/70 backdrop-blur-sm">
              {label}
            </span>
          </div>
        )
      }

      if (msg._deletedRoot) {
        return (
          <div key={msg.id} data-message-id={msg.id}>
            {dateSeparator}
            <DeletedRootBubble
              rootMessageId={msg.id}
              threadReplyCount={!pinnedRoot ? threadReplyCounts[msg.id] : undefined}
              threadLastReplyAt={!pinnedRoot ? threadLastReply[msg.id] : undefined}
              onOpenThread={handleOpenThread}
            />
          </div>
        )
      }

      return (
        <div key={msg.id} data-message-id={msg.id}>
          {dateSeparator}
          <MessageBubble
            message={msg}
            isOwn={own}
            avatar={resolveAvatar(msg, own)}
            senderName={resolveSenderName?.(msg)}
            onLongPress={handleLongPress}
            onSwipeAction={handleSwipeAction}
            isEditing={editingMessageId === msg.id}
            editText={editingMessageId === msg.id ? editText : undefined}
            onEditTextChange={setEditText}
            onSaveEdit={handleSaveEdit}
            onCancelEdit={handleCancelEdit}
            threadReplyCount={!pinnedRoot ? (threadReplyCounts[msg.originId ?? ''] ?? threadReplyCounts[msg.id]) : undefined}
            threadLastReplyAt={!pinnedRoot ? (threadLastReply[msg.originId ?? ''] ?? threadLastReply[msg.id]) : undefined}
            onOpenThread={handleOpenThread}
            intakeActionable={intakeActionable}
            conversationId={conversationId}
            conversationIsGroup={conversationIsGroup}
            conversationPeerName={conversationPeerName}
            highlighted={highlightId === msg.id}
            onReact={reactionsEnabled ? handleReact : undefined}
            myUserId={userId}
            onSendInApp={sendFileInApp}
          />
        </div>
      )
    }

    return (
      <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden" onScroll={closeContextMenu}>
        {showHeaders && (
          <div className="sticky top-0 z-10 backdrop-blur-[2px] animate-fadeIn">
            <div
              aria-hidden
              className="absolute inset-0 -z-10 bg-themewhite/15"
              style={{
                maskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
              }}
            />
            {headerOverride ?? (<>{mobileHeader}{desktopHeader}</>)}
          </div>
        )}
        <div className="px-4 pt-3 pb-28">
          {pinnedRoot ? (rootMsg && renderThreadRoot(rootMsg)) : introCard}
          {listMsgs.length === 0 ? (
            pinnedRoot || introCard || blockedReason ? null : (
              <div className="flex items-center justify-center h-full">
                <p className="text-[10pt] text-tertiary">{emptyLabel}</p>
              </div>
            )
          ) : (
            listMsgs.map((msg, idx) => bubbleRow(msg, idx))
          )}
          {blockedReason && (
            <div className={`flex px-1 mt-0.5 ${listMsgs.length === 0 ? 'justify-center'
              : listMsgs[listMsgs.length - 1].senderId === userId ? 'justify-end' : 'justify-start'}`}>
              <p className="text-[9pt] text-tertiary max-w-[80%]">{blockedReason}</p>
            </div>
          )}
          {requestFlow?.status === 'received' && !pinnedRoot && (
            <div className="flex justify-start mt-2">
              <div className="w-64 max-w-[80%] rounded-2xl bg-themewhite border border-tertiary/15 shadow-lg overflow-hidden divide-y divide-primary/6">
                <p className="px-4 py-2.5 text-[9pt] text-tertiary">
                  {requestFlow.peerName ?? 'This user'} wants to message you
                </p>
                {requestItems.map(item => (
                  <MenuListRow key={item.key} item={item} onSelect={i => i.onAction?.()} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }


  const showThread = !!activeThreadId

  return (
    <div className="flex flex-col h-full relative" {...mainSwipeBack}>
      {renderMessageList(mainViewMessages, emptyText, true)}

      {sendStructured && (
        <SharedObjectPicker
          isOpen={attachOpen}
          anchorRef={attachBtnRef}
          clinicId={clinicId ?? null}
          onClose={() => setAttachOpen(false)}
          onPickPhoto={media.pickPhoto}
          onPickFile={media.pickFile}
          onPick={mediaOnlyAttach ? undefined : handleShareObject}
          onPickBundle={mediaOnlyAttach ? undefined : handleShareBundle}
        />
      )}
      {media.editor}
      {sendFilePicker}
      {contextMenu && contextMsg && (() => {
        const isOwn = contextMsg.senderId === userId
        const isMedia = contextMsg.content?.type === 'image' || contextMsg.content?.type === 'voice' || contextMsg.content?.type === 'file'
        const cardType = contextMsg.content?.type
        const isClearableCard = cardType === 'outside_message' || cardType === 'oncall_call' || cardType === 'outside_session'
        const isCard = cardType === 'intake_request' || cardType === 'oncall_call' || cardType === 'outside_message' || cardType === 'outside_session'
        const reactionItems: ContextMenuItem[] = reactionsEnabled && !isCard
          ? REACTION_CODES.map(code => ({
              key: `react-${code}`,
              label: REACTION_LABELS[code],
              node: <ReactionGlyph code={code} size={20} />,
              onAction: () => handleReact(contextMsg, code),
            }))
          : []
        const isTextMsg = !contextMsg.content || contextMsg.content.type === 'text'
        const menuDetectedDate = isTextMsg && isDevRole ? detectFirstDate(contextMsg.plaintext ?? '') : null
        const menuDecoded = isTextMsg ? detectEncodedNote(contextMsg.plaintext ?? '') : null
        const cardContent = contextMsg.content
        const sharedItems: ContextMenuItem[] = []
        if (cardContent?.type === 'shared_ref') {
          const ref = cardContent
          const openLabel = ref.refKind === 'calendar-event' ? 'Open event' : ref.refKind === 'property-item' ? 'Open item' : 'Open on map'
          const OpenIcon = ref.refKind === 'calendar-event' ? Calendar : ref.refKind === 'property-item' ? Package : MapIcon
          sharedItems.push({ key: 'open-ref', label: openLabel, icon: OpenIcon, onAction: () => sharedActions.openRef(ref) })
        } else if (cardContent?.type === 'shared_bundle' && !sharedActions.isAdded(cardContent.contentHash)) {
          const bundle = cardContent
          if (bundle.bundleKind === 'note-blocks') {
            sharedItems.push({ key: 'add-blocks', label: 'Add to my blocks', icon: Plus, onAction: () => void sharedActions.addBundle(bundle, 'personal') })
            if (sharedActions.canIngestToClinic) {
              sharedItems.push({ key: 'add-cluster', label: 'Add to cluster', icon: Building2, onAction: () => void sharedActions.addBundle(bundle, 'clinic') })
            }
          } else if (bundle.bundleKind === 'calendar-event') {
            sharedItems.push({ key: 'add-event', label: 'Add to my calendar', icon: CalendarPlus, onAction: () => void sharedActions.addBundle(bundle) })
          } else if (bundle.bundleKind === 'property-item') {
            sharedItems.push({ key: 'add-item', label: 'Add to my property', icon: Package, onAction: () => void sharedActions.addBundle(bundle) })
          } else {
            sharedItems.push({ key: 'add-overlay', label: 'Add to my map', icon: Plus, onAction: () => void sharedActions.addBundle(bundle) })
          }
        }
        const fileItems: ContextMenuItem[] = []
        if (cardContent?.type === 'file') {
          const mime = cardContent.mime
          if (previewable(mime)) {
            fileItems.push({ key: 'file-open', label: 'Open', icon: ExternalLink, onAction: () => void handleFileOpen() })
          }
          if (mime.startsWith('image/')) {
            fileItems.push({ key: 'file-copy', label: 'Copy image', icon: Copy, onAction: () => void handleCopyImage() })
          }
          if (typeof navigator.canShare === 'function') {
            fileItems.push({ key: 'file-share', label: 'Share', icon: Share2, onAction: () => void handleFileShare() })
          }
          fileItems.push({ key: 'file-save', label: 'Save', icon: Download, onAction: () => void handleFileSave() })
        }
        const actionItems: ContextMenuItem[] = [
          ...sharedItems,
          ...fileItems,
          { key: 'reply', label: 'Reply', icon: Reply, onAction: handleContextReply },
          ...(!isMedia ? [{ key: 'copy', label: 'Copy', icon: Copy, onAction: handleCopy }] : []),
          ...(cardType === 'image' ? [{ key: 'copy-image', label: 'Copy image', icon: Copy, onAction: () => void handleCopyImage() }] : []),
          ...(contextMsg.content?.type === 'image' && handleSaveImage ? [{ key: 'save', label: 'Save', icon: Download, onAction: handleSaveImage }] : []),
          ...(menuDetectedDate ? [{ key: 'calendar', label: 'Add to calendar', icon: CalendarPlus, onAction: handleMenuAddToCalendar }] : []),
          ...(menuDecoded ? [{ key: 'decode', label: 'Decode note', icon: ScanLine, onAction: handleMenuDecode }] : []),
          ...(isOwn && !isMedia ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: handleStartEdit }] : []),
          { key: 'forward', label: 'Forward', icon: Forward, onAction: handleContextForward },
          ...(isOwn || isClearableCard ? [{ key: 'delete', label: 'Delete', icon: Trash2, onAction: handleContextDelete, destructive: true }] : []),
        ]
        const lifted = !!(contextMenu.rect && contextMenu.cloneHtml)
        return (
          <AnchoredMenu
            isOpen
            anchorRect={contextMenu.rect ?? new DOMRect(contextMenu.x, contextMenu.y, 0, 0)}
            row={lifted ? <div dangerouslySetInnerHTML={{ __html: contextMenu.cloneHtml! }} /> : undefined}
            items={actionItems}
            reactions={reactionItems.length ? reactionItems : undefined}
            onClose={closeContextMenu}
            bare={lifted}
            align={isOwn ? 'right' : 'left'}
            layout="list"
          />
        )
      })()}
      {!showThread && renderInputArea()}

      {showThread && (
        <div
          className="absolute inset-0 z-20 flex flex-col bg-themewhite motion-reduce:!transition-none"
          style={threadClosing
            ? { opacity: 0, transform: `translateX(${PANEL_SHIFT_PX}px)`, transition: PANEL_TRANSITION }
            : undefined}
          {...threadSwipeBack}
        >
          <PanelFade motionKey={activeThreadId ?? ''} className="flex flex-col min-h-0">
            {renderMessageList(
              threadMessages,
              'No replies yet',
              true,
              threadHeader?.({ onBack: handleCloseThread, sender: rootAuthor, avatar: rootAvatar('w-8 h-8') })
                ?? (<>{mobileHeader}{desktopHeader}</>),
              true,
            )}
            {renderInputArea()}
          </PanelFade>
        </div>
      )}

      {viewerMessage && (
        <AttachmentViewer
          message={viewerMessage}
          onClose={() => setViewerMessageId(null)}
          onShowInChat={() => { setViewerMessageId(null); jumpInThread(viewerMessage.id) }}
          onSendInApp={sendFileInApp}
        />
      )}

      <PaneStack
        isOpen={showThread && threadMediaOpen}
        onClose={() => setThreadMediaOpen(false)}
        initial={{ key: 'root' }}
        screens={threadAttachmentScreens}
        maxHeight={60}
        zIndex={1200}
      />

      <ConfirmDialog
        visible={!!pendingDelete}
        title="Permanently delete this message for everyone?."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={closePendingDelete}
      />
      {showForward && (
        <RecipientPicker
          isOpen={showForwardPicker}
          title="Forward to..."
          excludeIds={[conversationId]}
          conversations={conversations}
          onSelect={handleForwardSelect}
          onClose={closeForwardPicker}
        />
      )}
      {children}
    </div>
  )
}
