import { useCallback, useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { Z } from '@/Components/primitives/BaseOverlay'
import type { StackNav } from '@/Components/stackNav'
import { useAuthStore } from '../../stores/useAuthStore'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useContactPicker, contactTargetName, type ContactPickerTarget } from './useContactPicker'
import { getAllOutsideEntityChannels, type OutsideEntityChannel } from '../../lib/outsideEntityChannelStore'
import { createOutboundOutsideEntity, sendOutsideEntityAttachment } from '../../lib/outsideEntityService'
import { fileOutsideEntityMessage, fileOutsideEntityAnchor } from '../../lib/outsideEntityThread'
import { uploadEncryptedAttachment, attachmentFailureMessage, MAX_ATTACHMENT_BYTES } from '../../lib/signal/attachmentService'
import { emitErrorToast } from '../../lib/errorFeedback'
import { emitCopied } from '../../lib/copyFeedback'
import { packBundle, bundleSourceToBundle, type BundleSource } from '../../lib/objectBundle'
import type { FileContent, SharedRefContent, SharedBundleContent } from '../../lib/signal/messageContent'

export type ChatSendPayload =
  | { kind: 'file'; file: File; label: string }
  | {
      kind: 'object'
      content: SharedRefContent | null
      bundleSource: BundleSource | null
      label: string
    }

interface ChatSendPickerProps {
  isOpen: boolean
  payload: ChatSendPayload | null
  onClose: () => void
  /** Fires once every recipient took it — the originating surface tears down its
   *  own preview, the way a saved form closes. */
  onSent?: () => void
  zIndex?: number
  desktopZIndex?: number
}

interface SendResult {
  target: ContactPickerTarget
  ok: boolean
  reason?: string
}

