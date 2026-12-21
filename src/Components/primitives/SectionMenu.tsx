import { forwardRef, useCallback, useRef, useState } from 'react'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

const SHELL = 'shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95'

export const SectionMenu = forwardRef<HTMLSpanElement, {
  items: ContextMenuItem[]
  label?: string
  iconSize?: number
  compact?: boolean
  onColor?: boolean
  icon?: LucideIcon
}>(function SectionMenu({ items, label = 'More actions', iconSize, compact = false, onColor = false, icon = MoreHorizontal }, ref) {
  const own = useRef<HTMLSpanElement | null>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])

  const setRefs = useCallback((node: HTMLSpanElement | null) => {
    own.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) (ref as React.MutableRefObject<HTMLSpanElement | null>).current = node
  }, [ref])

  const live = items.filter((item) => !item.disabled)
  if (live.length === 0) return null

  const only = live.length === 1 ? live[0] : null
  const single = only && !only.submenu && !only.search ? only : null
  const Glyph = (single ? single.icon : icon) ?? icon
  const tone = onColor
    ? 'text-white/70 hover:text-white hover:bg-white/15'
    : single?.destructive
      ? 'text-themeredred hover:bg-themeredred/8'
      : 'text-tertiary hover:text-primary hover:bg-themeblue2/8'
  const name = single ? single.label : label
  const glyph = single?.node ?? <Glyph size={iconSize ?? (compact ? 15 : 18)} />
  const box = compact ? 'w-7 h-7 -mr-1' : 'w-9 h-9 -mr-2'

  let control
  if (single?.render) control = single.render()
  else if (single?.href) {
    control = (
      <a href={single.href} onClick={single.onAction} aria-label={name} title={name} className={`${SHELL} ${box} ${tone}`}>
        {glyph}
      </a>
    )
  } else {
    control = (
      <button
        type="button"
        aria-label={name}
        title={name}
        onClick={() => (single ? single.onAction?.() : setOpen(true))}
        className={`${SHELL} ${box} ${tone}`}
      >
        {glyph}
      </button>
    )
  }

  return (
    <>
      <span ref={setRefs} className="shrink-0 inline-flex">{control}</span>
      {!single && (
        <AnchoredMenu
          isOpen={open}
          anchorRect={null}
          anchorRef={own}
          items={live}
          onClose={close}
          layout="list"
          align="right"
        />
      )}
    </>
  )
})
