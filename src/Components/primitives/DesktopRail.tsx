import type { ReactNode } from 'react'

export const DESKTOP_RAIL_W = 280
export const PANE_BESIDE_RAIL = DESKTOP_RAIL_W + 12

export function DesktopRail({
    children,
    mdOnly = false,
    className = '',
}: {
    children: ReactNode
    mdOnly?: boolean
    className?: string
}) {
    return (
        <aside
            data-desktop-rail
            style={{ width: DESKTOP_RAIL_W }}
            className={`${mdOnly ? 'hidden md:flex' : 'flex'} flex-col shrink-0 min-h-0 border-r border-primary/10 bg-themewhite ${className}`}
        >
            {children}
        </aside>
    )
}
