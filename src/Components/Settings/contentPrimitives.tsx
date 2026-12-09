import { useCallback, useState, type ReactNode } from 'react'
import { Check, Eye, Pencil, MessageSquare, FileSpreadsheet, Trash2 } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackNav, StackScreen } from '@/Components/stackNav'


export function ContentStack({ isOpen, onClose, initial, screens, cardHost, navRef }: {
  isOpen: boolean
  onClose: () => void
  initial: { key: string; params?: unknown }
  screens: Record<string, StackScreen>
  cardHost?: CardMorphHost
  navRef?: React.MutableRefObject<StackNav | null>
}) {
  if (cardHost) {
    return <OverlayStack isOpen={isOpen} onClose={onClose} initial={initial} screens={screens} cardHost={cardHost} navRef={navRef} />
  }
  return <PaneStack isOpen={isOpen} onClose={onClose} initial={initial} screens={screens} navRef={navRef} maxHeight={85} />
}

export function useRowMenu() {
  const [menu, setMenu] = useState<{ rect: DOMRect; items: ContextMenuItem[] } | null>(null)
  const open = useCallback((rect: DOMRect, items: ContextMenuItem[]) => {
    if (items.length === 0) return
    setMenu({ rect, items })
  }, [])
  const node: ReactNode = menu ? (
    <AnchoredMenu
      isOpen
      anchorRect={menu.rect}
      onClose={() => setMenu(null)}
      layout="list"
      align="right"
      items={menu.items}
    />
  ) : null
  return { open, node }
}

export const rowRect = (el: HTMLElement): DOMRect =>
  ((el.closest('[data-list-row]') as HTMLElement | null) ?? el).getBoundingClientRect()

export function itemMenuItems({ onOpen, onEdit, onShare, onExport, onDelete, canEdit }: {
  onOpen?: () => void
  onEdit?: () => void
  onShare?: () => void
  onExport?: () => void
  onDelete?: () => void
  canEdit: boolean
}): ContextMenuItem[] {
  const items: ContextMenuItem[] = []
  if (onOpen) items.push({ key: 'open', label: 'Open', icon: Eye, onAction: onOpen })
  if (onEdit && canEdit) items.push({ key: 'edit', label: 'Edit', icon: Pencil, onAction: onEdit })
  if (onShare) items.push({ key: 'share', label: 'Share to chat', icon: MessageSquare, onAction: onShare })
  if (onExport) items.push({ key: 'export', label: 'Export CSV', icon: FileSpreadsheet, onAction: onExport })
  if (onDelete && canEdit) items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: onDelete })
  return items
}

export function SelectBox({ checked }: { checked: boolean }) {
  return (
    <span className={`w-4 h-4 rounded-[5px] border shrink-0 flex items-center justify-center transition-colors ${checked ? 'bg-themeblue2 border-themeblue2' : 'border-tertiary/40'}`}>
      {checked && <Check size={11} className="text-white" strokeWidth={3} />}
    </span>
  )
}