export function ChatSendPicker({ isOpen, payload, onClose, onSent, zIndex, desktopZIndex }: ChatSendPickerProps) {
  const ctx = useMessagesContext()
  const userId = useAuthStore(s => s.user?.id ?? null)
  const clinicId = useAuthStore(s => s.clinicId)
  const clinicName = useAuthStore(s => s.profile.clinicName ?? null)
  const clusterName = (clinicName ?? '').trim() || 'Medical section'

  const [sending, setSending] = useState(false)
  const [channels, setChannels] = useState<OutsideEntityChannel[]>([])

  const navRef = useRef<StackNav | null>(null)

  const isFile = payload?.kind === 'file'
  const label = payload?.label ?? ''

  useEffect(() => {
    if (!isOpen || !isFile) return
    let live = true
    void getAllOutsideEntityChannels().then(rows => { if (live) setChannels(rows) })
    return () => { live = false }
  }, [isOpen, isFile])

  const isCrossCluster = useCallback((t: ContactPickerTarget): boolean => {
    if (t.kind !== 'contact') return false
    return !!t.medic.clinicId && !!clinicId && t.medic.clinicId !== clinicId
  }, [clinicId])

  const sendFileTo = useCallback(async (target: ContactPickerTarget, file: File): Promise<SendResult> => {
    if (!userId) return { target, ok: false }
    const up = await uploadEncryptedAttachment(userId, file, { class: 'm' })
    if (!up.ok) return { target, ok: false, reason: attachmentFailureMessage(up.error) }
    const content: FileContent = {
      type: 'file',
      store: 'r2',
      path: up.data.path,
      key: up.data.key,
      mime: file.type || 'application/octet-stream',
      name: file.name,
      size: file.size,
    }
    const toOutside = async (channel: OutsideEntityChannel): Promise<SendResult> => {
      const sent = await sendOutsideEntityAttachment(channel, content)
      if (!sent.ok) return { target, ok: false, reason: sent.error }
      fileOutsideEntityMessage(sent.data, channel.entity_id, userId, { content, preview: file.name })
      return { target, ok: true }
    }

    if (target.kind === 'entity') return toOutside(target.channel)

    if (target.kind === 'email') {
      if (!clinicId) return { target, ok: false, reason: 'Could not send.' }
      const made = await createOutboundOutsideEntity({
        clinicId,
        recipientEmail: target.email,
        fromLabel: clusterName,
      })
      if (!made.ok) return { target, ok: false, reason: made.error ?? 'Could not send.' }
      setChannels(prev => [...prev, made.data.channel])
      fileOutsideEntityAnchor(made.data.content, userId, clusterName)
      return toOutside(made.data.channel)
    }

    if (!ctx) return { target, ok: false }
    const originId = crypto.randomUUID()
    const ok = target.kind === 'group'
      ? await ctx.sendGroupStructured(target.group.groupId, content, originId, file.name)
      : await ctx.sendStructured(target.medic.id, content, originId, file.name, { openAsRequest: true })
    return { target, ok }
  }, [ctx, userId, clinicId, clusterName])

  const sendFileToAll = useCallback(async (file: File, targets: ContactPickerTarget[]): Promise<SendResult[]> => {
    const out: SendResult[] = []
    for (const target of targets) {
      try {
        out.push(await sendFileTo(target, file))
      } catch {
        out.push({ target, ok: false })
      }
    }
    return out
  }, [sendFileTo])

  const sendObjectToAll = useCallback(async (
    content: SharedRefContent | null,
    bundleSource: BundleSource | null,
    targets: ContactPickerTarget[],
  ): Promise<SendResult[]> => {
    if (!ctx) return targets.map(target => ({ target, ok: false }))
    const bundleOnly = !content

    let bundleContent: SharedBundleContent | null = null
    const needsBundle = bundleOnly || targets.some(isCrossCluster)
    if (needsBundle && bundleSource && userId) {
      const packed = await packBundle(
        userId,
        bundleSourceToBundle(bundleSource, clinicName ?? 'another cluster', new Date().toISOString()),
      )
      if (packed.ok) {
        bundleContent = {
          type: 'shared_bundle',
          bundleKind: packed.data.kind,
          path: packed.data.path,
          key: packed.data.key,
          ...(packed.data.store ? { store: packed.data.store } : {}),
          contentHash: packed.data.contentHash,
          label: packed.data.label,
          ...(packed.data.subLabel ? { subLabel: packed.data.subLabel } : {}),
          sourceCluster: packed.data.sourceCluster,
        }
      }
    }

    const out: SendResult[] = []
    for (const target of targets) {
      const originId = crypto.randomUUID()
      try {
        const body = bundleOnly || isCrossCluster(target) ? bundleContent : content
        if (!body || target.kind === 'entity' || target.kind === 'email') {
          out.push({ target, ok: false })
          continue
        }
        if (target.kind === 'group') {
          const ok = await ctx.sendGroupStructured(target.group.groupId, body, originId, body.label)
          out.push({ target, ok })
        } else {
          const sendOpts = isCrossCluster(target) ? { openAsRequest: true } : undefined
          const ok = await ctx.sendStructured(target.medic.id, body, originId, body.label, sendOpts)
          out.push({ target, ok })
        }
      } catch {
        out.push({ target, ok: false })
      }
    }
    return out
  }, [ctx, isCrossCluster, clinicName, userId])

  const handleSend = useCallback(async (targets: ContactPickerTarget[]) => {
    if (!payload || targets.length === 0) return
    if (payload.kind === 'file' && payload.file.size > MAX_ATTACHMENT_BYTES) {
      emitErrorToast('File too large', 'Files must be 25 MB or smaller.')
      return
    }
    setSending(true)
    const out = payload.kind === 'file'
      ? await sendFileToAll(payload.file, targets)
      : await sendObjectToAll(payload.content, payload.bundleSource, targets)
    onClose()
    const failed = out.filter(r => !r.ok)
    if (failed.length === 0) { emitCopied('Sent'); onSent?.(); return }
    const names = failed.map(r => contactTargetName(r.target)).join(', ')
    const reason = failed.find(r => r.reason)?.reason ?? 'Open a conversation with them in Messages first.'
    emitErrorToast(
      out.length === failed.length ? 'Not sent' : `Sent to ${out.length - failed.length} of ${out.length}`,
      `${names} — ${reason}`,
    )
  }, [payload, sendFileToAll, sendObjectToAll, onClose, onSent])

  const picker = useContactPicker({
    navRef,
    title: label ? `Send ${label}` : 'Send',
    multiSelect: true,
    includeSelf: true,
    selfLabel: 'Me',
    includeGroups: true,
    allowCreateGroup: true,
    hideAvatars: true,
    hideAdd: payload?.kind === 'object' && !payload.bundleSource,
    ...(isFile ? { outsideChannels: channels, allowOutsideEmail: true } : {}),
    emptyText: 'No recipients',
    headerAction: ({ targets, count }) => count > 0 && (
      <PillButton
        icon={Send}
        iconSize={18}
        accent="success"
        label={`Send to ${count}`}
        onClick={() => void handleSend(targets)}
      />
    ),
  })
  const { reset: resetPicker } = picker

  useEffect(() => {
    if (!isOpen) { setSending(false); return }
    resetPicker()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  return (
    <OverlayStack
      isOpen={isOpen && !!payload}
      onClose={onClose}
      initial={{ key: 'main' }}
      screens={picker.screens}
      navRef={navRef}
      busy={sending}
      maxWidth={360}
      previewMaxHeight="90dvh"
      desktopZIndex={desktopZIndex ?? Z.POPOVER}
      {...(zIndex !== undefined ? { zIndex } : {})}
    />
  )
}

interface PickerOptions {
  zIndex?: number
  desktopZIndex?: number
  onSent?: () => void
}

function usePayloadPicker(options?: PickerOptions) {
  const [payload, setPayload] = useState<ChatSendPayload | null>(null)
  const close = useCallback(() => setPayload(null), [])
  const picker = (
    <ChatSendPicker
      isOpen={!!payload}
      payload={payload}
      onClose={close}
      {...(options?.onSent ? { onSent: options.onSent } : {})}
      {...(options?.zIndex !== undefined ? { zIndex: options.zIndex } : {})}
      {...(options?.desktopZIndex !== undefined ? { desktopZIndex: options.desktopZIndex } : {})}
    />
  )
  return { setPayload, picker }
}

export function useSendFileToChat(options?: PickerOptions) {
  const { setPayload, picker } = usePayloadPicker(options)
  const sendFile = useCallback(
    (file: File, label: string) => setPayload({ kind: 'file', file, label }),
    [setPayload],
  )
  return { sendFile, picker }
}

export function useShareToChat(options?: PickerOptions) {
  const { setPayload, picker } = usePayloadPicker(options)
  const share = useCallback((next: SharedRefContent, source?: BundleSource | null) => {
    setPayload({ kind: 'object', content: next, bundleSource: source ?? null, label: next.label })
  }, [setPayload])
  const shareBundle = useCallback((source: BundleSource) => {
    setPayload({
      kind: 'object',
      content: null,
      bundleSource: source,
      label: source.kind === 'note-blocks' ? source.label : '',
    })
  }, [setPayload])
  return { share, shareBundle, picker }
}
