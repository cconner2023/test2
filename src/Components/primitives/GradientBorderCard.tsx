import type { HTMLAttributes, ReactNode } from 'react'
import { useId } from 'react'

const SWEEP_STOPS: Array<[number, number]> = [
  [0, 45],
  [48, 10],
  [100, 20],
]

export interface GradientBorderCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'style' | 'children'> {
  accent?: string
  radius?: number
  shadow?: 'none' | 'sm' | 'lg'
  faceClassName?: string
  children: ReactNode
}

function sweep(accent: string): string {
  const tint = (pct: number) => `color-mix(in srgb, var(--color-${accent}) ${pct}%, transparent)`
  const stops = SWEEP_STOPS.map(([at, pct]) => `${tint(pct)} ${at}%`).join(', ')
  return `linear-gradient(145deg, ${stops})`
}

export interface GradientDashedBorderProps {
  radius?: number
  dash?: string
  strokeWidth?: number
  className?: string
}

export function GradientDashedBorder({
  radius = 16,
  dash = '5 4',
  strokeWidth = 1,
  className = '',
}: GradientDashedBorderProps) {
  const gid = `gdb-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg aria-hidden className={`pointer-events-none absolute inset-0 w-full h-full overflow-visible ${className}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0.7" y2="1">
          {SWEEP_STOPS.map(([at, pct]) => (
            <stop key={at} offset={`${at}%`} stopColor="currentColor" stopOpacity={pct / 100} />
          ))}
        </linearGradient>
      </defs>
      <rect
        x={strokeWidth / 2}
        y={strokeWidth / 2}
        rx={radius}
        ry={radius}
        fill="none"
        stroke={`url(#${gid})`}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        style={{ width: `calc(100% - ${strokeWidth}px)`, height: `calc(100% - ${strokeWidth}px)` }}
      />
    </svg>
  )
}

export function GradientBorderCard({
  accent = 'themeblue3',
  radius = 16,
  shadow = 'sm',
  className = '',
  faceClassName = 'bg-themewhite2',
  children,
  ...rest
}: GradientBorderCardProps) {
  const shadowCx = shadow === 'none' ? '' : shadow === 'lg' ? 'shadow-lg' : 'shadow-sm'
  return (
    <div
      className={`p-px w-full ${shadowCx} ${className}`}
      style={{ borderRadius: radius + 1, backgroundImage: sweep(accent) }}
      {...rest}
    >
      <div
        className={`flex flex-col w-full overflow-hidden ${faceClassName}`}
        style={{ borderRadius: radius }}
      >
        {children}
      </div>
    </div>
  )
}
