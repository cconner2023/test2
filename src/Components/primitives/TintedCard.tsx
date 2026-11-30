import type { ReactNode } from 'react'
import { MoreHorizontal, Check } from 'lucide-react'

export interface CardTint {
  shell: string
  foot: string
  accent?: string
}

interface TintedCardProps {
  tint: CardTint
  title: ReactNode
  subtitle?: ReactNode
  monoSubtitle?: boolean
  note?: ReactNode
  footLeft: ReactNode
  footRight?: ReactNode
  selected?: boolean
  onMore?: (rect: DOMRect) => void
}

export function MoreButton({ onMore, compact }: { onMore: (rect: DOMRect) => void; compact: boolean }) {
  return (
    <button
      type="button"
      aria-label="More actions"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        const host = (e.currentTarget.closest('[data-swipe-row]') ?? e.currentTarget) as HTMLElement
        onMore(host.getBoundingClientRect())
      }}
      className={`${compact ? 'w-6 h-6 -my-1 -mr-1.5' : 'w-8 h-8'} shrink-0 rounded-full flex items-center justify-center text-tertiary hover:bg-primary/10 active:bg-primary/10`}
    >
      <MoreHorizontal size={compact ? 14 : 18} />
    </button>
  )
}

export function TintedCard({ tint, title, subtitle, monoSubtitle = true, note, footLeft, footRight, selected = false, onMore }: TintedCardProps) {
  const s = { face: 'rounded-2xl py-3 pl-[18px] pr-3.5', bar: 'w-[5px]', title: 'text-[14pt]', sub: 'text-[9pt]', meta: 'text-[9.5pt]', stamp: 'text-[9pt]', slot: '-my-1.5 -mr-1.5' }
  const hasSlot = selected || !!onMore
  return (
    <div className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 bg-themewhite2 overflow-hidden ${s.face}`}>
      <span className={`absolute inset-y-0 left-0 ${s.bar} ${tint.accent ?? tint.shell}`} />
      <p className="min-w-0 truncate leading-tight">
        <span className={`${s.title} font-mono font-bold tracking-wide text-primary`}>{title}</span>
        {subtitle != null && (
          <span className={`ml-1.5 ${s.sub} ${monoSubtitle ? 'font-mono ' : ''}font-medium text-tertiary`}>{subtitle}</span>
        )}
      </p>
      {hasSlot ? (
        <span className={`justify-self-end flex items-center gap-1 ${s.slot}`}>
          {selected && <Check size={16} aria-label="Selected" className="text-themeblue2 shrink-0" />}
          {onMore && <MoreButton onMore={onMore} compact={false} />}
        </span>
      ) : <span />}
      <p className={`mt-0.5 min-w-0 ${s.meta} text-tertiary truncate`}>
        {footLeft}
        {note != null && note !== '' && <> · {note}</>}
      </p>
      <p className={`mt-0.5 ${s.stamp} font-mono text-tertiary text-right`}>{footRight}</p>
    </div>
  )
}
