import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { AddFab } from '@/Components/primitives/AddFab'
import { useHeldWhileOpen } from '@/Hooks/useHeldWhileOpen'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

export interface PanelAddAction {
  items?: ContextMenuItem[]
  onClick?: () => void
  label?: string
}

interface HeaderSlotView {
  node: ReactNode
  menu: ContextMenuItem[]
  add: PanelAddAction | null
}

export interface HeaderSlotStore {
  get: () => HeaderSlotView
  set: (view: HeaderSlotView) => void
  subscribe: (fn: () => void) => () => void
}

const EMPTY: HeaderSlotView = { node: null, menu: [], add: null }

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

export function usePublishHeaderActions(
  node: ReactNode,
  menu: ContextMenuItem[] = [],
  add: PanelAddAction | null = null,
) {
  const store = useContext(HeaderSlotContext)
  useLayoutEffect(() => {
    if (!store) return
    return () => store.set(EMPTY)
  }, [store])
  useLayoutEffect(() => { store?.set({ node, menu, add }) })
}

export function HeaderSlotOutlet({ store }: { store: HeaderSlotStore }) {
  const { node } = useSyncExternalStore(store.subscribe, store.get)
  return <>{node}</>
}

export function HeaderSlotMenu({ store, align }: { store: HeaderSlotStore; align: 'left' | 'right' }) {
  const { menu } = useSyncExternalStore(store.subscribe, store.get)
  return <OverlayHeaderMenu items={menu} align={align} />
}

export function HeaderSlotAdd({ store }: { store: HeaderSlotStore }) {
  const { add } = useSyncExternalStore(store.subscribe, store.get)
  if (!add) return null
  const items = add.items ?? []
  const label = add.label ?? 'Add'
  if (items.length > 1) return <HeaderMenuPill icon={Plus} label={label} items={items} side="right" />
  const single = add.onClick ?? items[0]?.onAction
  if (!single) return null
  return <PillButton icon={Plus} label={items[0]?.label ?? label} onClick={single} />
}

export function HeaderSlotFab({ store }: { store: HeaderSlotStore }) {
  const { add } = useSyncExternalStore(store.subscribe, store.get)
  const present = !!add
  const held = useHeldWhileOpen(present, add)
  if (!held) return null
  const items = held.items ?? []
  const label = held.label ?? 'Add'
  return (
    <AddFab
      dock="pinned"
      label={items.length === 1 ? items[0].label : label}
      items={items.length > 1 ? items : undefined}
      onClick={items.length > 1 ? undefined : (held.onClick ?? items[0]?.onAction)}
      className={`transition-[opacity,transform] duration-300 ease-[cubic-bezier(.34,1.36,.5,1)] ${
        present ? 'opacity-100 scale-100' : 'opacity-0 scale-90 invisible'
      }`}
    />
  )
}
