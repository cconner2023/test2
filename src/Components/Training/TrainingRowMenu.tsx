import { ChevronRight, ClipboardCheck, Trash2 } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { isEvaluableTaskId } from '../../Utilities/algorithmCompetency'
import type { TaskRecord } from '../Settings/Supervisor/supervisorHelpers'

export interface RowMenuState {
  record: TaskRecord
  rect: DOMRect
  open: (record: TaskRecord) => void
}

export interface TrainingRowMenuProps {
  menu: RowMenuState | null
  confirmRecord: TaskRecord | null
  onCloseMenu: () => void
  onReEvaluate: (record: TaskRecord) => void
  onRequestDelete: (record: TaskRecord) => void
  onConfirmDelete: (record: TaskRecord) => void
  onCancelDelete: () => void
}

export function TrainingRowMenu({
  menu,
  confirmRecord,
  onCloseMenu,
  onReEvaluate,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: TrainingRowMenuProps) {
  let items: ContextMenuItem[] = []
  if (menu) {
    const c = menu.record.completion
    const reWalkable = c.completionType === 'test' && isEvaluableTaskId(c.trainingItemId)
    items = [{ key: 'open', label: 'Open record', icon: ChevronRight, onAction: () => menu.open(menu.record) }]
    if (reWalkable) {
      items.push({ key: 're-evaluate', label: 'Re-evaluate', icon: ClipboardCheck, onAction: () => onReEvaluate(menu.record) })
    }
    items.push({
      key: 'delete',
      label: 'Delete record',
      icon: Trash2,
      destructive: true,
      onAction: () => onRequestDelete(menu.record),
    })
  }

  return (
    <>
      {menu && (
        <AnchoredMenu
          isOpen
          anchorRect={menu.rect}
          layout="list"
          align="right"
          items={items}
          onClose={onCloseMenu}
        />
      )}
      <ConfirmDialog
        visible={!!confirmRecord}
        title="Delete this record?"
        subtitle={
          confirmRecord?.completion.completionType === 'test'
            ? "The grade is voided and its events are purged. The soldier's coverage falls back to whatever else is on file."
            : 'The record is voided and its events are purged.'
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => { if (confirmRecord) onConfirmDelete(confirmRecord) }}
        onCancel={onCancelDelete}
        zIndex={1300}
      />
    </>
  )
}
