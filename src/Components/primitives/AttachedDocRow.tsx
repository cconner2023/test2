import { FileText, X } from 'lucide-react'

export function AttachedDocRow({
  name,
  onOpen,
  onRemove,
  busy = false,
}: {
  name: string
  onOpen?: () => void
  onRemove: () => void
  busy?: boolean
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <button
        type="button"
        onClick={onOpen}
        disabled={busy || !onOpen}
        className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default"
      >
        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-themeblue3/10 text-themeblue2">
          <FileText size={14} />
        </div>
        <span className="flex-1 min-w-0 text-sm font-medium text-primary truncate">{name}</span>
      </button>
      <button
        type="button"
        onClick={onRemove}
        disabled={busy}
        className="shrink-0 w-8 h-8 rounded-full bg-tertiary/8 flex items-center justify-center active:scale-95 transition-all disabled:opacity-40"
        aria-label="Remove document"
      >
        <X size={14} className="text-tertiary" />
      </button>
    </div>
  )
}
