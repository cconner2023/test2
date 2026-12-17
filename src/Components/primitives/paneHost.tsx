import { createContext, useContext, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import { PaneCard, type PaneCardProps } from '@/Components/primitives/PaneCard'


interface PaneHostView {
  title: string
  titleNode?: ReactNode
  hideClose?: boolean
  width?: number
  eyebrow?: ReactNode
  subtitle?: ReactNode
  onBack?: () => void
  leading?: ReactNode
  rightContent?: ReactNode
  loading?: boolean
  actions?: ReactNode
  footer?: ReactNode
  watermark?: ReactNode
  body: ReactNode
  onClose: () => void
}

interface PaneHostStore {
  get: () => PaneHostView | null
  set: (view: PaneHostView | null) => void
  subscribe: (fn: () => void) => () => void
}

export function createPaneHostStore(): PaneHostStore {
  let view: PaneHostView | null = null
  const subs = new Set<() => void>()
  return {
    get: () => view,
    set: (next) => { view = next; subs.forEach((fn) => fn()) },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }
}

export interface PaneHost {
  store: PaneHostStore
  onActiveChange: (active: boolean) => void
}

export const PaneHostContext = createContext<PaneHost | null>(null)
export const usePaneHost = () => useContext(PaneHostContext)

export function usePublishToPaneHost(host: PaneHost, view: PaneHostView) {
  const { store, onActiveChange } = host
  useLayoutEffect(() => {
    onActiveChange(true)
    return () => { onActiveChange(false); store.set(null) }
  }, [store, onActiveChange])
  useLayoutEffect(() => { store.set(view) })
}

type FallbackCard = Pick<PaneCardProps, 'title' | 'onClose' | 'actions' | 'children'> & { isOpen: boolean }

type HostedPlacement = Pick<PaneCardProps, 'side' | 'inset' | 'width' | 'zIndex' | 'hidden' | 'offsetY'>

export function HostedPaneCard({ store, fallback, ...placement }: { store: PaneHostStore; fallback: FallbackCard } & HostedPlacement) {
  const view = useSyncExternalStore(store.subscribe, store.get)
  if (view) {
    return (
      <PaneCard
        isOpen
        onClose={view.onClose}
        closeOnEsc={false}
        title={view.title}
        titleNode={view.titleNode}
        hideClose={view.hideClose}
        eyebrow={view.eyebrow}
        subtitle={view.subtitle}
        onBack={view.onBack}
        leading={view.leading}
        rightContent={view.rightContent}
        loading={view.loading}
        actions={view.actions}
        footer={view.footer}
        watermark={view.watermark}
        {...placement}
        width={view.width ?? placement.width}
      >
        {view.body}
      </PaneCard>
    )
  }
  return (
    <PaneCard
      isOpen={fallback.isOpen}
      onClose={fallback.onClose}
      title={fallback.title}
      actions={fallback.actions}
      {...placement}
    >
      {fallback.children}
    </PaneCard>
  )
}
