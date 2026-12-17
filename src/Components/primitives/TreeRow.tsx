import type { ReactNode } from 'react'
import { ChevronRight, ChevronDown, MoreHorizontal } from 'lucide-react'
import { useRowDensity } from '@/Components/primitives/rowDensity'


function indentOf(depth: number): string {
  return `calc(var(--inset-l) - 2px + ${depth * 22}px)`
}

interface TreeRowProps {
  depth?: number
  expanded?: boolean
  onToggle?: () => void
  title: string
  sub?: (string | null | undefined | false)[]
  emphasis?: boolean
  onTap?: () => void
  active?: boolean
  trailing?: ReactNode
  onOpenMenu?: (rect: DOMRect) => void
  menuLabel?: string
}

export function TreeRow({
  depth = 0,
  expanded,
  onToggle,
  title,
  sub,
  emphasis,
  onTap,
  active,
  trailing,
  onOpenMenu,
  menuLabel = 'Row actions',
}: TreeRowProps) {
  const { trailingInset } = useRowDensity()
  const lines = (sub ?? []).filter(Boolean) as string[]
  const identity = (
    <>
      <span className={`block text-[10pt] truncate ${emphasis ? 'font-semibold text-primary' : 'text-secondary'}`}>{title}</span>
      {lines.map((line, i) => (
        <span key={i} className="block text-[9pt] text-tertiary truncate">
          {line}
        </span>
      ))}
    </>
  )
  return (
    <div
      className={`flex items-center gap-2 py-2 ${trailingInset} border-l-2 transition-colors ${
        active ? 'border-l-themeblue3 bg-themeblue3/8' : 'border-l-transparent hover:bg-secondary/5'
      }`}
      style={{ paddingLeft: indentOf(depth) }}
    >
      {expanded != null && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={expanded ? 'Collapse' : 'Expand'}
          className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
      )}
      {onTap ? (
        <button type="button" onClick={onTap} className="min-w-0 flex-1 text-left active:opacity-70">
          {identity}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{identity}</div>
      )}
      {trailing}
      {onOpenMenu && (
        <button
          type="button"
          aria-label={menuLabel}
          onClick={(e) => {
            e.stopPropagation()
            onOpenMenu((e.currentTarget as HTMLElement).getBoundingClientRect())
          }}
          className="w-7 h-7 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all shrink-0"
        >
          <MoreHorizontal size={15} />
        </button>
      )}
    </div>
  )
}

export function TreeRowCount({ tone = 'muted', children }: { tone?: 'muted' | 'short'; children: ReactNode }) {
  return (
    <span
      className={`text-[10pt] tabular-nums shrink-0 ${tone === 'short' ? 'font-semibold text-themeredred' : 'text-tertiary'}`}
    >
      {children}
    </span>
  )
}
