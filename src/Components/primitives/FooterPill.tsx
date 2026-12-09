import { Children, createContext, useContext, type ReactNode } from 'react'
import { HeaderPill, useDesktopChrome } from '@/Components/primitives/HeaderPill'

export const FOOTER_ACTION_MAX = 3

export type FooterSlotMode = 'none' | 'row' | 'header'

const FooterSlotContext = createContext<FooterSlotMode>('none')

export function useFooterSlot(): FooterSlotMode {
  return useContext(FooterSlotContext)
}

export function FooterSlotReset({ children }: { children: ReactNode }) {
  return <FooterSlotContext.Provider value="none">{children}</FooterSlotContext.Provider>
}

interface FooterPillProps {
  side?: 'left' | 'right'
  className?: string
  children: ReactNode
}

export function FooterPill({ side = 'left', className = '', children }: FooterPillProps) {
  const inHeader = useDesktopChrome()

  if (side === 'right') {
    if (import.meta.env.DEV) {
      const count = Children.toArray(children).filter(Boolean).length
      if (count > 1) {
        console.warn(
          `[FooterPill] right slot holds one primary action, got ${count}. ` +
          'Move the rest to the left slot or the header ellipsis.',
        )
      }
    }
    if (inHeader) {
      return (
        <FooterSlotContext.Provider value="header">
          <HeaderPill>{children}</HeaderPill>
        </FooterSlotContext.Provider>
      )
    }
    return (
      <FooterSlotContext.Provider value="none">
        <div className={`flex items-center gap-1 shrink-0 ${className}`}>
          {children}
        </div>
      </FooterSlotContext.Provider>
    )
  }

  if (import.meta.env.DEV) {
    const count = Children.toArray(children).filter(Boolean).length
    if (count > FOOTER_ACTION_MAX) {
      console.warn(
        `[FooterPill] left slot holds ${count} actions, past the ${FOOTER_ACTION_MAX} cap. ` +
        'Hand them to FooterActions as items — it collapses them into one menu row.',
      )
    }
  }

  return (
    <FooterSlotContext.Provider value="row">
      <div className={`flex-1 min-w-0 flex flex-col divide-y divide-primary/6 ${className}`}>
        {children}
      </div>
    </FooterSlotContext.Provider>
  )
}
