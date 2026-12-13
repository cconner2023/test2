import { forwardRef, useImperativeHandle, useState } from 'react'
import { Trash2, Pencil, type LucideIcon } from 'lucide-react'
import { RecordReviewBody, RecordPreview } from './RecordPreview'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { usePropertyStore } from '../../stores/usePropertyStore'
import type { AuditEvent } from '../../lib/auditTypes'

export interface PropertyRecordDetailHandle {
  openMenu: (anchor: DOMRect) => void
}

export interface SelectedRecord {
  event: AuditEvent
  title: string
  label: string
  Icon: LucideIcon
  tint: string
  detail: string
}

interface PropertyRecordDetailProps {
  record: SelectedRecord
  onDeleted: () => void
  onEdited?: () => void
  containerRef?: React.RefObject<HTMLElement | null>
}

export const PropertyRecordDetail = forwardRef<PropertyRecordDetailHandle, PropertyRecordDetailProps>(
  function PropertyRecordDetail({ record, onDeleted, onEdited, containerRef }, ref) {
    const deletePmcsEntry = usePropertyStore((s) => s.deletePmcsEntry)
    const [menuAnchor, setMenuAnchor] = useState<{ rect: DOMRect } | null>(null)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [editOpen, setEditOpen] = useState(false)
    const [busy, setBusy] = useState(false)
    useImperativeHandle(ref, () => ({
      openMenu: (anchor: DOMRect) => setMenuAnchor({ rect: anchor }),
    }), [])

    const { event, label, Icon, tint, detail } = record

    const confirmDelete = async () => {
      if (busy) return
      setBusy(true)
      await deletePmcsEntry(event.id)
      setBusy(false)
      onDeleted()
    }

    const menuItems: ContextMenuItem[] = [
      { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => setEditOpen(true) },
      { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => setConfirmOpen(true) },
    ]

    return (
      <div className="flex flex-col h-full pb-3 overflow-y-auto">
        <RecordReviewBody event={event} />

        <RecordPreview
          event={editOpen ? event : null}
          onClose={() => { setEditOpen(false); onEdited?.() }}
          initialAction="edit"
          label={label}
          detail={detail}
          Icon={Icon}
          tint={tint}
          containerRef={containerRef}
        />

        {menuAnchor && (
          <AnchoredMenu
            isOpen
            anchorRect={menuAnchor.rect}
            onClose={() => setMenuAnchor(null)}
            layout="list"
            align="left"
            items={menuItems}
          />
        )}

        <ConfirmDialog
          visible={confirmOpen}
          title="Delete this record?"
          subtitle="This can't be undone."
          confirmLabel="Delete"
          variant="danger"
          processing={busy}
          zIndex={1500}
          onConfirm={confirmDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    )
  },
)
