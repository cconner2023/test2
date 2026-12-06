import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Send, X } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import type { StackNav, StackScreen } from '@/Components/stackNav'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { HudLoader } from '@/Components/primitives/HudLoader'
import { useAuthStore } from '../../stores/useAuthStore'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useContactPicker, contactTargetId, contactTargetName, type ContactPickerTarget } from './useContactPicker'
import { getAllOutsideEntityChannels, type OutsideEntityChannel } from '../../lib/outsideEntityChannelStore'
import { createOutboundOutsideEntity, sendOutsideEntityAttachment } from '../../lib/outsideEntityService'
import { fileOutsideEntityMessage, fileOutsideEntityAnchor } from '../../lib/outsideEntityThread'
import { uploadEncryptedAttachment, attachmentFailureMessage, MAX_ATTACHMENT_BYTES } from '../../lib/signal/attachmentService'
import { emitErrorToast } from '../../lib/errorFeedback'
import type { FileContent } from '../../lib/signal/messageContent'

export interface SendFilePayload {
  file: File
  label: string
}

interface SendFileToChatPickerProps {
  isOpen: boolean
  payload: SendFilePayload | null
  onClose: () => void
  zIndex?: number
}

type Phase = 'pick' | 'sending' | 'done'

interface SendResult {
  target: ContactPickerTarget
  ok: boolean
  reason?: string
}

export function SendFileToChatPicker({ isOpen, payload, onClose, zIndex }: SendFileToChatPickerProps) {
  const ctx = useMessagesContext()
  const userId = useAuthStore(s => s.user?.id ?? null)
  const clinicId = useAuthStore(s => s.clinicId)
  const clusterName = ((useAuthStore(s => s.profile.clinicName) ?? '').trim()) || 'Medical section'

  const [phase, setPhase] = useState<Phase>('pick')
  const [results, setResults] = useState<SendResult[]>([])
  const [channels, setChannels] = useState<OutsideEntityChannel[]>([])

  const navRef = useRef<StackNav | null>(null)

  useEffect(() => {
    if (!isOpen) return
    let live = true
    void getAllOutsideEntityChannels().then(rows => { if (live) setChannels(rows) })
    return () => { live = false }
  }, [isOpen])

  const sendOne = useCallback(async (target: ContactPickerTarget, file: File): Promise<SendResult> => {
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

  const handleSend = useCallback(async (targets: ContactPickerTarget[]) => {
    const file = payload?.file
    if (!file || targets.length === 0) return
    if (file.size > MAX_ATTACHMENT_BYTES) {
      emitErrorToast('File too large', 'Files must be 25 MB or smaller.')
      return
    }
    setPhase('sending')
    const out: SendResult[] = []
    for (const target of targets) {
      try {
        out.push(await sendOne(target, file))
      } catch {
        out.push({ target, ok: false })
      }
    }
    setResults(out)
    setPhase('done')
  }, [payload, sendOne])

  const picker = useContactPicker({
    navRef,
    title: `Send ${payload?.label ?? ''}`.trim(),
    multiSelect: true,
    includeGroups: true,
    outsideChannels: channels,
    allowOutsideEmail: true,
    emptyText: 'No recipients',
  })
  const { selectedTargets, selectedCount, reset: resetPicker } = picker

  useEffect(() => {
    if (!isOpen) return
    setPhase('pick')
    setResults([])
    resetPicker()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const sendingView = (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-12">
      <HudLoader size={96} />
      <div className="hud-breathe text-[10pt] tracking-[0.2em] text-themeblue2/80 font-semibold uppercase">
        Sending to {selectedCount} {selectedCount === 1 ? 'recipient' : 'recipients'}…
      </div>
    </div>
  )

  const doneView = (() => {
    const succeeded = results.filter(r => r.ok)
    const failed = results.filter(r => !r.ok)
    return (
      <div className="px-4 py-4 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-themegreen/15 flex items-center justify-center shrink-0">
            <Check size={20} className="text-themegreen" />
          </div>
          <div className="min-w-0">
            <p className="text-[11pt] font-medium text-primary">
              Sent to {succeeded.length} {succeeded.length === 1 ? 'recipient' : 'recipients'}
            </p>
            <p className="text-[9pt] text-tertiary truncate">{payload?.label}</p>
          </div>
        </div>

        {succeeded.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {succeeded.map(r => (
              <div key={contactTargetId(r.target)} className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-themewhite2">
                <span className="text-[10pt] text-primary truncate max-w-[180px]">{contactTargetName(r.target)}</span>
              </div>
            ))}
          </div>
        )}

        {failed.length > 0 && (
          <div className="rounded-xl border border-themeredred/20 bg-themeredred/5 px-3 py-2.5">
            <p className="text-[10pt] font-medium text-themeredred mb-1">
              Couldn't send to {failed.length} {failed.length === 1 ? 'recipient' : 'recipients'}
            </p>
            {failed.find(r => r.reason)?.reason && (
              <p className="text-[9pt] text-tertiary">{failed.find(r => r.reason)?.reason}</p>
            )}
            <ul className="mt-2 space-y-0.5">
              {failed.map(r => (
                <li key={contactTargetId(r.target)} className="text-[10pt] text-primary truncate">{contactTargetName(r.target)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  })()

  const phaseScreen: StackScreen = {
    title: phase === 'done' ? 'Sent' : 'Sending',
    ...(phase === 'done'
      ? {
          rightFooter: (
            <FooterPill side="right">
              <ActionButton icon={X} label="Done" onClick={onClose} />
            </FooterPill>
          ),
        }
      : {}),
    render: () => (phase === 'sending' ? sendingView : doneView),
  }

  const pickScreen: StackScreen = {
    ...picker.screens.main,
    ...(selectedCount > 0
      ? {
          rightFooter: (
            <FooterPill side="right">
              <ActionButton
                icon={Send}
                label={`Send to ${selectedCount}`}
                onClick={() => void handleSend(selectedTargets)}
              />
            </FooterPill>
          ),
        }
      : {}),
  }

  return (
    <OverlayStack
      isOpen={isOpen && !!payload}
      onClose={onClose}
      initial={{ key: 'main' }}
      screens={{ ...picker.screens, main: phase === 'pick' ? pickScreen : phaseScreen }}
      navRef={navRef}
      maxWidth={360}
      previewMaxHeight="55dvh"
      {...(zIndex !== undefined ? { zIndex } : {})}
    />
  )
}

export function useSendFileToChat(options?: { zIndex?: number }) {
  const [payload, setPayload] = useState<SendFilePayload | null>(null)
  const sendFile = useCallback((file: File, label: string) => setPayload({ file, label }), [])
  const close = useCallback(() => setPayload(null), [])
  const picker = (
    <SendFileToChatPicker isOpen={!!payload} payload={payload} onClose={close} zIndex={options?.zIndex} />
  )
  return { sendFile, picker }
}
