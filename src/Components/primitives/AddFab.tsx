import { useRef, useState } from 'react'
import { Plus, type LucideIcon } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { PAD, RAIL_GLASS, THUMB } from '@/Components/primitives/SliderRail'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

interface AddFabProps {
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  items?: ContextMenuItem[]
  menuHeader?: string
  label?: string
  icon?: LucideIcon
  size?: 'md' | 'lg'
  tray?: boolean
  className?: string
  badge?: ReactNode
  disabled?: boolean
  colorClass?: string
}

export function AddFab({
  onClick,
  items,
  menuHeader,
  label = 'Add',
  icon: Icon = Plus,
  size = 'md',
  tray = true,
  className = '',
  badge,
  disabled,
  colorClass = 'bg-themeblue3',
}: AddFabProps) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [heldItems, setHeldItems] = useState(items)
  if (items && items !== heldItems) setHeldItems(items)
  if (!items && menuOpen) setMenuOpen(false)
  const dim = size === 'lg' ? THUMB + 8 : THUMB
  const radius = size === 'lg' ? 16 : 13
  const button = (
    <button
      ref={btnRef}
      type="button"
      onClick={(e) => (items ? setMenuOpen(true) : onClick?.(e))}
      disabled={disabled}
      aria-label={label}
      title={label}
      style={{ width: dim, height: dim, borderRadius: radius }}
      className={`relative shrink-0 ${colorClass} text-white flex items-center justify-center ring-1 ring-white/40 shadow-md active:scale-95 transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(.34,1.36,.5,1)] disabled:opacity-30 ${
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
      style={{ padding: PAD, borderRadius: radius + PAD }}
      className={`pointer-events-auto ${RAIL_GLASS.replace('rounded-full', '')} ${className}`}
    >
      {button}
      {menu}
    </div>
  )
}
