import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Sheet } from '@/Components/primitives/Sheet'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { useStack, type StackController } from '@/Components/primitives/useStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { usePaneHost, usePublishToPaneHost, type PaneHost } from '@/Components/primitives/paneHost'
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

const PANE_BODY_PAD = `${INSET} py-3 overflow-x-hidden`
const SHEET_BODY_PAD = `${INSET} py-3 overflow-x-hidden`

export function StackBodyPad({ surface = 'pane', children }: { surface?: 'pane' | 'sheet'; children: ReactNode }) {
  return (
    <StackPadContext.Provider value={surface}>
      <div className={surface === 'sheet' ? SHEET_BODY_PAD : PANE_BODY_PAD}>{children}</div>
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

function PaneStackPublisher({ host, onClose, stack, loading, busy, body }: {
  host: PaneHost
  onClose: () => void
  stack: StackController
  loading?: boolean
  busy?: boolean
  body?: ReactNode
}) {
  useEscBackout(!loading && !busy, () => (stack.onBack ?? onClose)())
  usePublishToPaneHost(host, {
    title: stack.title ?? '',
    onBack: stack.onBack,
    leading: stack.headerLeft,
    actions: busy ? undefined : stack.headerActions,
    footer: busy ? undefined : paneFooter(stack),
    loading: busy,
    onClose,
    body: <StackBodyPad>{body ?? stackBody(stack, loading)}</StackBodyPad>,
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
      <StackBodyPad>{children}</StackBodyPad>
    </PaneCard>
  )
}

export function StackSheet({ stack, isOpen, onClose, maxHeight = 70, zIndex = 1250, busy, children }: {
  stack: StackController
  isOpen: boolean
  onClose: () => void
  maxHeight?: number
  zIndex?: number
  busy?: boolean
  children: ReactNode
}) {
  const drilled = !!stack.onBack
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      maxHeight={maxHeight}
      zIndex={zIndex}
      loading={busy}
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
      rightContent={busy ? undefined : stack.rightFooter ?? undefined}
      actions={busy ? undefined : stack.headerActions}
      footer={stack.footer ? <div className="flex items-center">{stack.footer}</div> : undefined}
    >
      <StackBodyPad surface="sheet">{children}</StackBodyPad>
    </Sheet>
  )
}

export function PaneStack({
  isOpen, onClose, initial, screens, navRef, loading, busy, maxHeight = 70, zIndex = 1250, desktopZIndex, width,
}: PaneStackProps) {
  const isMobile = useIsMobile()
  const host = usePaneHost()
  const stack = useStack({ isOpen, initial, screens, navRef })
  useEscBackout(!isMobile && !host && isOpen && !loading && !busy, () => (stack.onBack ?? onClose)())

  if (!stack.hasScreen) return null

  if (isMobile) {
    return (
      <StackSheet stack={stack} isOpen={isOpen} onClose={onClose} maxHeight={maxHeight} zIndex={zIndex} busy={busy}>
        {stackBody(stack, loading)}
      </StackSheet>
    )
  }

  if (host) {
    return isOpen ? <PaneStackPublisher host={host} onClose={onClose} stack={stack} loading={loading} busy={busy} /> : null
  }

  return (
    <PaneCard
      isOpen={isOpen}
      onClose={onClose}
      closeOnEsc={false}
      title={stack.title ?? ''}
      onBack={stack.onBack}
      leading={stack.headerLeft}
      actions={busy ? undefined : stack.headerActions}
      footer={busy ? undefined : paneFooter(stack)}
      width={width}
      zIndex={desktopZIndex}
      loading={busy}
    >
      <StackBodyPad>{stackBody(stack, loading)}</StackBodyPad>
    </PaneCard>
  )
}
