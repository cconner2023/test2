import type { ReactNode } from 'react'


const READINESS_THRESHOLD = 50

export interface ReadinessTone {
  bar: string
  text: string
  stroke: string
}

export function readinessTone(pct: number, threshold = READINESS_THRESHOLD): ReadinessTone {
  return pct >= threshold
    ? { bar: 'bg-themeblue3/50', text: 'text-themeblue3', stroke: 'stroke-themeblue3' }
    : { bar: 'bg-themeredred', text: 'text-themeredred', stroke: 'stroke-themeredred' }
}

interface FillBarProps {
  percent: number
  label?: string
  value?: ReactNode | null
  threshold?: number
  valueClassName?: string
  valueWidth?: string
  labelWidth?: string
  className?: string
}

export function FillBar({ percent, label, value, threshold = READINESS_THRESHOLD, valueClassName, valueWidth, labelWidth, className }: FillBarProps) {
  const clamped = Math.max(0, Math.min(100, percent))
  const { bar: barColor, text: textColor } = readinessTone(percent, threshold)
  return (
    <div className={`flex items-center gap-2 ${className ?? ''}`}>
      {label && (
        <span className={`text-[9pt] text-tertiary shrink-0 whitespace-nowrap ${labelWidth ?? 'w-18'}`}>
          {label}
        </span>
      )}
      <div
        className="flex-1 h-1.5 rounded-full bg-tertiary/10 overflow-hidden"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${clamped}%` }} />
      </div>
      {value !== null && (
        <span className={`text-[9pt] font-medium text-right tabular-nums shrink-0 ${valueWidth ?? ''} ${valueClassName ?? textColor}`}>
          {value ?? `${percent}%`}
        </span>
      )}
    </div>
  )
}
