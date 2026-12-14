import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ActionButton, type ActionButtonVariant } from '@/Components/primitives/ActionButton'

export interface ContextMenuAction {
  key: string
  label: string
  icon?: LucideIcon
  onAction: () => void
  variant?: 'default' | 'danger'
  closesOnAction?: boolean
}

export interface ContextMenuItem {
  key: string
  label: string
  icon?: LucideIcon
  node?: ReactNode
  onAction?: () => void
  href?: string
  destructive?: boolean
  tone?: string
  disabled?: boolean
  variant?: ActionButtonVariant
  submenu?: ContextMenuItem[]
  search?: SearchLevelSpec
  selected?: boolean
  render?: () => ReactNode
}

export interface MenuCardRow {
  id: string
  label: string
  sub?: string
  icon?: LucideIcon
  node?: ReactNode
  drill?: SearchLevelSpec
  selected?: boolean
}

export interface SearchLevelSpec {
  title: string
  placeholder?: string
  rows: (filter: string) => MenuCardRow[]
  onPick?: (row: MenuCardRow) => void
  emptyText?: string
  rowVariant?: 'card' | 'personnel'
  multi?: boolean
  actions?: (filter: string) => ContextMenuAction[]
}

export function MenuItemButton({ item, onSelect }: { item: ContextMenuItem; onSelect: (item: ContextMenuItem) => void }) {
  if (item.disabled) return null
  if (item.node) {
    return (
      <button
        aria-label={item.label}
        title={item.label}
        onClick={() => onSelect(item)}
        className="w-9 h-9 rounded-full flex items-center justify-center bg-themeblue2/8 active:scale-95 transition-all"
      >
        {item.node}
      </button>
    )
  }
  return (
    <ActionButton
      icon={item.icon!}
      label={item.label}
      variant={contextMenuItemVariant(item)}
      iconSize={14}
      href={item.href}
      onClick={() => onSelect(item)}
    />
  )
}

export function contextMenuItemVariant(item: ContextMenuItem): ActionButtonVariant {
  return item.variant ?? (item.destructive ? 'danger' : 'default')
}

export function singleMenuAction(items: ContextMenuItem[]): ContextMenuItem | null {
  const live = items.filter((item) => !item.disabled)
  if (live.length !== 1) return null
  const only = live[0]
  if (only.submenu || only.search || only.render || only.href) return null
  if (only.selected !== undefined) return null
  return only.onAction ? only : null
}

export function openMenuOrRun(items: ContextMenuItem[], open: () => void) {
  const only = singleMenuAction(items)
  if (only) only.onAction!()
  else open()
}
