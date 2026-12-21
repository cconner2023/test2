import type { HTMLAttributes, ReactNode, Ref } from 'react'
import { INSET } from '@/Components/primitives/rowDensity'


interface HeaderProps {
    children: ReactNode
    trailing?: ReactNode
    action?: ReactNode
}

const SECTION_LABEL = 'text-[9pt] font-semibold text-primary uppercase tracking-wider'
const PAGE_LABEL = 'text-[9pt] font-semibold text-tertiary uppercase tracking-widest'

function HeaderRow({ labelCx, children, trailing, action }: HeaderProps & { labelCx: string }) {
    const label = <p className={`${labelCx} ${action == null ? 'mb-2' : ''}`}>{children}</p>
    if (action == null) {
        if (trailing == null) return label
        return <div className="flex items-baseline gap-2">{label}{trailing}</div>
    }
    return (
        <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-baseline gap-2 min-w-0">{label}{trailing}</div>
            {action}
        </div>
    )
}

export function SectionHeader({ children, trailing, action }: HeaderProps) {
    return <HeaderRow labelCx={SECTION_LABEL} trailing={trailing} action={action}>{children}</HeaderRow>
}

export function PageSectionHeader({ children, trailing, action }: HeaderProps) {
    return <HeaderRow labelCx={PAGE_LABEL} trailing={trailing} action={action}>{children}</HeaderRow>
}

export const BAND_H = 'h-9'

const BAND_LABEL = 'text-[9pt] font-semibold text-tertiary uppercase tracking-wider truncate'

export function BandHeader({ children, className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div {...rest} className={`${BAND_H} flex items-center min-w-0 border-b border-primary/10 ${className}`}>
            <span className={BAND_LABEL}>{children}</span>
        </div>
    )
}

export function CardLabel({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div>
            <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-wider mb-0.5">{label}</p>
            {children}
        </div>
    )
}

export function ListGroupLabel({ children, inset = true }: { children: ReactNode; inset?: boolean }) {
    return (
        <p className={`text-[9pt] font-semibold text-tertiary uppercase tracking-wider ${
            inset ? `${INSET} pt-3 pb-1` : 'mb-1.5'
        }`}>
            {children}
        </p>
    )
}

const CARD_GROUP_BAND = `w-full flex items-center gap-2 py-2 ${INSET} text-left bg-secondary/5 border-primary/5`

export function CardGroupBand({ children, first = false, onClick, ariaLabel }: {
    children: ReactNode
    first?: boolean
    onClick?: () => void
    ariaLabel?: string
}) {
    const border = first ? 'border-b' : 'border-y'
    const label = (
        <span className="flex-1 min-w-0 truncate text-[9pt] font-medium text-tertiary uppercase tracking-wide">
            {children}
        </span>
    )
    if (!onClick) return <div className={`${CARD_GROUP_BAND} ${border}`}>{label}</div>
    return (
        <button
            type="button"
            aria-label={ariaLabel}
            onClick={onClick}
            className={`${CARD_GROUP_BAND} ${border} active:scale-[0.99] hover:bg-themeblue2/5 transition-all`}
        >
            {label}
        </button>
    )
}

interface SectionProps {
    title: string
    count?: number
    action?: ReactNode
    children: ReactNode
    className?: string
}

export function Section({ title, count, action, children, className = 'mb-5' }: SectionProps) {
    return (
        <div className={className}>
            <SectionHeader
                action={action}
                trailing={count != null ? <span className="text-[9pt] text-tertiary">{count}</span> : undefined}
            >
                {title}
            </SectionHeader>
            {children}
        </div>
    )
}

interface SectionCardProps {
    children: ReactNode
    className?: string
    onClick?: () => void
    ref?: Ref<HTMLDivElement>
}

export function SectionCard({ children, className, onClick, ref }: SectionCardProps) {
    const classes = `rounded-2xl bg-themewhite2 overflow-hidden ${className ?? ''}`
    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                className={`w-full text-left transition-all hover:bg-themeblue2/5 active:scale-[0.99] ${classes}`}
            >
                {children}
            </button>
        )
    }
    return <div ref={ref} className={classes}>{children}</div>
}
