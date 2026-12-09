/**
 * Shared chat interaction state and handlers.
 *
 * Extracted from MessagesPanel.tsx where the identical state management
 * logic was duplicated in both ChatDetail and GroupChatDetail.
 *
 * Manages:
 * - Context menu (long press position + target message)
 * - Edit mode (editing message id + edit text)
 * - Selection state (selected message ids + multi-select)
 * - Forward picker visibility
 * - Reply-to banner
 * - Thread view (active thread id)
 * - Delete confirmation pending state
 *
 * Also provides computed derived values:
 * - threadReplyCounts: how many replies each message root has
 * - threadMessages: messages in the active thread view
 * - mainViewMessages: messages excluding thread replies
 * - contextMsg: the message being context-menued
 * - hasSelection, canDeleteSelection: selection state helpers
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'
import type { MessageContent } from '../lib/signal/messageContent'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import type { SwipeAction } from '../Utilities/swipeActions'
import { copyText, copyImage } from '../Utilities/clipboardUtils'
import { downloadBlob } from '../Utilities/downloadUtils'
import { emitErrorToast } from '../lib/errorFeedback'

export interface PendingDelete {
  peerId: string
  messageIds: string[]
}

export interface ChatInteractionsOptions {
  /** The conversation key (peerId or groupId) — used in delete/swipe handlers. */
  conversationKey: string
  /** The current user's id — used for "can delete" checks. */
  userId: string
  /** All messages in this conversation. */
  messages: DecryptedSignalMessage[]
  /** Called when a message edit should be saved. */
  editMessage: (conversationKey: string, messageId: string, newText: string) => void
  /** Called when messages should be permanently deleted. */
  deleteMessages: (conversationKey: string, messageIds: string[]) => void
  /** Ref to the input element (for focus management after reply/forward). */
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  /** Called to send a message to a specific peer (for forward flow). */
  sendMessage: (peerId: string, text: string) => Promise<boolean>
  /** Forwards an attachment by reference when the message carries one. */
  sendStructured?: (peerId: string, content: MessageContent, originId: string, preview: string) => Promise<boolean>
}

export interface ChatInteractionsResult {
  // ── Context menu ──
  contextMenu: { messageId: string; x: number; y: number; rect?: DOMRect; cloneHtml?: string } | null
  contextMsg: DecryptedSignalMessage | null
  handleLongPress: (message: DecryptedSignalMessage, x: number, y: number, rect?: DOMRect, cloneHtml?: string) => void
  handleCopy: () => void
  handleStartEdit: () => void
  handleSaveImage: () => Promise<void>
  handleCopyImage: () => Promise<void>
  /** Decrypted file for the file message under the context menu, once ready. */
  contextFile: File | null
  /** Decrypt it on demand when the menu's prepare has not finished. */
  prepareContextFile: () => Promise<File | null>
  closeContextMenu: () => void

  // ── Edit mode ──
  editingMessageId: string | null
  editText: string
  setEditText: (text: string) => void
  handleSaveEdit: () => void
  handleCancelEdit: () => void

  // ── Forward ──
  showForwardPicker: boolean
  forwardingMessage: DecryptedSignalMessage | null
  handleContextForward: () => void
  handleForwardSelect: (medic: ClinicMedic) => Promise<void>
  closeForwardPicker: () => void

  // ── Reply ──
  replyingTo: DecryptedSignalMessage | null
  setReplyingTo: (msg: DecryptedSignalMessage | null) => void
  handleContextReply: () => void

  // ── Thread ──
  activeThreadId: string | null
  setActiveThreadId: (id: string | null) => void
  handleOpenThread: (rootMessageId: string) => void

  // ── Delete confirmation ──
  pendingDelete: PendingDelete | null
  handleContextDelete: () => void
  handleConfirmDelete: () => void
  closePendingDelete: () => void

  // ── Swipe action ──
  handleSwipeAction: (msg: DecryptedSignalMessage, action: SwipeAction) => void

  // ── Derived values ──
  threadReplyCounts: Record<string, number>
  threadLastReply: Record<string, string>
  threadMessages: DecryptedSignalMessage[]
  mainViewMessages: DecryptedSignalMessage[]
}

