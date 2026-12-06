import { FileText } from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { useRowDensity, ROW_META, CARD_EMPTY } from '@/Components/primitives/rowDensity'
import { formatShortDate } from '../../Utilities/dates'
import { auditRow, type AuditPresentContext } from './auditPresent'

export function AuditHistoryList({
  events,
  loading,
  emptyText = 'No history yet',
  onPick,
  ctx,
}: {
  events: AuditEvent[]
  loading?: boolean
  emptyText?: string
  onPick: (e: AuditEvent) => void
  ctx?: AuditPresentContext
}) {
  const row = useRowDensity()

  if (loading && events.length === 0) return <SkeletonRows count={3} />
  if (events.length === 0) return <p className={`${CARD_EMPTY} ${row.pad}`}>{emptyText}</p>

  return (
    <div className="divide-y divide-primary/5">
      {events.map((e) => {
        const r = auditRow(e, ctx)
        const meta = [r.detail, formatShortDate(e.occurredAt)].filter(Boolean).join(' · ')
        return (
          <ListItemRow
            key={e.id}
            onClick={() => onPick(e)}
            className={`${row.pad} ${row.press} hover:bg-secondary/5 transition-colors`}
            left={
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${r.tint}`}>
                <r.Icon size={14} />
              </div>
            }
            center={
              <>
                <p className={`${row.label} font-medium truncate ${r.alert ? 'text-themered' : 'text-primary'}`}>
                  {r.label}
                </p>
                <p className={`${ROW_META} truncate`}>{meta}</p>
              </>
            }
            right={r.doc ? <FileText size={14} className="text-themeblue2 shrink-0" /> : undefined}
          />
        )
      })}
    </div>
  )
}
