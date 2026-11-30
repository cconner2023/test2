import { Fragment, forwardRef, useCallback, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { contextMenuItemVariant, type ContextMenuItem } from '@/Components/primitives/ContextMenu'

interface OverlayActionMenuProps {
  /** Currently-active corner actions. Pass only the items that should render
   *  (filter conditional ones before handing them in). */
  items: ContextMenuItem[]
  shadow?: 'sm' | 'lg'
  className?: string
}

export const OverlayActionMenu = forwardRef<HTMLDivElement, OverlayActionMenuProps>(
  function OverlayActionMenu({ items, shadow = 'sm', className = '' }, ref) {
    const pillRef = useRef<HTMLDivElement | null>(null)
    const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)

    // Keep both the internal ref and any forwarded ref pointing at the live
    // pill node across branch swaps (count can change at runtime).
    const setRefs = useCallback((node: HTMLDivElement | null) => {
      pillRef.current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node
    }, [ref])

    const openMenu = useCallback(() => {
      setAnchorRect(pillRef.current?.getBoundingClientRect() ?? null)
    }, [])

    if (items.length === 0) return null

    if (items.length === 1) {
      return (
        <ActionPill ref={setRefs} placement="overlay" shadow={shadow} className={className}>
          {items.map((item) =>
            item.render ? (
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
            ),
          )}
        </ActionPill>
      )
    }

    return (
      <>
        <ActionPill ref={setRefs} placement="overlay" shadow={shadow} className={className}>
          <ActionButton icon={MoreHorizontal} label="More actions" onClick={openMenu} />
        </ActionPill>
        <AnchoredMenu
          isOpen={!!anchorRect}
          anchorRect={anchorRect}
          onClose={() => setAnchorRect(null)}
          layout="list"
          align="right"
          items={items}
        />
      </>
    )
  }
)
