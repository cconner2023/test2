import type { ReactNode } from 'react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { useStack, type StackController } from '@/Components/primitives/useStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { StackNavContext, StackPadContext, type StackNav, type StackScreen } from '@/Components/stackNav'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { INSET } from '@/Components/primitives/rowDensity'

interface PaneStackProps {
  isOpen: boolean
  onClose: () => void
  initial: { key: string; params?: unknown }
  screens: Record<string, StackScreen>
  navRef?: React.MutableRefObject<StackNav | null>
  loading?: boolean
  busy?: boolean
  maxHeight?: number
  zIndex?: number
  desktopZIndex?: number
  width?: number
}

const BODY_PAD = `${INSET} py-3 overflow-x-hidden`

export function StackBodyPad({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return (
    <StackPadContext.Provider value="pane">
      <div className={flush ? `${INSET} overflow-x-hidden` : BODY_PAD}>{children}</div>
    </StackPadContext.Provider>
  )
}

export function paneFooter(stack: StackController) {
  return stack.footer || stack.rightFooter ? (
    <div className="flex items-center justify-between gap-2 py-1">
      {stack.footer ?? <div />}
      {stack.rightFooter && <div className="shrink-0 pr-2">{stack.rightFooter}</div>}
    </div>
  ) : undefined
}

function stackBody(stack: StackController, loading?: boolean) {
  return (
    <StackNavContext.Provider value={stack.nav}>
      <div className="relative" style={loading ? { minHeight: 200 } : undefined}>
        <div className={loading ? 'invisible' : undefined} aria-hidden={loading || undefined}>
          <LayeredStackBody frames={stack.frames} searchPlaceholder={stack.searchPlaceholder} />
        </div>
        {loading && (
          <div className="absolute inset-0 overflow-hidden">
            <SkeletonRows count={5} variant="text" delay={0} />
          </div>
        )}
      </div>
    </StackNavContext.Provider>
  )
}

function StackSurface({ stack, isOpen, onClose, loading, busy, maxHeight = 70, zIndex = 1250, desktopZIndex, width, children }: {
  stack: StackController
  isOpen: boolean
  onClose: () => void
  loading?: boolean
  busy?: boolean
  maxHeight?: number
  zIndex?: number
  desktopZIndex?: number
  width?: number
  children: ReactNode
}) {
  const isMobile = useIsMobile()
  useEscBackout(!isMobile && isOpen && !loading && !busy, () => (stack.onBack ?? onClose)())
  if (!stack.hasScreen) return null
  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      closeOnEsc={false}
      title={stack.title ?? ''}
      onBack={stack.onBack}
      leading={stack.headerLeft}
      rightContent={isMobile && !busy ? stack.rightFooter ?? undefined : undefined}
      actions={stack.headerActions}
      footer={busy ? undefined : isMobile ? (stack.footer ? <div className="flex items-center">{stack.footer}</div> : undefined) : paneFooter(stack)}
      loading={busy}
      draggable={!stack.onBack}
      maxHeight={maxHeight}
      zIndex={zIndex}
      desktopZIndex={desktopZIndex}
      width={width}
    >
      <StackBodyPad>{children}</StackBodyPad>
    </PaneSurface>
  )
}

export function StackPane({ stack, isOpen, onClose, loading, width, zIndex, children }: {
  stack: StackController
  isOpen: boolean
  onClose: () => void
  loading?: boolean
  width?: number
  zIndex?: number
  children: ReactNode
}) {
  return <StackSurface stack={stack} isOpen={isOpen} onClose={onClose} loading={loading} width={width} desktopZIndex={zIndex}>{children}</StackSurface>
}

export function StackSheet({ stack, isOpen, onClose, maxHeight, zIndex, busy, children }: {
  stack: StackController
  isOpen: boolean
  onClose: () => void
  maxHeight?: number
  zIndex?: number
  busy?: boolean
  children: ReactNode
}) {
  return <StackSurface stack={stack} isOpen={isOpen} onClose={onClose} maxHeight={maxHeight} zIndex={zIndex} busy={busy}>{children}</StackSurface>
}

export function PaneStack({
  isOpen, onClose, initial, screens, navRef, loading, busy, maxHeight, zIndex, desktopZIndex, width,
}: PaneStackProps) {
  const stack = useStack({ isOpen, initial, screens, navRef })
  return (
    <StackSurface stack={stack} isOpen={isOpen} onClose={onClose} loading={loading} busy={busy} maxHeight={maxHeight} zIndex={zIndex} desktopZIndex={desktopZIndex} width={width}>
      {stackBody(stack, loading)}
    </StackSurface>
  )
}
