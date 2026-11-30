import { useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'

interface ScrimProps {
    /** Fade progress, 0 -> 1. Must be exactly 1 at rest, or the blur degrades.
     *  Drag-driven surfaces pass their travel fraction here. */
    progress: number
    /** Named construction. 'blur' (default) = 70% themewhite + 6px blur, every
     *  backdrop. 'peek' = 20% black + 2px blur, AnchoredMenu lifted-row peek only. */
    variant?: 'blur' | 'peek'
    /** 'fixed' (default) covers the viewport; 'absolute' scopes to the nearest
     *  positioned ancestor — use inside an already-portaled container.
     *  Ignored under scope='app', which pins to the measured app rect. */
    position?: 'fixed' | 'absolute'
    /** 'app' (default) clamps the scrim to the app shell's box. 'container'
     *  leaves positioning to the caller — only for scrims whose ancestor
     *  already bounds them to the app. */
    scope?: 'app' | 'container'
    /** Numeric z-index (inline). Prefer this. */
    zIndex?: number
    /** Tailwind z-index class, for consumers that thread one (e.g. BaseDrawer's `z-60`). */
    zIndexClass?: string
    /** Tap handler. Omit for a non-dismissing (blocking) scrim. */
    onClick?: () => void
    /** When false the scrim ignores pointer events entirely — a purely visual
     *  backdrop over a surface that must stay interactive. Default true. */
    interactive?: boolean
    /** CSS transition for the fade. Pass 'none' while dragging. */
    transition?: string
    /** Escape hatch for layout-only classes. Never pass colour or blur here. */
    className?: string
    style?: CSSProperties
}

/** Live rect of the app shell, or null when it isn't in the tree (public
 *  routes render outside it) — callers fall back to their own positioning. */
function useAppRect(enabled: boolean) {
    const [rect, setRect] = useState<DOMRect | null>(null)
    useLayoutEffect(() => {
        const el = enabled ? document.getElementById('app-drawer-root') : null
        if (!el) {
            setRect(null)
            return
        }
        const measure = () => setRect(el.getBoundingClientRect())
        measure()
        // Size changes come from the element; position changes only from the
        // window (the shell is centred), so both need watching.
        const observer = new ResizeObserver(measure)
        observer.observe(el)
        window.addEventListener('resize', measure)
        return () => {
            observer.disconnect()
            window.removeEventListener('resize', measure)
        }
    }, [enabled])
    return rect
}

export function Scrim({
    progress,
    variant = 'blur',
    position = 'fixed',
    scope = 'app',
    zIndex,
    zIndexClass = '',
    onClick,
    interactive = true,
    transition = 'opacity 300ms ease-out',
    className = '',
    style,
}: ScrimProps) {
    const shown = progress > 0
    const paint = variant === 'peek'
        ? 'bg-black/20 backdrop-blur-[2px]'
        : 'bg-themewhite/70 backdrop-blur-[6px]'
    const appRect = useAppRect(scope === 'app')
    const box = appRect
        ? { position: 'fixed' as const, top: appRect.top, left: appRect.left, width: appRect.width, height: appRect.height }
        : null
    return (
        <div
            className={`${box ? 'md:rounded-md' : `${position} inset-0`} ${zIndexClass} ${paint} ${className}`}
            style={{
                ...box,
                opacity: Math.max(0, Math.min(1, progress)),
                transition,
                pointerEvents: interactive && shown ? 'auto' : 'none',
                ...(zIndex !== undefined ? { zIndex } : {}),
                ...style,
            }}
            onClick={onClick}
        />
    )
}
