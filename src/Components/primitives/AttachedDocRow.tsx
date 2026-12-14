import { FileText, RefreshCw, X } from 'lucide-react'
import { INSET } from '@/Components/primitives/rowDensity'

export function AttachedDocRow({
  name,
  thumb,
  onOpen,
  onReplace,
  onRemove,
  busy = false,
  divider = false,
  removeLabel = 'Remove attachment',
}: {
  name: string
  thumb?: string
  onOpen?: () => void
  onReplace?: () => void
  onRemove: () => void
  busy?: boolean
  divider?: boolean
  removeLabel?: string
}) {
  const press = 'shrink-0 w-8 h-8 rounded-full bg-tertiary/8 flex items-center justify-center active:scale-95 transition-all disabled:opacity-40'
  return (
    <div className={`flex items-center gap-3 ${INSET} py-3 ${divider ? 'border-b border-primary/6 last:border-b-0' : ''}`}>
      <button
        type="button"
        onClick={onOpen}
        disabled={busy || !onOpen}
        className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default"
      >
        {thumb ? (
          <img src={thumb} alt="" className="w-7 h-7 rounded-lg object-cover border border-tertiary/15 shrink-0" />
        ) : (
          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-themeblue3/10 text-themeblue2">
            <FileText size={14} />
          </div>
        )}
        <span className="flex-1 min-w-0 text-sm font-medium text-primary truncate">{name}</span>
      </button>
      {onReplace && (
        <button
          type="button"
          onClick={onReplace}
          disabled={busy}
          className={press}
          aria-label={`Replace ${name}`}
        >
          <RefreshCw size={14} className="text-themeblue2" />
        </button>
      )}
      <button
        type="button"
        onClick={onRemove}
        disabled={busy}
        className={press}
        aria-label={removeLabel}
      >
        <X size={14} className="text-tertiary" />
      </button>
    </div>
  )
}
