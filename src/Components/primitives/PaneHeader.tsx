import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill'
import { HEADER_INSET } from '@/Components/primitives/rowDensity'
import { SURFACE } from '@/Components/primitives/BaseOverlay'

interface PaneHeaderProps {
    title?: ReactNode
    titleNode?: ReactNode
    eyebrow?: ReactNode
    subtitle?: ReactNode
    onBack?: () => void
    backLabel?: string
    leading?: ReactNode
    actions?: ReactNode
    variant?: 'pane' | 'sheet'
    className?: string
}

export function PaneHeader({
    title,
    titleNode,
    eyebrow,
    subtitle,
    onBack,
    backLabel = 'Back',
    leading,
    actions,
    variant = 'pane',
    className = '',
}: PaneHeaderProps) {
    const hasLabel = title != null || eyebrow != null || subtitle != null

    return (
        <div className={`shrink-0 flex items-center gap-2 ${HEADER_INSET} ${SURFACE.HEADER_PAD[variant]} ${SURFACE.DIVIDER} ${className}`}>
            {onBack && (
                <button
                    type="button"
                    onClick={onBack}
                    aria-label={backLabel}
                    className={`relative w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all ${TOUCH_HIT}`}
                >
                    <ChevronLeft size={20} />
                </button>
            )}
            {leading}
            {titleNode != null ? (
                <div className="flex-1 min-w-0">{titleNode}</div>
            ) : hasLabel ? (
                <div className="flex-1 min-w-0">
                    {eyebrow != null && <div className={`${SURFACE.CAPTION} mb-0.5`}>{eyebrow}</div>}
                    {title != null && <div className={SURFACE.TITLE[variant]}>{title}</div>}
                    {subtitle != null && <div className={`${SURFACE.CAPTION} mt-0.5`}>{subtitle}</div>}
                </div>
            ) : (
                <div className="flex-1" />
            )}
            {actions}
        </div>
    )
}
