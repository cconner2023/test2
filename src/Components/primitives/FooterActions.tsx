import { Fragment, useRef, useState } from 'react'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { FOOTER_ACTION_MAX, FooterPill } from '@/Components/primitives/FooterPill'
import { contextMenuItemVariant, type ContextMenuItem } from '@/Components/primitives/ContextMenu'

interface FooterActionsProps {
  items: ContextMenuItem[]
  collapseIcon?: LucideIcon
  collapseLabel?: string
  className?: string
}

export function FooterActions({
  items: all,
  collapseIcon = MoreHorizontal,
  collapseLabel = 'More actions',
  className = '',
}: FooterActionsProps) {
  const items = all.filter((item) => !item.disabled)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  if (items.length === 0) return null

  if (items.length <= FOOTER_ACTION_MAX) {
    return (
      <FooterPill className={className}>
        {items.map((item) => item.render ? (
          <Fragment key={item.key}>{item.render()}</Fragment>
        ) : (
          <ActionButton
            key={item.key}
            icon={item.icon!}
            label={item.label}
            variant={contextMenuItemVariant(item)}
            href={item.href}
            onClick={() => item.onAction?.()}
          />
        ))}
      </FooterPill>
    )
  }

  return (
    <>
      <FooterPill className={className}>
        <span ref={anchorRef} className="block">
          <ActionButton icon={collapseIcon} label={collapseLabel} onClick={() => setOpen(true)} />
        </span>
      </FooterPill>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={anchorRef}
        items={items}
        onClose={() => setOpen(false)}
        layout="list"
        align="left"
      />
    </>
  )
}
