import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

interface HeaderSlotView {
  node: ReactNode
  menu: ContextMenuItem[]
}

export interface HeaderSlotStore {
  get: () => HeaderSlotView
  set: (view: HeaderSlotView) => void
  subscribe: (fn: () => void) => () => void
}

const EMPTY: HeaderSlotView = { node: null, menu: [] }

export function createHeaderSlotStore(): HeaderSlotStore {
  let view = EMPTY
  const subs = new Set<() => void>()
  return {
    get: () => view,
    set: (next) => { view = next; subs.forEach((fn) => fn()) },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }
}

export function useHeaderSlotStore(): HeaderSlotStore {
  const [store] = useState(createHeaderSlotStore)
  return store
}

export const HeaderSlotContext = createContext<HeaderSlotStore | null>(null)

export function usePublishHeaderActions(node: ReactNode, menu: ContextMenuItem[] = []) {
  const store = useContext(HeaderSlotContext)
  useLayoutEffect(() => {
    if (!store) return
    return () => store.set(EMPTY)
  }, [store])
  useLayoutEffect(() => { store?.set({ node, menu }) })
}

export function HeaderSlotOutlet({ store }: { store: HeaderSlotStore }) {
  const { node } = useSyncExternalStore(store.subscribe, store.get)
  return <>{node}</>
}

export function HeaderSlotMenu({ store, align }: { store: HeaderSlotStore; align: 'left' | 'right' }) {
  const { menu } = useSyncExternalStore(store.subscribe, store.get)
  return <OverlayHeaderMenu items={menu} align={align} />
}
