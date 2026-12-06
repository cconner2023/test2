import { ChevronRight } from 'lucide-react'
import { lastActiveColor } from './Admin/adminUtils'

// ─── Types ────────────────────────────────────────────────────────────

interface UserRowProps {
  firstName?: string | null
  lastName?: string | null
  middleInitial?: string | null
  rank?: string | null
  /** ISO timestamp — drives activity dot color */
  lastActiveAt?: string | null

  /** Rendered below the name. Caller builds context-appropriate content. */
  subtitle?: string
  /** Show the colored activity dot (default true) */
  showActivityDot?: boolean
  /** Show a trailing chevron (default true) */
  showChevron?: boolean
  /** Custom content rendered to the right of the name/subtitle block */
  right?: React.ReactNode
  /** Extra content rendered below the subtitle, inside the text block (e.g. role badges) */
  meta?: React.ReactNode

  onClick?: () => void
  className?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────

export function formatUserName(
  rank: string | null | undefined,
  firstName: string | null | undefined,
  middleInitial: string | null | undefined,
  lastName: string | null | undefined,
): string {
  return [rank, firstName, middleInitial, lastName]
    .filter(Boolean)
    .join(' ')
}

// ─── Component ────────────────────────────────────────────────────────

export function UserRow({
  firstName,
  lastName,
  middleInitial,
  rank,
  lastActiveAt,
  subtitle,
  showActivityDot = true,
  showChevron = true,
  right,
  meta,
  onClick,
  className,
}: UserRowProps) {
  const name = formatUserName(rank, firstName, middleInitial, lastName)

  const content = (
    <>
      {showActivityDot && (
        <span className={`shrink-0 w-2 h-2 rounded-full ${lastActiveColor(lastActiveAt ?? null)}`} />
      )}

      {/* Name + subtitle */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-primary truncate">
          {name || '\u00A0'}
        </p>
        {subtitle && (
          <p className="text-[9pt] text-tertiary mt-0.5 line-clamp-2">
            {subtitle}
          </p>
        )}
        {meta && <div className="mt-1">{meta}</div>}
      </div>

      {/* Right slot */}
      {right}

      {/* Chevron */}
      {showChevron && (
        <ChevronRight size={16} className="text-tertiary shrink-0" />
      )}
    </>
  )

  const baseClass = `flex items-center gap-3 px-4 py-3.5${className ? ` ${className}` : ''}`

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} w-full text-left transition-all active:scale-95 hover:bg-themeblue2/5`}
      >
        {content}
      </button>
    )
  }

  return <div className={baseClass}>{content}</div>
}
