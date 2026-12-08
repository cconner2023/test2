import { useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { StackNavContext, type StackNav, type StackScreen } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { useStack, type StackController } from '@/Components/primitives/useStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { SearchDropdownCard } from '@/Components/primitives/SearchDropdown'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { PaneHeader } from '@/Components/primitives/PaneHeader'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { useEscBackout } from '../../Hooks/useEscBackout'
import type { SheetMorphStore } from '@/Components/primitives/sheetMorph'

/** A lifted detail card that a stack can morph into instead of opening an overlay.
 *  The host owns the slot and hides its own card while `onActiveChange(true)` holds.
 *  With `sheet` set (mobile), the stack publishes into the host's bottom Sheet instead
 *  and `el` is unused. */
export interface CardMorphHost {
  el: HTMLElement | null
  onActiveChange: (active: boolean) => void
  sheet?: SheetMorphStore
}

function SheetStackPublisher({ stack, host, sheet, onClose, loading }: {
  stack: StackController
  host: CardMorphHost
  sheet: SheetMorphStore
  onClose: () => void
  loading?: boolean
}) {
  const { onActiveChange } = host
  useLayoutEffect(() => {
    onActiveChange(true)
    return () => { onActiveChange(false); sheet.set(null) }
  }, [onActiveChange, sheet])

  // Every render on purpose: screens close over the host's live state.
  useLayoutEffect(() => {
    sheet.set({
      title: stack.title,
      onBack: stack.onBack ?? onClose,
      onClose,
      headerActions: stack.headerActions,
      headerLeft: stack.headerLeft,
      rightFooter: stack.rightFooter,
      footer: stack.footer ? (
        <StackNavContext.Provider value={stack.nav}>
          <div className="flex items-center">{stack.footer}</div>
        </StackNavContext.Provider>
      ) : undefined,
      body: (
        <StackNavContext.Provider value={stack.nav}>
          <div className="relative">
            <LoadingOverlay visible={!!loading} />
            <LayeredStackBody frames={stack.frames} searchPlaceholder={stack.searchPlaceholder} />
          </div>
        </StackNavContext.Provider>
      ),
    })
  })
  return null
}

/** The lifted-card shell for useStack: same engine and screens as the overlay, but
 *  rendered into the host's card slot, with no scrim so the canvas stays live. */
function CardStackShell({ stack, host, onClose, loading }: {
  stack: StackController
  host: CardMorphHost
  onClose: () => void
  loading?: boolean
}) {
  const { onActiveChange } = host
  useLayoutEffect(() => {
    onActiveChange(true)
    return () => onActiveChange(false)
  }, [onActiveChange])
  useEscBackout(true, () => (stack.onBack ?? onClose)())

  if (!host.el) return null
  const hasFooter = !!(stack.footer || stack.rightFooter)
  return createPortal(
    <StackNavContext.Provider value={stack.nav}>
      <SearchDropdownCard
        className="pointer-events-auto relative"
        ariaLabel={stack.title}
        header={
          <PaneHeader
            // Back at the root closes the morph, which reveals the host card this
            // stack replaced (the same back the Sheet publisher gives on mobile).
            onBack={stack.onBack ?? onClose}
            leading={stack.headerLeft}
            title={stack.title}
            actions={
              <HeaderPill>
                {stack.headerActions}
                <PillButton icon={X} iconSize={18} onClick={onClose} label="Close" />
              </HeaderPill>
            }
          />
        }
        footer={hasFooter ? (
          <div className="flex items-center justify-between gap-2 pr-2 py-1">
            {stack.footer ?? <div />}
            {stack.rightFooter}
          </div>
        ) : undefined}
      >
        <LoadingOverlay visible={!!loading} />
        <LayeredStackBody frames={stack.frames} searchPlaceholder={stack.searchPlaceholder} />
      </SearchDropdownCard>
    </StackNavContext.Provider>,
    host.el,
  )
}

interface OverlayStackProps {
  isOpen: boolean
  onClose: () => void
  initial: { key: string; params?: unknown }
  screens: Record<string, StackScreen>
  navRef?: React.MutableRefObject<StackNav | null>
  maxWidth?: number | string
  previewMaxHeight?: string
  zIndex?: number
  /** Desktop PaneCard z-index — raise it to clear a host pane on a higher tier. */
  desktopZIndex?: number
  loading?: boolean
  /** A commit is in flight: the card collapses to the HUD loader and drops its
   *  header actions until it resolves. */
  busy?: boolean
  cardHost?: CardMorphHost
}

function toSheetMaxHeight(value?: string): number | undefined {
  if (!value) return undefined
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : undefined
}

function HostedStack({ isOpen, onClose, initial, screens, navRef, loading, cardHost }: OverlayStackProps & { cardHost: CardMorphHost }) {
  const stack = useStack({ isOpen, initial, screens, navRef })
  if (!stack.hasScreen || !isOpen) return null
  if (cardHost.sheet) {
    return <SheetStackPublisher stack={stack} host={cardHost} sheet={cardHost.sheet} onClose={onClose} loading={loading} />
  }
  return <CardStackShell stack={stack} host={cardHost} onClose={onClose} loading={loading} />
}

export function OverlayStack(props: OverlayStackProps) {
  const { isOpen, onClose, initial, screens, navRef, maxWidth, previewMaxHeight, zIndex, desktopZIndex, loading, busy, cardHost } = props
  if (cardHost) return <HostedStack {...props} cardHost={cardHost} />
  return (
    <PaneStack
      isOpen={isOpen}
      onClose={onClose}
      initial={initial}
      screens={screens}
      navRef={navRef}
      loading={loading}
      busy={busy}
      width={typeof maxWidth === 'number' ? maxWidth : undefined}
      maxHeight={toSheetMaxHeight(previewMaxHeight)}
      zIndex={zIndex}
      desktopZIndex={desktopZIndex}
    />
  )
}
