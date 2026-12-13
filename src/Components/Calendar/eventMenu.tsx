import { Pencil, Move, MessageSquare, Share2, FileText, Ban, Trash2, CircleDashed, Play, CheckCircle2 } from 'lucide-react'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import type { CalendarEvent, EventStatus } from '../../Types/CalendarTypes'

export interface EventMenuHandlers {
  onEdit?: () => void
  onMove?: () => void
  onShareToChat?: () => void
  onAddToPhoneCalendar?: () => void
  onExportConop?: () => void
  onDelete?: () => void
}

export function buildEventStatusReactions(
  event: CalendarEvent,
  onStatus?: (status: EventStatus) => void,
): ContextMenuItem[] {
  if (!onStatus) return []
  return [
    { key: 'st-pending', label: 'Pending', node: <CircleDashed size={18} className={event.status === 'pending'     ? 'text-themeblue3'  : 'text-tertiary'} />, onAction: () => onStatus('pending') },
    { key: 'st-active',  label: 'Active',  node: <Play         size={18} className={event.status === 'in_progress' ? 'text-themeblue1'  : 'text-tertiary'} />, onAction: () => onStatus('in_progress') },
    { key: 'st-done',    label: 'Done',    node: <CheckCircle2 size={18} className={event.status === 'completed'   ? 'text-themegreen'  : 'text-tertiary'} />, onAction: () => onStatus('completed') },
    { key: 'st-cancel',  label: 'Cancel',  node: <Ban          size={18} className={event.status === 'cancelled'   ? 'text-themeredred' : 'text-tertiary'} />, onAction: () => onStatus('cancelled') },
  ]
}

export function buildEventMenuItems(h: EventMenuHandlers): ContextMenuItem[] {
  const items: ContextMenuItem[] = []
  if (h.onEdit)              items.push({ key: 'edit',        label: 'Edit',                  icon: Pencil,        onAction: h.onEdit })
  if (h.onMove)              items.push({ key: 'move',        label: 'Move',                  icon: Move,          onAction: h.onMove })
  if (h.onShareToChat)       items.push({ key: 'share-chat',  label: 'Share to chat',         icon: MessageSquare, onAction: h.onShareToChat })
  if (h.onAddToPhoneCalendar) items.push({ key: 'share-cal',  label: 'Add to phone calendar', icon: Share2,        onAction: h.onAddToPhoneCalendar })
  if (h.onExportConop)       items.push({ key: 'conop',       label: 'CONOP PDF',             icon: FileText,      onAction: h.onExportConop })
  if (h.onDelete)            items.push({ key: 'delete',      label: 'Delete',                icon: Trash2,        destructive: true, onAction: h.onDelete })
  return items
}
