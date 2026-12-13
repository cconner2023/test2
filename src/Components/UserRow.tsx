import { ChevronRight } from 'lucide-react'
import { lastActiveColor } from './Admin/adminUtils'


interface UserRowProps {
  firstName?: string | null
  lastName?: string | null
  middleInitial?: string | null
  rank?: string | null
  lastActiveAt?: string | null

  subtitle?: string
  showActivityDot?: boolean
  showChevron?: boolean
  right?: React.ReactNode
  meta?: React.ReactNode

  onClick?: () => void
  className?: string
}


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

  const identity = (
    <>
      {showActivityDot && (
        <span className={`shrink-0 w-2 h-2 rounded-full ${lastActiveColor(lastActiveAt ?? null)}`} />
      )}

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
    </>
  )

  const baseClass = `flex items-center gap-3 px-3 py-3.5${className ? ` ${className}` : ''}`

  return (
    <div className={`${baseClass}${onClick ? ' transition-colors hover:bg-themeblue2/5' : ''}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="flex items-center gap-3 flex-1 min-w-0 text-left active:opacity-70"
        >
          {identity}
        </button>
      ) : identity}

      {right}

      {showChevron && (
        <ChevronRight size={16} className="text-tertiary shrink-0" />
      )}
    </div>
  )
}
