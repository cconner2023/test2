import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function SearchCancelButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClick}
            className="w-10 h-10 rounded-full flex items-center justify-center bg-tertiary/10 active:scale-95 shrink-0"
            aria-label="Cancel search"
        >
            <X size={18} className="text-tertiary" />
        </button>
    )
}

export function SearchDropdownCard({
    children,
    className = '',
    ariaLabel = 'Search results',
    header,
    footer,
    selfScroll = false,
}: {
    children: ReactNode
    className?: string
    ariaLabel?: string
    selfScroll?: boolean
    header?: ReactNode
    footer?: ReactNode
}) {
    return (
        <div
            className={`flex flex-col max-h-[min(70vh,560px)] rounded-2xl bg-themewhite3 border border-primary/15 shadow-xl overflow-hidden animate-surface-in-down ${className}`}
            aria-label={ariaLabel}
        >
            {header && <div className="shrink-0">{header}</div>}
            {selfScroll
                ? <div className="flex flex-col flex-1 min-h-0">{children}</div>
                : <div className={`min-h-0 overflow-y-auto overscroll-contain ${header ? '' : 'py-1'}`}>{children}</div>}
            {footer && <div className="shrink-0">{footer}</div>}
        </div>
    )
}

export function SearchDropdownGroup({ title, trailing, children }: { title: string; trailing?: ReactNode; children: ReactNode }) {
    return (
        <div className="py-1">
            <div className="flex items-center gap-2 px-4 pt-1.5 pb-1">
                <p className="flex-1 text-[9pt] font-semibold text-tertiary uppercase tracking-wider">{title}</p>
                {trailing}
            </div>
            {children}
        </div>
    )
}
