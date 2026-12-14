import { useRef, useState } from 'react'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { singleMenuAction, type ContextMenuItem } from '@/Components/primitives/ContextMenu'

export function HeaderMenuPill({ items: all, icon = MoreHorizontal, label = 'More actions', iconSize = 18, side = 'right' }: {
  items: ContextMenuItem[]
  icon?: LucideIcon
  label?: string
  iconSize?: number
  side?: 'left' | 'right'
}) {
  const items = all.filter((item) => !item.disabled)
  const ref = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const single = singleMenuAction(items)
  if (open && (single || items.length === 0)) setOpen(false)
  if (items.length === 0) return null
  const glyph = single ? (icon === MoreHorizontal ? single.icon ?? icon : icon) : icon
  const button = (
    <PillButton
      icon={glyph}
      iconSize={iconSize}
      label={single ? single.label : label}
      variant={single?.destructive ? 'danger' : 'default'}
      onClick={() => (single ? single.onAction!() : setOpen(true))}
    />
  )
  return (
    <>
      <span ref={ref} className="inline-flex">
        {side === 'left' ? <HeaderPill>{button}</HeaderPill> : button}
      </span>
      {!single && (
        <AnchoredMenu
          isOpen={open}
          anchorRect={null}
          anchorRef={ref}
          items={items}
          onClose={() => setOpen(false)}
          layout="list"
          align={side}
        />
      )}
    </>
  )
}
