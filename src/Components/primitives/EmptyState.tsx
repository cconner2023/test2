import type { ReactNode } from 'react'
import { useRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { GradientDashedBorder } from './GradientBorderCard'

interface EmptyStateAction {
    icon: LucideIcon
    label: string
    onClick: (anchor: HTMLElement) => void
}

interface EmptyStateProps {
    variant?: 'card' | 'gate' | 'surface'
    surface?: 'drawer' | 'sheet' | 'overlay'
    icon?: ReactNode
    title: string
    subtitle?: string
    action?: EmptyStateAction
    onTap?: () => void
    className?: string
    bordered?: boolean
}

export const EmptyState = ({
    variant = 'card',
    surface = 'drawer',
    icon,
    title,
    subtitle,
    action,
    onTap,
    className = '',
    bordered = true,
}: EmptyStateProps) => {
    const anchorRef = useRef<HTMLButtonElement>(null)

    if (variant === 'gate') {
        return (
            <div className={`flex flex-col items-center justify-center px-4 py-8 ${className}`}>
                {icon && <div className="text-tertiary mb-3">{icon}</div>}
                <p className="text-[11pt] font-semibold text-secondary text-center">{title}</p>
                {subtitle && <p className="mt-1 text-[10pt] text-tertiary text-center">{subtitle}</p>}
            </div>
        )
    }

    if (variant === 'surface') {
        const column = `flex flex-col items-center gap-2.5 px-6 text-tertiary ${className}`
        const body = (
            <>
                {icon}
                <div className="flex flex-col items-center gap-1">
                    <p className="text-[11pt] font-semibold text-secondary text-center">{title}</p>
                    {subtitle && <p className="text-[10pt] text-tertiary text-center">{subtitle}</p>}
                </div>
            </>
        )
        return onTap ? (
            <button
                type="button"
                onClick={onTap}
                className={`${column} active:scale-95 transition-transform`}
            >
                {body}
            </button>
        ) : (
            <div className={column}>{body}</div>
        )
    }

    if (action) {
        const Glyph = action.icon

        if (surface === 'sheet') {
            return (
                <div className={`px-4 py-8 text-center text-[10pt] text-tertiary ${className}`}>
                    {title}
                </div>
            )
        }

        return (
            <button
                ref={anchorRef}
                onClick={() => anchorRef.current && action.onClick(anchorRef.current)}
                aria-label={action.label}
                className={`relative flex items-center justify-center gap-1.5 w-full py-3 rounded-2xl text-themeblue2 text-[10pt] font-medium hover:text-primary hover:bg-themeblue2/5 active:text-primary active:scale-[0.98] transition-all ${className}`}
            >
                <GradientDashedBorder radius={16} />
                <Glyph className="w-4 h-4" />
            </button>
        )
    }

    const row = (
        <div className="flex items-center gap-3 px-4 py-3 min-h-[3.75rem]">
            <p className="text-[10pt] text-tertiary flex-1 text-center">{title}</p>
        </div>
    )
    return (
        <div className={`relative ${className}`}>
            {bordered ? (
                <div className="rounded-2xl border border-themeblue3/10 bg-themewhite2 overflow-hidden">
                    {row}
                </div>
            ) : row}
        </div>
    )
}
