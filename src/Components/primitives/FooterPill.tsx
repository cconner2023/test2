import { Children, type ReactNode } from 'react'

interface FooterPillProps {
  side?: 'left' | 'right'
  className?: string
  children: ReactNode
}

export function FooterPill({ side = 'left', className = '', children }: FooterPillProps) {
  if (import.meta.env.DEV && side === 'right') {
    const count = Children.toArray(children).filter(Boolean).length
    if (count > 1) {
      console.warn(
        `[FooterPill] right slot holds one primary action, got ${count}. ` +
        'Move the rest to the left slot or the header ellipsis.',
      )
    }
  }
  return (
    <div
      className={`flex items-center ${side === 'left' ? 'gap-1' : ''} rounded-2xl px-1.5 py-1.5 bg-themewhite3 ${className}`}
    >
      {children}
    </div>
  )
}