export function useChatInteractions({
  conversationKey,
  userId,
  messages,
  editMessage,
  deleteMessages,
  inputRef,
  sendMessage,
  sendStructured,
}: ChatInteractionsOptions): ChatInteractionsResult {
  // ── Context menu ──
  const [contextMenu, setContextMenu] = useState<{ messageId: string; x: number; y: number; rect?: DOMRect; cloneHtml?: string } | null>(null)

  // ── Edit mode ──
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  // ── Forward ──
  const [showForwardPicker, setShowForwardPicker] = useState(false)
  const [forwardingMessage, setForwardingMessage] = useState<DecryptedSignalMessage | null>(null)

  // ── Reply ──
  const [replyingTo, setReplyingTo] = useState<DecryptedSignalMessage | null>(null)

  // ── Thread ──
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)

  // ── Delete confirmation ──
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)

  // ── Derived values ──
  const threadReplyCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const m of messages) {
      if (m.threadId) {
        counts[m.threadId] = (counts[m.threadId] ?? 0) + 1
      }
    }
    return counts
  }, [messages])

  // Most recent reply timestamp per thread root — drives the "last reply Xm"
  // label on the thread affordance (Slack-style).
  const threadLastReply = useMemo(() => {
    const last: Record<string, string> = {}
    for (const m of messages) {
      if (m.threadId && (!last[m.threadId] || m.createdAt > last[m.threadId])) {
        last[m.threadId] = m.createdAt
      }
    }
    return last
  }, [messages])

  const ghostRoots = useMemo(() => {
    const live = new Set<string>()
    for (const m of messages) {
      live.add(m.id)
      if (m.originId) live.add(m.originId)
    }
    const earliest = new Map<string, DecryptedSignalMessage>()
    for (const m of messages) {
      if (!m.threadId || live.has(m.threadId)) continue
      const first = earliest.get(m.threadId)
      if (!first || m.createdAt < first.createdAt) earliest.set(m.threadId, m)
    }
    return [...earliest].map(([threadId, first]): DecryptedSignalMessage => ({
      id: threadId,
      originId: threadId,
      senderId: '',
      recipientId: '',
      plaintext: '',
      messageType: 'message',
      createdAt: first.createdAt,
      readAt: first.readAt,
      _deletedRoot: true,
    }))
  }, [messages])

  const threadMessages = useMemo(() => {
    if (!activeThreadId) return []
    const inThread = messages.filter(m => m.id === activeThreadId || m.originId === activeThreadId || m.threadId === activeThreadId)
    const rootAt = inThread.findIndex(m => m.id === activeThreadId || m.originId === activeThreadId)
    if (rootAt >= 0) return [inThread[rootAt], ...inThread.filter((_, i) => i !== rootAt)]
    const ghost = ghostRoots.find(g => g.id === activeThreadId)
    return ghost ? [ghost, ...inThread] : inThread
  }, [activeThreadId, messages, ghostRoots])

  const mainViewMessages = useMemo(() => {
    const top = messages.filter(m => !m.threadId)
    if (ghostRoots.length === 0) return top
    const out = [...top]
    for (const ghost of ghostRoots) {
      const at = out.findIndex(m => m.createdAt > ghost.createdAt)
      out.splice(at < 0 ? out.length : at, 0, ghost)
    }
    return out
  }, [messages, ghostRoots])

  const contextMsg = contextMenu ? messages.find(m => m.id === contextMenu.messageId) ?? null : null

  // ── Context menu handlers ──
  const handleLongPress = useCallback((message: DecryptedSignalMessage, x: number, y: number, rect?: DOMRect, cloneHtml?: string) => {
    setContextMenu({ messageId: message.id, x, y, rect, cloneHtml })
  }, [])

  const handleCopy = useCallback(() => {
    if (!contextMsg) return
    void copyText(contextMsg.plaintext, 'Message copied')
    setContextMenu(null)
  }, [contextMsg])

  const handleStartEdit = useCallback(() => {
    if (!contextMsg) return
    setEditingMessageId(contextMsg.id)
    setEditText(contextMsg.plaintext)
    setContextMenu(null)
  }, [contextMsg])

  const contextImage = contextMsg?.content?.type === 'image' ? contextMsg.content : null
  const contextImageId = contextImage ? contextMsg?.id ?? null : null
  const preparedImageRef = useRef<{ id: string; blob: Blob } | null>(null)

  const contextImagePath = contextImage?.path
  const contextImageKey = contextImage?.key
  const contextImageStore = contextImage?.store

  useEffect(() => {
    if (!contextImageId || !contextImagePath || !contextImageKey) return
    if (preparedImageRef.current?.id === contextImageId) return
    let cancelled = false
    void (async () => {
      const { downloadDecryptedAttachment } = await import('../lib/signal/attachmentService')
      const result = await downloadDecryptedAttachment(contextImagePath, contextImageKey, contextImageStore)
      if (!cancelled && result.ok) preparedImageRef.current = { id: contextImageId, blob: result.data }
    })()
    return () => { cancelled = true }
  }, [contextImageId, contextImagePath, contextImageKey, contextImageStore])

  const contextFileContent = contextMsg?.content?.type === 'file' ? contextMsg.content : null
  const contextFileId = contextFileContent ? contextMsg?.id ?? null : null
  const [contextFile, setContextFile] = useState<File | null>(null)
  const contextFilePath = contextFileContent?.path
  const contextFileKey = contextFileContent?.key
  const contextFileStore = contextFileContent?.store
  const contextFileName = contextFileContent?.name
  const contextFileMime = contextFileContent?.mime

  const decryptContextFile = useCallback(async (): Promise<File | null> => {
    if (!contextFilePath || !contextFileKey || !contextFileName || !contextFileMime) return null
    const { downloadDecryptedAttachment } = await import('../lib/signal/attachmentService')
    const result = await downloadDecryptedAttachment(contextFilePath, contextFileKey, contextFileStore, contextFileMime)
    if (!result.ok) return null
    return new File([result.data], contextFileName, { type: contextFileMime })
  }, [contextFilePath, contextFileKey, contextFileStore, contextFileName, contextFileMime])

  useEffect(() => {
    setContextFile(null)
    if (!contextFileId || !contextFilePath) return
    let cancelled = false
    void (async () => {
      const { attachmentIsLocal } = await import('../lib/signal/attachmentService')
      if (cancelled || !(await attachmentIsLocal(contextFilePath, contextFileStore))) return
      const f = await decryptContextFile()
      if (!cancelled && f) setContextFile(f)
    })()
    return () => { cancelled = true }
  }, [contextFileId, contextFilePath, contextFileStore, decryptContextFile])

  const prepareContextFile = useCallback(async (): Promise<File | null> => {
    if (contextFile) return contextFile
    const f = await decryptContextFile()
    if (f) setContextFile(f)
    return f
  }, [contextFile, decryptContextFile])

  const handleSaveImage = useCallback(async () => {
    if (!contextMsg || contextMsg.content?.type !== 'image') return
    setContextMenu(null)
    const prepared = preparedImageRef.current
    if (prepared?.id === contextMsg.id) {
      downloadBlob(prepared.blob, `photo-${Date.now()}.jpg`)
      return
    }
    const { downloadDecryptedAttachment } = await import('../lib/signal/attachmentService')
    const result = await downloadDecryptedAttachment(contextMsg.content.path, contextMsg.content.key, contextMsg.content.store)
    if (!result.ok) return
    downloadBlob(result.data, `photo-${Date.now()}.jpg`)
  }, [contextMsg])

  const handleCopyImage = useCallback(async () => {
    if (!contextMsg) return
    const content = contextMsg.content
    setContextMenu(null)
    let blob: Blob | null = null
    if (content?.type === 'image') {
      const prepared = preparedImageRef.current
      if (prepared?.id === contextMsg.id) {
        blob = prepared.blob
      } else {
        const { downloadDecryptedAttachment } = await import('../lib/signal/attachmentService')
        const result = await downloadDecryptedAttachment(content.path, content.key, content.store)
        if (result.ok) blob = result.data
      }
    } else if (content?.type === 'file' && content.mime.startsWith('image/')) {
      blob = contextFile ?? await prepareContextFile()
    }
    if (!blob) {
      emitErrorToast('Couldn’t copy image', 'The image could not be opened.')
      return
    }
    const copied = await copyImage(blob)
    if (!copied) {
      emitErrorToast('Couldn’t copy image', 'This browser blocked the clipboard. Use Save instead.')
    }
  }, [contextMsg, contextFile, prepareContextFile])

  const closeContextMenu = useCallback(() => setContextMenu(null), [])

  // ── Edit handlers ──
  const handleSaveEdit = useCallback(() => {
    if (!editingMessageId) return
    const trimmed = editText.trim()
    if (trimmed) {
      editMessage(conversationKey, editingMessageId, trimmed)
    }
    setEditingMessageId(null)
    setEditText('')
  }, [editingMessageId, editText, editMessage, conversationKey])

  const handleCancelEdit = useCallback(() => {
    setEditingMessageId(null)
    setEditText('')
  }, [])

  // ── Context menu reply ──
  const handleContextReply = useCallback(() => {
    if (!contextMsg) return
    setReplyingTo(contextMsg)
    setContextMenu(null)
    inputRef.current?.focus()
  }, [contextMsg, inputRef])

  // ── Context menu forward ──
  const handleContextForward = useCallback(() => {
    if (!contextMsg) return
    setForwardingMessage(contextMsg)
    setShowForwardPicker(true)
    setContextMenu(null)
  }, [contextMsg])

  const handleForwardSelect = useCallback(async (medic: ClinicMedic) => {
    const msg = forwardingMessage
    setShowForwardPicker(false)
    setForwardingMessage(null)
    if (!msg) return
    const content = msg.content
    if (sendStructured && content && (content.type === 'image' || content.type === 'voice' || content.type === 'file')) {
      const forwarded = { ...content }
      delete (forwarded as { replyTo?: unknown }).replyTo
      const preview = msg.plaintext
        || (content.type === 'file' ? content.name : content.type === 'image' ? 'Photo' : 'Voice message')
      const ok = await sendStructured(medic.id, forwarded as MessageContent, crypto.randomUUID(), preview)
      if (!ok) emitErrorToast('Couldn’t forward', `${medic.firstName ?? 'That user'} could not receive this message.`)
      return
    }
    const ok = await sendMessage(medic.id, msg.plaintext)
    if (!ok) emitErrorToast('Couldn’t forward', `${medic.firstName ?? 'That user'} could not receive this message.`)
  }, [forwardingMessage, sendMessage, sendStructured])

  const closeForwardPicker = useCallback(() => {
    setShowForwardPicker(false)
    setForwardingMessage(null)
  }, [])

  // ── Thread handlers ──
  const handleOpenThread = useCallback((rootMessageId: string) => {
    setActiveThreadId(rootMessageId)
    setReplyingTo(null)
  }, [])

  // ── Context menu delete ──
  const handleContextDelete = useCallback(() => {
    if (!contextMsg) return
    // Own messages are deletable as always. Outside-origin SYSTEM cards
    // (outside→cluster chat, on-call call/voicemail records) are clearable by
    // ANY clinic member — they're authored by SYSTEM, belong to nobody, and the
    // delete fans out cluster-wide by originId (mirrors intake decline).
    const isOwn = contextMsg.senderId === userId
    const t = contextMsg.content?.type
    const isClearableCard = t === 'outside_message' || t === 'oncall_call'
    if (!isOwn && !isClearableCard) return
    setPendingDelete({ peerId: conversationKey, messageIds: [contextMsg.id] })
    setContextMenu(null)
  }, [contextMsg, conversationKey, userId])

  const handleConfirmDelete = useCallback(() => {
    if (!pendingDelete) return
    deleteMessages(pendingDelete.peerId, pendingDelete.messageIds)
    setPendingDelete(null)
  }, [deleteMessages, pendingDelete])

  const closePendingDelete = useCallback(() => setPendingDelete(null), [])

  // ── Swipe action handler ──
  // Fires the immediate-action bindings (reply / forward / delete). The `menu`
  // and `off` bindings never reach here — `menu` is routed through onLongPress
  // (opens the lifted-clone context menu) and `off` is a no-op, both resolved in
  // MessageBubble. Direction→action mapping is the user's swipeActions pref.
  const handleSwipeAction = useCallback((msg: DecryptedSignalMessage, action: SwipeAction) => {
    switch (action) {
      case 'reply':
        setReplyingTo(msg)
        inputRef.current?.focus()
        break
      case 'forward':
        setForwardingMessage(msg)
        setShowForwardPicker(true)
        break
      case 'delete':
        if (msg.senderId === userId) {
          setPendingDelete({ peerId: conversationKey, messageIds: [msg.id] })
        }
        break
    }
  }, [conversationKey, userId, inputRef])

  return {
    // Context menu
    contextMenu,
    contextMsg,
    handleLongPress,
    handleCopy,
    handleStartEdit,
    handleSaveImage,
    handleCopyImage,
    contextFile,
    prepareContextFile,
    closeContextMenu,
    // Edit mode
    editingMessageId,
    editText,
    setEditText,
    handleSaveEdit,
    handleCancelEdit,
    // Forward
    showForwardPicker,
    forwardingMessage,
    handleContextForward,
    handleForwardSelect,
    closeForwardPicker,
    // Reply
    replyingTo,
    setReplyingTo,
    handleContextReply,
    // Thread
    activeThreadId,
    setActiveThreadId,
    handleOpenThread,
    // Delete confirmation
    pendingDelete,
    handleContextDelete,
    handleConfirmDelete,
    closePendingDelete,
    // Swipe action
    handleSwipeAction,
    // Derived values
    threadReplyCounts,
    threadLastReply,
    threadMessages,
    mainViewMessages,
  }
}
