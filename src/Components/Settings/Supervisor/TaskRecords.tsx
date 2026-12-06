import { BookOpen, Check, ClipboardList, Info, MoreHorizontal } from 'lucide-react'
import { ListGroupLabel } from '@/Components/primitives/Section'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { useIsMobile } from '@/Hooks/useIsMobile'
import { formatMedicName, recordItemLabel, type TaskRecord } from './supervisorHelpers'

const TYPE_LABEL = {
  read: 'Read',
  test: 'Evaluated',
  assignment: 'Assigned',
} as const

function fmtDtg(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0')
  const month = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
  return `${day}${month}${String(d.getFullYear() % 100).padStart(2, '0')}`
}

function fmtDueDtg(due: string): string {
  return fmtDtg(new Date(`${due}T00:00:00`))
}

interface TaskRecordsProps {
  records: TaskRecord[]
  onOpen: (record: TaskRecord) => void
  onOpenMenu?: (record: TaskRecord, anchor: DOMRect) => void
  error?: string | null
  hideSoldier?: boolean
  emptyLabel?: string
}

export function TaskRecords({ records, onOpen, onOpenMenu, error, hideSoldier, emptyLabel }: TaskRecordsProps) {
  const isMobile = useIsMobile()

  if (records.length === 0 && !emptyLabel && !error) return null

  return (
    <div>
      <ListGroupLabel>Records</ListGroupLabel>
      {error && <div className="px-4 pb-2"><ErrorPill>{error}</ErrorPill></div>}
      <div>
        {records.length === 0 ? (
          emptyLabel ? (
            <p className="px-4 py-4 text-[10pt] text-tertiary">{emptyLabel}</p>
          ) : null
        ) : (
          records.map(({ completion: c, soldier }) => {
            const type = c.completionType as keyof typeof TYPE_LABEL
            const open = type === 'assignment' && !c.completedAt
            const overdue = open && !!c.dueDate && new Date(`${c.dueDate}T00:00:00`) < new Date()
            const noGo = type === 'test' && c.result === 'NO_GO'
            const alert = noGo || overdue

            const Icon = type === 'test' ? (noGo ? Info : Check) : type === 'read' ? BookOpen : ClipboardList

            const detail = [
              hideSoldier ? null : formatMedicName(soldier),
              TYPE_LABEL[type],
              open && c.dueDate ? `${overdue ? 'Overdue' : 'Due'} ${fmtDueDtg(c.dueDate)}` : null,
            ].filter(Boolean).join(' · ')

            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                data-record-row
                onClick={() => onOpen({ completion: c, soldier })}
                onKeyDown={(e) => { if (e.key === 'Enter') onOpen({ completion: c, soldier }) }}
                className="group w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer
                           border-t border-tertiary/8 first:border-t-0 transition-colors hover:bg-themeblue2/5"
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  alert ? 'bg-themeredred/10' : type === 'test' ? 'bg-themegreen/10' : 'bg-themeblue3/10'
                }`}>
                  <Icon
                    size={14}
                    className={alert ? 'text-themeredred' : type === 'test' ? 'text-themegreen' : 'text-themeblue2'}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-[10pt] font-medium text-primary truncate">
                    {recordItemLabel(c.trainingItemId)}
                    <span className="text-tertiary font-normal tabular-nums"> · {fmtDtg(new Date(c.updatedAt))}</span>
                  </p>
                  <p className="text-[9pt] text-tertiary truncate">{detail}</p>
                </div>

                {onOpenMenu && (
                  <button
                    type="button"
                    aria-label="Record actions"
                    onClick={(e) => {
                      e.stopPropagation()
                      const row = (e.currentTarget as HTMLElement).closest('[data-record-row]') as HTMLElement | null
                      onOpenMenu({ completion: c, soldier }, (row ?? e.currentTarget).getBoundingClientRect())
                    }}
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-tertiary
                                hover:text-primary active:scale-95 transition-all ${
                      isMobile ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
