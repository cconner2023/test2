import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'


function bandIndent(depth: number): string {
  return `${14 + depth * 16}px`
}

const BAND_LABEL_OFFSET = 30

interface PersonnelRowProps {
  name: string
  sub?: ReactNode
  selected?: boolean
  onClick?: () => void
  trailing?: ReactNode
  bandDepth?: number
}

export function PersonnelRow({ name, sub, selected, onClick, trailing, bandDepth }: PersonnelRowProps) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`w-full flex items-center gap-3 py-2.5 pl-3.5 pr-4 text-left border-l-2 transition-colors
        disabled:cursor-default enabled:active:scale-[0.99] ${
        selected
          ? 'border-l-themeblue3 bg-themeblue3/8'
          : 'border-l-transparent enabled:hover:bg-secondary/5'
      }`}
      style={bandDepth != null ? { paddingLeft: `calc(${bandIndent(bandDepth)} + ${BAND_LABEL_OFFSET}px)` } : undefined}
    >
      <div className="flex-1 min-w-0">
        <p className="text-[10pt] text-secondary truncate">{name}</p>
        {sub != null && <p className="text-[9pt] text-tertiary truncate">{sub}</p>}
      </div>
      {trailing}
    </button>
  )
}

interface PersonnelGroupBandProps {
  label: string
  expanded: boolean
  onToggle: () => void
  onSelect?: () => void
  selected?: boolean
  trailing?: ReactNode
  depth?: number
}

export function PersonnelGroupBand({
  label,
  expanded,
  onToggle,
  onSelect,
  selected,
  trailing,
  depth = 0,
}: PersonnelGroupBandProps) {
  const identity = (
    <span className="text-[9pt] font-semibold text-secondary uppercase tracking-wider truncate flex-1">
      {label}
    </span>
  )
  return (
    <div
      className={`flex items-center gap-3 py-2 pr-4 border-l-2 border-y border-primary/5 transition-colors ${
        selected ? 'border-l-themeblue3 bg-themeblue3/8' : 'border-l-transparent bg-secondary/5'
      }`}
      style={{ paddingLeft: bandIndent(depth) }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={expanded ? 'Collapse' : 'Expand'}
        className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {onSelect ? (
        <button
          type="button"
          onClick={onSelect}
          className="flex items-center gap-3 flex-1 min-w-0 text-left active:opacity-70"
        >
          {identity}
          {trailing}
        </button>
      ) : (
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {identity}
          {trailing}
        </div>
      )}
    </div>
  )
}
