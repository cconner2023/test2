import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Sheet } from '@/Components/primitives/Sheet'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { useStack, type StackController } from '@/Components/primitives/useStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { usePaneHost, usePublishToPaneHost, type PaneHost } from '@/Components/primitives/paneHost'
import { StackNavContext, type StackNav, type StackScreen } from '@/Components/stackNav'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { useIsMobile } from '../../Hooks/useIsMobile'

interface PaneStackProps {
  isOpen: boolean
  onClose: () => void
  initial: { key: string; params?: unknown }
  screens: Record<string, StackScreen>
  navRef?: React.MutableRefObject<StackNav | null>
  /** Skeleton over the body (first fetch or a write in flight). */
  loading?: boolean
  /** Mobile Sheet max height (dvh %). Default 70. */
  maxHeight?: number
  /** Mobile Sheet z-index. Default 1250 (above a BaseDrawer page). */
  zIndex?: number
  /** Desktop PaneCard width. */
  width?: number
}

function paneFooter(stack: StackController) {
  return stack.footer || stack.rightFooter ? (
    <div className="flex items-center justify-between gap-2 pr-2 py-1">
      {stack.footer ?? <div />}
      {stack.rightFooter}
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

function PaneStackPublisher({ host, onClose, stack, loading, body }: {
  host: PaneHost
  onClose: () => void
  stack: StackController
  loading?: boolean
  body?: ReactNode
}) {
  useEscBackout(!loading, () => (stack.onBack ?? onClose)())
  usePublishToPaneHost(host, {
    title: stack.title ?? '',
    onBack: stack.onBack,
    leading: stack.headerLeft,
    actions: stack.headerActions,
    footer: paneFooter(stack),
    onClose,
    body: body ?? stackBody(stack, loading),
  })
  return null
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
  const host = usePaneHost()
  if (!stack.hasScreen) return null
  if (host) return isOpen ? <PaneStackPublisher host={host} onClose={onClose} stack={stack} loading={loading} body={children} /> : null
  return (
    <PaneCard
      isOpen={isOpen}
      onClose={onClose}
      closeOnEsc={false}
      title={stack.title ?? ''}
      onBack={stack.onBack}
      leading={stack.headerLeft}
      actions={stack.headerActions}
      footer={paneFooter(stack)}
      width={width}
      zIndex={zIndex}
    >
      {children}
    </PaneCard>
  )
}

/** Mobile shell for a stack controller; hosts that own their useStack render this. */
export function StackSheet({ stack, isOpen, onClose, maxHeight = 70, zIndex = 1250, children }: {
  stack: StackController
  isOpen: boolean
  onClose: () => void
  maxHeight?: number
  zIndex?: number
  children: ReactNode
}) {
  // A screen's own onBack (e.g. a form stage at the root) also earns the chevron.
  const drilled = !!stack.onBack
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      height="fit"
      maxHeight={maxHeight}
      zIndex={zIndex}
      // A drag mid-drill shouldn't dismiss an in-flight form; Back owns reversal.
      draggable={!drilled}
      title={stack.title}
      leftContent={drilled ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={stack.onBack}
            aria-label="Back"
            className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
          >
            <ChevronLeft size={20} />
          </button>
          {stack.headerLeft}
        </div>
      ) : stack.headerLeft}
      rightContent={stack.rightFooter ?? undefined}
      actions={stack.headerActions}
      footer={stack.footer ? <div className="flex items-center">{stack.footer}</div> : undefined}
    >
      {children}
    </Sheet>
  )
}

export function PaneStack({
  isOpen, onClose, initial, screens, navRef, loading, maxHeight = 70, zIndex = 1250, width,
}: PaneStackProps) {
  const isMobile = useIsMobile()
  const host = usePaneHost()
  const stack = useStack({ isOpen, initial, screens, navRef })
  useEscBackout(!isMobile && !host && isOpen && !loading, () => (stack.onBack ?? onClose)())

  if (!stack.hasScreen) return null

  if (isMobile) {
    return (
      <StackSheet stack={stack} isOpen={isOpen} onClose={onClose} maxHeight={maxHeight} zIndex={zIndex}>
        {stackBody(stack, loading)}
      </StackSheet>
    )
  }

  if (host) {
    return isOpen ? <PaneStackPublisher host={host} onClose={onClose} stack={stack} loading={loading} /> : null
  }

  return (
    <PaneCard
      isOpen={isOpen}
      onClose={onClose}
      closeOnEsc={false}
      title={stack.title ?? ''}
      onBack={stack.onBack}
      leading={stack.headerLeft}
      actions={stack.headerActions}
      footer={paneFooter(stack)}
      width={width}
    >
      {stackBody(stack, loading)}
    </PaneCard>
  )
}
