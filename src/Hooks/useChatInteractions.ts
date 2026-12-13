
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
  conversationKey: string
  userId: string
  messages: DecryptedSignalMessage[]
  editMessage: (conversationKey: string, messageId: string, newText: string) => void
  deleteMessages: (conversationKey: string, messageIds: string[]) => void
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  sendMessage: (peerId: string, text: string) => Promise<boolean>
  sendStructured?: (peerId: string, content: MessageContent, originId: string, preview: string) => Promise<boolean>
}

export interface ChatInteractionsResult {
  contextMenu: { messageId: string; x: number; y: number; rect?: DOMRect; cloneHtml?: string } | null
  contextMsg: DecryptedSignalMessage | null
  handleLongPress: (message: DecryptedSignalMessage, x: number, y: number, rect?: DOMRect, cloneHtml?: string) => void
  handleCopy: () => void
  handleStartEdit: () => void
  handleSaveImage: () => Promise<void>
  handleCopyImage: () => Promise<void>
  contextFile: File | null
  prepareContextFile: () => Promise<File | null>
  closeContextMenu: () => void

  editingMessageId: string | null
  editText: string
  setEditText: (text: string) => void
  handleSaveEdit: () => void
  handleCancelEdit: () => void

  showForwardPicker: boolean
  forwardingMessage: DecryptedSignalMessage | null
  handleContextForward: () => void
  handleForwardSelect: (medic: ClinicMedic) => Promise<void>
  closeForwardPicker: () => void

  replyingTo: DecryptedSignalMessage | null
  setReplyingTo: (msg: DecryptedSignalMessage | null) => void
  handleContextReply: () => void

  activeThreadId: string | null
  setActiveThreadId: (id: string | null) => void
  handleOpenThread: (rootMessageId: string) => void

  pendingDelete: PendingDelete | null
  handleContextDelete: () => void
  handleConfirmDelete: () => void
  closePendingDelete: () => void

  handleSwipeAction: (msg: DecryptedSignalMessage, action: SwipeAction) => void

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
  const [contextMenu, setContextMenu] = useState<{ messageId: string; x: number; y: number; rect?: DOMRect; cloneHtml?: string } | null>(null)

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  const [showForwardPicker, setShowForwardPicker] = useState(false)
  const [forwardingMessage, setForwardingMessage] = useState<DecryptedSignalMessage | null>(null)

  const [replyingTo, setReplyingTo] = useState<DecryptedSignalMessage | null>(null)

  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)

  const threadReplyCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const m of messages) {
      if (m.threadId) {
        counts[m.threadId] = (counts[m.threadId] ?? 0) + 1
      }
    }
    return counts
  }, [messages])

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

  const handleContextReply = useCallback(() => {
    if (!contextMsg) return
    setReplyingTo(contextMsg)
    setContextMenu(null)
    inputRef.current?.focus()
  }, [contextMsg, inputRef])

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

  const handleOpenThread = useCallback((rootMessageId: string) => {
    setActiveThreadId(rootMessageId)
    setReplyingTo(null)
  }, [])

  const handleContextDelete = useCallback(() => {
    if (!contextMsg) return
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
    editingMessageId,
    editText,
    setEditText,
    handleSaveEdit,
    handleCancelEdit,
    showForwardPicker,
    forwardingMessage,
    handleContextForward,
    handleForwardSelect,
    closeForwardPicker,
    replyingTo,
    setReplyingTo,
    handleContextReply,
    activeThreadId,
    setActiveThreadId,
    handleOpenThread,
    pendingDelete,
    handleContextDelete,
    handleConfirmDelete,
    closePendingDelete,
    handleSwipeAction,
    threadReplyCounts,
    threadLastReply,
    threadMessages,
    mainViewMessages,
  }
}
