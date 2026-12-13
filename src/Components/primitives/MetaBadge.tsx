import type { ReactNode } from 'react'

export function MetaBadge({ children, tone = 'muted' }: {
    children: ReactNode
    tone?: 'muted' | 'accent'
}) {
    return (
        <span className={`text-[9pt] font-semibold uppercase tracking-wide shrink-0 ${
            tone === 'accent' ? 'text-themeblue2' : 'text-tertiary'
        }`}>
            {children}
        </span>
    )
}
