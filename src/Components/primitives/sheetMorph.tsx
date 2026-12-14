import { useSyncExternalStore, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { SURFACE } from '@/Components/primitives/BaseOverlay'

interface SheetMorphView {
  title?: string
  onBack: () => void
  onClose: () => void
  headerActions?: ReactNode
  headerLeft?: ReactNode
  rightFooter?: ReactNode
  footer?: ReactNode
  body: ReactNode
}

export interface SheetMorphStore {
  get: () => SheetMorphView | null
  set: (view: SheetMorphView | null) => void
  subscribe: (fn: () => void) => () => void
}

export function createSheetMorphStore(): SheetMorphStore {
  let view: SheetMorphView | null = null
  const subs = new Set<() => void>()
  return {
    get: () => view,
    set: (next) => { view = next; subs.forEach((fn) => fn()) },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }
}

type Part = 'back' | 'title' | 'actions' | 'right' | 'footer' | 'body'

export function SheetMorphSlot({ store, part }: { store: SheetMorphStore; part: Part }) {
  const view = useSyncExternalStore(store.subscribe, store.get)
  if (!view) return null
  switch (part) {
    case 'back':
      return (
        <div className="flex items-center gap-2">
          <HeaderPill><PillButton icon={ChevronLeft} iconSize={18} onClick={view.onBack} label="Back" /></HeaderPill>
          {view.headerLeft}
        </div>
      )
    case 'title':
      return <span className={`block ${SURFACE.TITLE.sheet}`}>{view.title}</span>
    case 'actions':
      return <>{view.headerActions}</>
    case 'right':
      return <>{view.rightFooter}</>
    case 'footer':
      return <>{view.footer}</>
    case 'body':
      return <>{view.body}</>
  }
}
