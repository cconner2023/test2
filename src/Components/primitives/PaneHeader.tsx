import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill'

interface PaneHeaderProps {
    /** Primary label. Omit (with no eyebrow/subtitle) for a title-less row — an
     *  edit mode whose body input owns the name, e.g. the map FeatureEditor. */
    title?: ReactNode
    /** Above the title: a breadcrumb node, or a string rendered as dense caption text. */
    eyebrow?: ReactNode
    /** Below the title, same caption treatment as a string eyebrow. */
    subtitle?: ReactNode
    /** Renders a leading ChevronLeft that pops one layer. Omit for a root pane. */
    onBack?: () => void
    backLabel?: string
    /** Between the back button and the title — a menu trigger or a lone action. */
    leading?: ReactNode
    /** Right edge. Pass a `<HeaderPill>`; PaneHeader does not wrap it, so the
     *  pill's own multi-child detection keeps working. */
    actions?: ReactNode
    className?: string
}

const CAPTION = 'truncate text-[9pt] text-tertiary'

export function PaneHeader({
    title,
    eyebrow,
    subtitle,
    onBack,
    backLabel = 'Back',
    leading,
    actions,
    className = '',
}: PaneHeaderProps) {
    const hasLabel = title != null || eyebrow != null || subtitle != null

    return (
        <div className={`shrink-0 flex items-center gap-2 px-3 py-2 border-b border-tertiary/10 ${className}`}>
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
            {hasLabel ? (
                <div className="flex-1 min-w-0">
                    {eyebrow != null && <div className={`${CAPTION} mb-0.5`}>{eyebrow}</div>}
                    {title != null && <div className="truncate text-[10pt] font-semibold text-primary">{title}</div>}
                    {subtitle != null && <div className={`${CAPTION} mt-0.5`}>{subtitle}</div>}
                </div>
            ) : (
                <div className="flex-1" />
            )}
            {actions}
        </div>
    )
}
