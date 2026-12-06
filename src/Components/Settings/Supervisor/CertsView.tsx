import { ChevronRight, BadgeCheck, Plus } from 'lucide-react'
import { FillBar } from '@/Components/primitives/FillBar'
import { TreeRow } from '@/Components/primitives/TreeRow'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { formatMedicName, type CertHolder, type CertTitleRow } from './supervisorHelpers'
import { formatCertDate, statusLabel } from '../../Certifications/certHelpers'

interface CertsViewProps {
  rows: CertTitleRow[]
  holders: CertHolder[]
  title?: string | null
  onSelectTitle?: (row: CertTitleRow) => void
  onOpenCert?: (holder: CertHolder) => void
  onAddCert?: () => void
}

export function CertsView({
  rows,
  holders,
  title = null,
  onSelectTitle,
  onOpenCert,
  onAddCert,
}: CertsViewProps) {
  if (title) {
    return (
      <div>
        {holders.map(({ soldier, cert, status }) => {
          const s = statusLabel(status)
          return (
            <button
              key={cert.id}
              onClick={() => onOpenCert?.({ soldier, cert, status })}
              disabled={!onOpenCert}
              className="w-full flex items-center gap-3 px-4 py-3 text-left transition-all
                hover:bg-themeblue2/5 active:scale-95 disabled:active:scale-100
                border-t border-tertiary/8 first:border-t-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm text-primary truncate">{formatMedicName(soldier)}</p>
                <p className="text-[9pt] text-tertiary">
                  {cert.exp_date ? `Expires ${formatCertDate(cert.exp_date)}` : 'No expiration on file'}
                </p>
              </div>
              {cert.verified && (
                <BadgeCheck size={15} className="text-themegreen shrink-0" />
              )}
              <span className={`text-[9pt] font-semibold px-2 py-0.5 rounded-full shrink-0 ${s.cls}`}>
                {s.text}
              </span>
              {onOpenCert && <ChevronRight size={16} className="text-tertiary shrink-0" />}
            </button>
          )
        })}
      </div>
    )
  }

  if (rows.length === 0) {
    return onAddCert ? (
      <EmptyState
        title="Add a certification"
        action={{ icon: Plus, label: 'Add certification', onClick: () => onAddCert() }}
      />
    ) : (
      <EmptyState title="No certifications on file for this scope." />
    )
  }

  return (
    <div>
      {rows.map(row => (
        <TreeRow
          key={row.key}
          title={row.title}
          onTap={onSelectTitle ? () => onSelectTitle(row) : undefined}
          trailing={
            <FillBar
              percent={row.pct}
              value={`${row.valid} / ${row.total}`}
              valueWidth="w-14"
              className="w-28 shrink-0"
            />
          }
        />
      ))}
    </div>
  )
}
