import type { ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

interface ListItemRowProps {
  left?: ReactNode
  center: ReactNode
  right?: ReactNode
  onClick?: () => void
  className?: string
  as?: 'button' | 'div'
}

export function ListItemRow({
  left,
  center,
  right,
  onClick,
  className = '',
  as: Element = 'button',
}: ListItemRowProps) {
  return (
    <Element
      onClick={onClick}
      data-list-row
      className={`flex items-center w-full gap-3 text-left ${className}`}
    >
      {left}
      <div className="flex-1 min-w-0">{center}</div>
      {right}
    </Element>
  )
}

export function RowMoreButton({ onMore }: { onMore: (rect: DOMRect) => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="More actions"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        const host = (e.currentTarget.closest('[data-list-row]') ?? e.currentTarget) as HTMLElement
        onMore(host.getBoundingClientRect())
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        e.stopPropagation()
        const host = (e.currentTarget.closest('[data-list-row]') ?? e.currentTarget) as HTMLElement
        onMore(host.getBoundingClientRect())
      }}
      className="w-8 h-8 -mr-2 shrink-0 rounded-full flex items-center justify-center text-tertiary active:bg-primary/10 cursor-pointer"
    >
      <MoreHorizontal size={18} />
    </span>
  )
}

export function UnreadBadge({ count }: { count: number }) {
  if (!count || count <= 0) return null
  return (
    <div className="w-5 h-5 rounded-full bg-themeblue2 flex items-center justify-center shrink-0">
      <span className="text-[9pt] font-bold text-white">{count > 9 ? '9+' : count}</span>
    </div>
  )
}
