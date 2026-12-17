import { useEffect, useState, type ReactNode } from 'react'
import { Star, Trash2, Mail, MessageCircle } from 'lucide-react'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { HeaderPill } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { CardLabel } from '@/Components/primitives/Section'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { deleteFeedback, type FeedbackRow } from '../../lib/feedbackService'
import { downloadDecryptedFeedbackImage } from '../../lib/feedbackAttachmentService'
import { buildMailtoHref } from '../../lib/mailto'
import { invalidate } from '../../stores/useInvalidationStore'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { useConfirmAction } from '../../Hooks/useConfirmAction'

interface FeedbackDetailProps {
  feedback: FeedbackRow
  onClose: () => void
  onOpenConversation?: (peerId: string) => void
  onHeaderActions: (node: ReactNode | null) => void
}

export function FeedbackDetail({ feedback, onClose, onOpenConversation, onHeaderActions }: FeedbackDetailProps) {
  const { users } = useAdminLists()
  const email = users.find(u => u.id === feedback.user_id)?.email ?? null
  const canMessage = !!useMessagesContext()
  const [images, setImages] = useState<{ urls: string[]; failed: number }>({ urls: [], failed: 0 })
  const { request, dialog } = useConfirmAction<FeedbackRow>({
    title: () => 'Delete this feedback?',
    subtitle: 'Permanent.',
    confirmLabel: 'Delete',
    run: f => deleteFeedback(f.id, f.attachments),
    onDone: () => {
      invalidate('requests')
      onClose()
    },
  })

  useEffect(() => {
    let cancelled = false
    const urls: string[] = []
    let failed = 0
    setImages({ urls: [], failed: 0 })
    void (async () => {
      for (const a of feedback.attachments ?? []) {
        const res = await downloadDecryptedFeedbackImage(a.path, a.key)
        if (cancelled) return
        if (res.ok) urls.push(URL.createObjectURL(res.data))
        else failed++
        setImages({ urls: [...urls], failed })
      }
    })()
    return () => {
      cancelled = true
      urls.forEach(u => URL.revokeObjectURL(u))
    }
  }, [feedback.attachments])

  useEffect(() => {
    const items: ContextMenuItem[] = []
    const userId = feedback.user_id
    if (email) {
      items.push({
        key: 'email',
        label: 'Email',
        icon: Mail,
        href: buildMailtoHref({ to: email, subject: '[feedback] -  Medical Operations Web Application', body: `${feedback.display_name || ''},\n\nThanks for the feedback.\n\n` }),
      })
    }
    if (canMessage && userId && onOpenConversation) {
      items.push({ key: 'message', label: 'Message user', icon: MessageCircle, onAction: () => onOpenConversation(userId) })
    }
    items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => request(feedback) })
    onHeaderActions(<HeaderPill><OverlayHeaderMenu items={items} /></HeaderPill>)
    return () => onHeaderActions(null)
  }, [email, canMessage, feedback, onOpenConversation, request, onHeaderActions])

  const answers: [string, string | null | undefined][] = [
    ['Most useful', feedback.most_useful_feature],
    ['Desired feature', feedback.desired_feature],
    ['Needs improvement', feedback.needs_improvement],
    ['Comments', feedback.comments],
  ]

  return (
    <div className="py-3 space-y-3">
      <p className="text-sm font-medium text-primary">{feedback.display_name || 'Anonymous'}</p>

      {feedback.rating != null && (
        <div className="flex items-center gap-1">
          {Array.from({ length: 5 }, (_, i) => (
            <Star key={i} size={16} className={i < feedback.rating! ? 'text-themeblue2 fill-themeblue2' : 'text-themeblue2/20'} />
          ))}
        </div>
      )}

      {answers.map(([label, text]) => text && (
        <CardLabel key={label} label={label}>
          <p className="text-[10pt] text-primary whitespace-pre-wrap">{text}</p>
        </CardLabel>
      ))}

      {images.urls.length > 0 && (
        <CardLabel label="Attachments">
          <div className="mt-1 flex flex-wrap gap-2">
            {images.urls.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" className="block">
                <img src={url} alt={`Attachment ${i + 1}`} className="w-20 h-20 rounded-lg object-cover border border-tertiary/15" />
              </a>
            ))}
          </div>
        </CardLabel>
      )}
      {images.failed > 0 && <ErrorDisplay type="warning" message={`${images.failed} attachment(s) did not load.`} />}

      <p className="text-[10pt] text-tertiary">Submitted: {new Date(feedback.created_at).toLocaleString()}</p>
      {dialog}
    </div>
  )
}
