import type { ReactNode } from 'react'

/** The one desktop left-rail width. Every split view uses it. */
const DESKTOP_RAIL_W = 280

/**
 * THE desktop left rail container (Calendar, Map, Property, Tracking Board,
 * Messaging, Training, TC3, User Guide). One width, one hairline, one surface.
 * Callers compose the contents: their own list/scroller. The panel's search is
 * not in here — it rides the drawer header as BaseDrawer's `header.search`.
 *
 * `mdOnly` hides the rail below md for callers that render it unconditionally
 * and rely on CSS breakpoints (Messaging) rather than an isMobile branch.
 */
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
            style={{ width: DESKTOP_RAIL_W }}
            className={`${mdOnly ? 'hidden md:flex' : 'flex'} flex-col shrink-0 min-h-0 border-r border-primary/10 bg-themewhite ${className}`}
        >
            {children}
        </aside>
    )
}
