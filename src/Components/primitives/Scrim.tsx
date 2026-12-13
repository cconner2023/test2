import { useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'

interface ScrimProps {
    progress: number
    variant?: 'blur' | 'peek'
    position?: 'fixed' | 'absolute'
    scope?: 'app' | 'container'
    zIndex?: number
    zIndexClass?: string
    onClick?: () => void
    interactive?: boolean
    transition?: string
    className?: string
    style?: CSSProperties
}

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
