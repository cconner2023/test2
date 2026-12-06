import { useRef, useState } from 'react'
import { Plus, type LucideIcon } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { CELL_RADIUS, ISLAND_RADIUS, PAD, RAIL_GLASS, THUMB } from '@/Components/primitives/SliderRail'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

interface AddFabProps {
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  items?: ContextMenuItem[]
  menuHeader?: string
  label?: string
  icon?: LucideIcon
  size?: 'md' | 'lg'
  /** 'accent' (default) = filled action FAB. 'island' = a rail-cell face in its own
   *  tray: an extension of a BottomIsland that is NOT a slider stop — inactive tint
   *  at rest, thumb fill while its menu is open. */
  tone?: 'accent' | 'island'
  tray?: boolean
  className?: string
  badge?: ReactNode
  disabled?: boolean
}

export function AddFab({
  onClick,
  items,
  menuHeader,
  label = 'Add',
  icon: Icon = Plus,
  size = 'md',
  tone = 'accent',
  tray = true,
  className = '',
  badge,
  disabled,
}: AddFabProps) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [heldItems, setHeldItems] = useState(items)
  if (items && items !== heldItems) setHeldItems(items)
  if (!items && menuOpen) setMenuOpen(false)
  const island = tone === 'island'
  const dim = size === 'lg' ? THUMB + 8 : THUMB
  const radius = island ? CELL_RADIUS : size === 'lg' ? 16 : 13
  const face = island
    ? menuOpen
      ? 'bg-primary text-themewhite'
      : 'text-tertiary/70 active:text-primary hover:text-primary'
    : 'bg-themeblue3 text-white ring-1 ring-white/40 shadow-md'
  const button = (
    <button
      ref={btnRef}
      type="button"
      onClick={(e) => (items ? setMenuOpen(true) : onClick?.(e))}
      disabled={disabled}
      aria-label={label}
      title={label}
      style={{ width: dim, height: dim, borderRadius: radius }}
      className={`relative shrink-0 ${face} flex items-center justify-center active:scale-95 transition-[transform,opacity,background-color,color] duration-300 ease-[cubic-bezier(.34,1.36,.5,1)] disabled:opacity-30 ${
        tray ? '' : `pointer-events-auto ${className}`
      }`}
    >
      <Icon className="w-5 h-5" />
      {badge}
    </button>
  )

  const menu = heldItems ? (
    <AnchoredMenu
      isOpen={menuOpen}
      anchorRef={btnRef}
      anchorRect={null}
      items={heldItems}
      onClose={() => setMenuOpen(false)}
      layout="list"
      align="right"
      direction="up"
      header={menuHeader}
    />
  ) : null

  if (!tray) return <>{button}{menu}</>

  return (
    <div
      style={{ padding: PAD, borderRadius: island ? ISLAND_RADIUS : radius + PAD }}
      className={`pointer-events-auto ${RAIL_GLASS} ${className}`}
    >
      {button}
      {menu}
    </div>
  )
}
