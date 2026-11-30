import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

export function OverlayHeaderMenu({ items, align = 'right', label }: { items: ContextMenuItem[]; align?: 'left' | 'right'; label?: string }) {
  return <HeaderMenuPill items={items} side={align} label={label} />
}
