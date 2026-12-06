import type { CSSProperties, ReactNode } from 'react'

export type ScanTone = 'neutral' | 'key'

const TONES: Record<ScanTone, string> = {
  neutral: 'border-white/30',
  key: 'border-themeblue2 bg-themeblue2/10',
}

export function ScanFrame({
  tone = 'key',
  pulse = tone === 'key',
  className = '',
  style,
  children,
}: {
  tone?: ScanTone
  pulse?: boolean
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <div
      className={`absolute rounded-lg border-2 pointer-events-none ${TONES[tone]} ${pulse ? 'animate-pulse' : ''} ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

export function ScanSweepLine({ className = '' }: { className?: string }) {
  return <div className={`absolute top-1/2 h-0.5 bg-themeblue2 animate-pulse ${className}`} />
}

export function ScanStatusPill({ at = 'bottom', children }: {
  at?: 'top' | 'bottom'
  children: ReactNode
}) {
  return (
    <div
      className={`absolute ${at === 'top' ? 'top-3' : 'bottom-4'} left-1/2 -translate-x-1/2 bg-black/60 text-white text-[10pt] px-3 py-1.5 rounded-full whitespace-nowrap max-w-[92%] overflow-hidden text-ellipsis`}
    >
      {children}
    </div>
  )
}
