import type { ReactNode } from 'react'
import { Pencil, type LucideIcon } from 'lucide-react'
import { FillBar } from '@/Components/primitives/FillBar'

export interface SubjectCardProps {
  icon: ReactNode
  title: string
  subtitle?: ReactNode
  readinessPercent?: number
  stat?: { title?: string; label: string; percent: number; value?: string }
  onActivate?: (rect: DOMRect) => void
  actionIcon?: LucideIcon
  actionLabel?: string
  active?: boolean
  coverHeightClass?: string
  coverLeft?: ReactNode
  coverRight?: ReactNode
  stickyCover?: boolean
}

export function SubjectCard({
  icon,
  title,
  subtitle,
  readinessPercent,
  onActivate,
  actionIcon: ActionIcon = Pencil,
  actionLabel = 'Edit',
  active = false,
  coverHeightClass = 'h-20',
  coverLeft,
  coverRight,
  stickyCover = false,
  stat,
}: SubjectCardProps) {
  const headerAction = coverRight ?? (onActivate ? (
    <button
      type="button"
      onClick={(e) => onActivate(e.currentTarget.getBoundingClientRect())}
      aria-label={actionLabel}
      title={actionLabel}
      className="w-8 h-8 flex items-center justify-center text-tertiary
        hover:text-primary active:scale-95 transition-all"
    >
      <ActionIcon size={16} />
    </button>
  ) : null)

  return (
    <>
      <div
        className={`animate-AppearIn ${
          stickyCover
            ? 'sticky top-0 z-20 px-3 pt-[max(0.75rem,var(--sat,0px))] bg-themewhite'
            : 'px-3'
        }`}
      >
        {(coverLeft || headerAction) && (
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">{coverLeft}</div>
            <div className="flex items-center gap-2 shrink-0">{headerAction}</div>
          </div>
        )}

        <div
          className={`relative ${coverHeightClass} rounded-xl bg-gradient-to-b transition-colors ${
            active ? 'from-themeblue3/30 to-themeblue3/12' : 'from-themeblue3/18 to-themewhite2'
          }`}
        >
          <div className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2">
            <div className="w-[72px] h-[72px] rounded-full bg-themewhite flex items-center justify-center">
              {icon}
            </div>
          </div>
        </div>
      </div>

      <div className="pb-4 animate-AppearIn">
        <div className="px-4 pt-11 text-center">
          <p className="text-[10pt] font-semibold text-primary truncate">{title}</p>
          {subtitle != null &&
            (typeof subtitle === 'string' ? (
              <p className="text-[9pt] text-tertiary truncate">{subtitle}</p>
            ) : (
              subtitle
            ))}
        </div>

        {stat ? (
          <div className="mt-3 px-4">
            {stat.title && (
              <p className="text-[10pt] font-medium text-primary text-center mb-2">{stat.title}</p>
            )}
            <FillBar
              label={stat.label}
              labelWidth="w-auto"
              percent={stat.percent}
              value={stat.value}
            />
          </div>
        ) : (
          readinessPercent != null && (
            <div className="flex flex-col gap-1.5 mt-3 px-4">
              <FillBar label="Readiness" percent={readinessPercent} />
            </div>
          )
        )}
      </div>
    </>
  )
}
