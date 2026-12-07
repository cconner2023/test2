import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ActionButton, type ActionButtonVariant } from '@/Components/primitives/ActionButton'

export interface ContextMenuAction {
  key: string
  label: string
  icon?: LucideIcon
  onAction: () => void
  variant?: 'default' | 'danger' | 'disabled'
  closesOnAction?: boolean
}

export interface ContextMenuItem {
  key: string
  label: string
  /** Lucide icon — required unless `node` supplies a custom glyph. */
  icon?: LucideIcon
  /** Custom glyph (e.g. a themed reaction SVG). Wins over `icon` when set. */
  node?: ReactNode
  onAction?: () => void
  /** When set, the item renders as a real `<a href>` (reliable mailto/tel launch —
   *  see src/lib/mailto.ts). `onAction` is unnecessary; the menu still auto-closes
   *  on select via native navigation. Ignored when the item is disabled. */
  href?: string
  destructive?: boolean
  /** Accent class for the label + icon (list layout) — e.g. a station's highlight
   *  colour. Loses to disabled / destructive. */
  tone?: string
  disabled?: boolean
  /** Explicit ActionButton variant — wins over destructive/disabled. Use for 'success' etc. */
  variant?: ActionButtonVariant
  /** When set, tapping this item swaps the menu to show these items instead of running onAction. */
  submenu?: ContextMenuItem[]
  /** When set, tapping this item drills into a SEARCHABLE card list (AnchoredMenu
   *  `list` layout only) — a filter field over scrollable cards, instead of the
   *  plain rows `submenu` gives. Additive; `submenu`/`search` are mutually exclusive
   *  per item. If `onAction` is ALSO set it fires once as a side-effect (e.g. a lazy
   *  fetch) just before the drill. Ignored by the horizontal pill layout. */
  search?: SearchLevelSpec
  /** Marks the item as the current selection (selector menus) — list rows render
   *  a highlighted/checked state. Ignored by the horizontal pill layout. */
  selected?: boolean
  /** Fully custom button renderer. When set, the item owns its own button + click and the
   *  menu does NOT auto-close on select — so it is the wrong tool for an action that
   *  reveals something behind the menu (a copy, an export preview). Use it only for a
   *  control the medic operates repeatedly without leaving the menu. Wins over
   *  icon/node/onAction. Rendered verbatim in horizontal/pill layouts; in the vertical
   *  list layout the whole row becomes the tap target (a tap anywhere forwards to the
   *  rendered control) so the label isn't a dead zone. */
  render?: () => ReactNode
}

/** A rich "card" row inside a searchable AnchoredMenu level: icon tile · label/sub,
 *  optional trailing chevron. Selecting it either PICKS (`spec.onPick`) or — when
 *  `drill` is set — descends into a further searchable level (e.g. map → features). */
export interface MenuCardRow {
  id: string
  label: string
  sub?: string
  icon?: LucideIcon
  /** Custom left glyph — wins over `icon` (e.g. a mini overlay snapshot). */
  node?: ReactNode
  /** When set, selecting this row drills into another searchable level. */
  drill?: SearchLevelSpec
  selected?: boolean
}

/** A searchable list level for AnchoredMenu (`list` layout): a filter field over a
 *  scrollable list of card rows. `rows` is called live with the current query, so
 *  keep it cheap — it re-runs on every keystroke. */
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

/** Render a single menu item — a custom-glyph button when `node` is set, else an ActionButton. */
export function MenuItemButton({ item, onSelect }: { item: ContextMenuItem; onSelect: (item: ContextMenuItem) => void }) {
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

/** Resolve an item's ActionButton variant: explicit variant wins, else disabled > destructive > default. */
export function contextMenuItemVariant(item: ContextMenuItem): ActionButtonVariant {
  return item.variant ?? (item.disabled ? 'disabled' : item.destructive ? 'danger' : 'default')
}
