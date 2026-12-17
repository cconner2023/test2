import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { SectionHeader } from '@/Components/primitives/Section'
import { DatePickerInput, TextArea } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { Check, ClipboardCheck, Pencil, Trash2, X } from 'lucide-react'
import { getEvaluableTaskData } from '../../../Utilities/algorithmCompetency'
import { formatMedicName, type TaskRecord } from './supervisorHelpers'

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={`flex items-start gap-3 ${INSET} py-2.5 border-t border-tertiary/8 first:border-t-0`}>
      <span className="text-[9pt] text-tertiary shrink-0 w-24">{label}</span>
      <span className="text-[10pt] text-primary min-w-0 flex-1 break-words">{value}</span>
    </div>
  )
}

interface RecordDetailProps {
  record: TaskRecord
  resolveName: (id: string | null) => string
  onReEvaluate?: (record: TaskRecord) => void
  onSaveAssignment?: (record: TaskRecord, dueDate: string, notes: string) => void
  onDelete: (record: TaskRecord) => void
  onHeaderActions?: (node: ReactNode | null) => void
}

export function RecordDetail({
  record,
  resolveName,
  onReEvaluate,
  onSaveAssignment,
  onDelete,
  onHeaderActions,
}: RecordDetailProps) {
  const { completion: c, soldier } = record
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [dueDate, setDueDate] = useState(c.dueDate ?? '')
  const [notes, setNotes] = useState(c.supervisorNotes ?? '')

  const isAssignment = c.completionType === 'assignment'
  const editable = isAssignment && !!onSaveAssignment
  const dirty = editing && !!dueDate && (dueDate !== (c.dueDate ?? '') || notes !== (c.supervisorNotes ?? ''))

  const taskData = getEvaluableTaskData(c.trainingItemId)
  const gradedSet = taskData?.gradedSteps ? new Set(taskData.gradedSteps) : null
  const measures = c.completionType === 'test' && c.stepResults
    ? (gradedSet ? c.stepResults.filter(sr => gradedSet.has(sr.stepNumber)) : c.stepResults)
    : []

  const measureText = useMemo(() => {
    const map = new Map<string, string>()
    for (const step of taskData?.performanceSteps ?? []) map.set(step.number, step.text)
    return map
  }, [taskData])

  const typeLabel = isAssignment ? 'Assignment' : c.completionType === 'test' ? 'Evaluation' : 'Read'

  const headerActions = useMemo(() => {
    const items: ContextMenuItem[] = []
    if (editable) {
      items.push(editing
        ? { key: 'cancel-edit', label: 'Cancel edit', icon: X, onAction: () => setEditing(false) }
        : { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => setEditing(true) })
    }
    if (onReEvaluate) {
      items.push({
        key: 're-evaluate',
        label: 'Re-evaluate',
        icon: ClipboardCheck,
        onAction: () => onReEvaluate(record),
      })
    }
    items.push({
      key: 'delete',
      label: 'Delete record',
      icon: Trash2,
      destructive: true,
      onAction: () => setConfirmOpen(true),
    })
    return (
      <>
        {editing && dirty && (
          <PillButton
            icon={Check}
            iconSize={18}
            accent="success"
            onClick={() => onSaveAssignment?.(record, dueDate, notes)}
            label="Save assignment"
          />
        )}
        <OverlayHeaderMenu items={items} />
      </>
    )
  }, [editable, editing, onReEvaluate, record, dirty, dueDate, notes, onSaveAssignment])

  useEffect(() => {
    onHeaderActions?.(headerActions)
    return () => onHeaderActions?.(null)
  }, [headerActions, onHeaderActions])

  return (
    <div className="py-4">
      <div>
        <div className={INSET}><SectionHeader>{typeLabel}</SectionHeader></div>
        <div>
          <Fact label="Soldier" value={formatMedicName(soldier)} />
          <Fact label="Item ID" value={c.trainingItemId} />
          {c.completionType === 'test' && (
            <Fact label="Result" value={c.result === 'NO_GO' ? 'NO GO' : 'GO'} />
          )}
          {c.completionType !== 'read' && (
            <Fact label="Recorded by" value={resolveName(c.supervisorId)} />
          )}
          <Fact
            label={isAssignment ? 'Assigned' : 'Recorded'}
            value={fmtDateTime(c.updatedAt)}
          />
          {isAssignment && c.completedAt && (
            <Fact label="Completed" value={fmtDateTime(c.completedAt)} />
          )}
        </div>
      </div>

      {measures.length > 0 && (
        <div className="mt-4">
          <div className={INSET}><SectionHeader>Measures</SectionHeader></div>
          <div className={`${INSET} py-2`}>
            {measures.map(sr => {
              const text = measureText.get(sr.stepNumber)
              return (
                <div key={sr.stepNumber} className="flex items-start gap-2 py-1.5">
                  <span className="text-[9pt] text-tertiary font-mono w-6 shrink-0 mt-0.5">
                    {sr.stepNumber}
                  </span>
                  {text
                    ? <p className="text-[10pt] text-primary flex-1 min-w-0">{text}</p>
                    : <span className="flex-1" />}
                  {sr.result === 'GO' ? (
                    <span className="px-2 py-0.5 rounded text-[9pt] font-bold bg-themegreen/15 text-themegreen shrink-0">GO</span>
                  ) : sr.result === 'NO_GO' ? (
                    <span className="px-2 py-0.5 rounded text-[9pt] font-bold bg-themeredred/15 text-themeredred shrink-0">NO GO</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[9pt] bg-tertiary/10 text-tertiary shrink-0">--</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {editing ? (
        <div className="mt-4">
          <div className={INSET}><SectionHeader>Edit</SectionHeader></div>
          <div>
            <DatePickerInput value={dueDate} onChange={setDueDate} placeholder="Due date" />
            <TextArea label="Notes" value={notes} onChange={setNotes} rows={3} />
          </div>
        </div>
      ) : c.supervisorNotes ? (
        <div className="mt-4">
          <div className={INSET}><SectionHeader>Notes</SectionHeader></div>
          <div className={`${INSET} py-3`}>
            <p className="text-[10pt] text-primary whitespace-pre-wrap">{c.supervisorNotes}</p>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        visible={confirmOpen}
        title="Delete this record?"
        subtitle={
          c.completionType === 'test'
            ? "The grade is voided and its events are purged. The soldier's coverage falls back to whatever else is on file."
            : 'The record is voided and its events are purged.'
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => { setConfirmOpen(false); onDelete(record) }}
        onCancel={() => setConfirmOpen(false)}
        zIndex={1300}
      />
    </div>
  )
}
