import { useMemo, useCallback, useState } from 'react'
import { Mail, Check, X, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../Hooks/useAuth'
import { useCalendarWrite } from '../../Hooks/useCalendarWrite'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useMessagingStore } from '../../stores/useMessagingStore'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { intakeAction } from '../../lib/eventIntakeService'
import { deleteMessagesByOriginId as deleteMessagesByOriginIdFromDb } from '../../lib/signal/messageStore'
import { formatSignature } from '../../Utilities/NoteFormatter'
import { buildMailtoHref } from '../../lib/mailto'
import { createLogger } from '../../Utilities/Logger'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import type { IntakeRequestContent } from '../../lib/signal/messageContent'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import { serverNowIso } from '../../lib/serverClock'

const logger = createLogger('IntakeRequestCard')

interface IntakeRequestCardProps {
  message: DecryptedSignalMessage
  content: IntakeRequestContent
  isOwn: boolean
  avatar?: React.ReactNode
  senderName?: string
  actionable?: boolean
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function formatWindow(startIso: string, endIso: string): string {
  const start = new Date(startIso)
  const end = new Date(endIso)
  const sameDay =
    start.getFullYear() === end.getFullYear()
    && start.getMonth() === end.getMonth()
    && start.getDate() === end.getDate()
  const dateStr = start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  const startTime = start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const endTime = end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `${dateStr}, ${startTime}–${endTime}`
  return `${dateStr} ${startTime} → ${end.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${endTime}`
}

export function IntakeRequestCard({ message, content, isOwn, avatar, senderName, actionable = true }: IntakeRequestCardProps) {
  const { user, profile, clinicId } = useAuth()
  const { writeEvent } = useCalendarWrite()
  const messages = useMessagesContext()
  const [confirmDecline, setConfirmDecline] = useState(false)
  const [busy, setBusy] = useState(false)

  const groupId = message.groupId ?? null

  const stripLocal = useCallback((originIds: string[]) => {
    if (originIds.length === 0) return
    useMessagingStore.getState().removeMessagesByOriginIds(originIds)
    deleteMessagesByOriginIdFromDb(originIds, serverNowIso()).catch(() => {})
  }, [])

  const emailHref = useMemo(() => {
    const subject = '[event request] -  Medical Operations Web Application'
    const summary =
      `From: ${content.requester_name}${content.requester_org ? ` — ${content.requester_org}` : ''}\n`
      + `Email: ${content.requester_email}\n`
      + `Window: ${formatWindow(content.requested_start, content.requested_end)}\n`
      + `Title: ${content.title}`
    const signature = profile ? formatSignature(profile) : ''
    const body = `Team member,\n\n${summary}\n\n${signature}`
    return buildMailtoHref({ to: content.requester_email, subject, body })
  }, [content, profile])

  const onApprove = useCallback(async () => {
    if (!user || !clinicId || !groupId || !messages) return
    setBusy(true)
    try {
      const now = serverNowIso()
      const newEvent: CalendarEvent = {
        id: crypto.randomUUID(),
        clinic_id: clinicId,
        title: `${content.requester_name} — ${content.title}`,
        description: content.requester_org
          ? `Outside intake from ${content.requester_org} (${content.requester_email})`
          : `Outside intake — ${content.requester_email}`,
        category: 'appointment',
        status: 'pending',
        start_time: content.requested_start,
        end_time: content.requested_end,
        all_day: false,
        location: null,
        opord_notes: null,
        uniform: null,
        report_time: null,
        assigned_to: [],
        property_item_ids: [],
        created_by: user.id,
        created_at: now,
        updated_at: now,
        intake_id: content.intake_id,
      }
      await writeEvent(newEvent)
      await messages.sendGroupMessage(groupId, `${content.title} accepted`)
      const res = await intakeAction(content.intake_id, 'accepted', newEvent.id)
      if (!res.ok) {
        logger.warn('intake_action accepted failed:', res.error)
      }
      stripLocal(message.originId ? [message.originId] : [])
    } catch (e) {
      logger.warn('approve failed:', e instanceof Error ? e.message : e)
    } finally {
      setBusy(false)
    }
  }, [user, clinicId, content, writeEvent, messages, groupId, stripLocal, message.originId])

  const onDeclineConfirm = useCallback(async () => {
    if (!groupId || !messages) {
      setConfirmDecline(false)
      return
    }
    setBusy(true)
    try {
      await messages.sendGroupMessage(groupId, `${content.title} declined`)
      const res = await intakeAction(content.intake_id, 'declined')
      if (!res.ok) {
        logger.warn('intake_action declined failed:', res.error)
      }
      stripLocal(message.originId ? [message.originId] : [])
    } catch (e) {
      logger.warn('decline failed:', e instanceof Error ? e.message : e)
    } finally {
      setBusy(false)
      setConfirmDecline(false)
    }
  }, [content, groupId, messages, stripLocal, message.originId])

  const windowLabel = useMemo(
    () => formatWindow(content.requested_start, content.requested_end),
    [content.requested_start, content.requested_end],
  )

  const labelCx = isOwn ? 'text-white/60' : 'text-primary/50'
  const linkCx = isOwn ? 'underline text-white' : 'underline text-primary'
  const timeCx = isOwn ? 'text-white/60' : 'text-tertiary'
  const badgeCx = isOwn ? 'text-white/70 bg-white/10' : 'text-themeyellow bg-themeyellow/10'

  return (
    <>
      <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} items-end px-1 mb-1.5`} data-message-id={message.id}>
        {!isOwn && avatar && (
          <div className="shrink-0 mb-0.5 mr-1.5">{avatar}</div>
        )}

        <div className="relative max-w-[75%]">
          <div
            className={`rounded-2xl px-3.5 py-2
                       ${isOwn ? 'bg-themeblue3 text-white rounded-br-md' : 'bg-themewhite2 text-primary rounded-bl-md'}`}
          >
            {senderName && !isOwn && (
              <p className="text-[9pt] font-semibold text-themeblue2 mb-0.5">{senderName}</p>
            )}

            <div className="flex items-center justify-between gap-2 mb-1">
              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8pt] font-semibold tracking-wide uppercase ${badgeCx}`}>
                <ShieldAlert size={10} />
                External · Unverified
              </span>
              {actionable && (
                <SectionMenu
                  compact
                  onColor={isOwn}
                  label="Request actions"
                  items={[
                    { key: 'email', label: 'Email requester', icon: Mail, href: busy ? undefined : emailHref, disabled: busy },
                    { key: 'approve', label: 'Approve and create event', icon: Check, onAction: onApprove, disabled: busy, variant: 'success' },
                    { key: 'decline', label: 'Decline and remove request', icon: X, onAction: () => setConfirmDecline(true), disabled: busy, destructive: true },
                  ]}
                />
              )}
            </div>

            <div className="space-y-1 text-[10pt]">
              <div>
                <span className={labelCx}>From:</span>{' '}
                {content.requester_name}
                {content.requester_org ? ` — ${content.requester_org}` : ''}
              </div>
              <div>
                <span className={labelCx}>Email:</span>{' '}
                <a className={linkCx} href={`mailto:${content.requester_email}`}>
                  {content.requester_email}
                </a>
              </div>
              <div>
                <span className={labelCx}>Window:</span> {windowLabel}
              </div>
              <div>
                <span className={labelCx}>Title:</span> {content.title}
              </div>
            </div>

            <div className={`flex items-center gap-1 mt-0.5 ${timeCx}`}>
              <p className="text-[9pt]">{formatTime(message.createdAt)}</p>
            </div>
          </div>

        </div>
      </div>

      {actionable && (
        <ConfirmDialog
          visible={confirmDecline}
          title="Decline this event request?"
          subtitle="Decline and remove this request? The requester won't be notified automatically — use Email first if you want to respond."
          confirmLabel="Decline"
          cancelLabel="Cancel"
          variant="danger"
          processing={busy}
          onConfirm={onDeclineConfirm}
          onCancel={() => setConfirmDecline(false)}
        />
      )}
    </>
  )
}
