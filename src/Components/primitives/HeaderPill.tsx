import { RefreshCw, type LucideIcon } from 'lucide-react'
import { Children, createContext, useContext, type MouseEvent, type ReactNode } from 'react'
import { useIsMobile } from '@/Hooks/useIsMobile'

const ForceDesktopChrome = createContext(false)
export function DesktopChrome({ children }: { children: ReactNode }) {
    return <ForceDesktopChrome.Provider value={true}>{children}</ForceDesktopChrome.Provider>
}

export function useDesktopChrome(): boolean {
    return useContext(ForceDesktopChrome)
}

export const TOUCH_HIT = "before:content-[''] before:absolute before:left-1/2 before:top-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:w-11 before:h-11 before:rounded-full"

type AccentTone = 'success' | 'info' | 'danger'

const ACCENT_CIRCLE: Record<AccentTone, string> = {
    success: 'bg-themegreen text-white',
    info: 'bg-themeblue3 text-white',
    danger: 'bg-themeredred text-white',
}
const ACCENT_TEXT: Record<AccentTone, string> = {
    success: 'text-themegreen',
    info: 'text-themeblue3',
    danger: 'text-themeredred',
}
const ACCENT_UNDERLINE: Record<AccentTone, string> = {
    success: 'bg-themegreen',
    info: 'bg-themeblue3',
    danger: 'bg-themeredred',
}

interface PillButtonProps {
    icon: LucideIcon
    onClick: (e: MouseEvent<HTMLButtonElement>) => void
    label: string
    variant?: 'default' | 'danger'
    iconSize?: number
    compact?: boolean
    busy?: boolean
    circleBg?: string
    accent?: AccentTone
    hit?: boolean
}

export function PillButton({ icon: Icon, onClick, label, variant = 'default', iconSize, compact, busy, circleBg, accent, hit }: PillButtonProps) {
    const forceDesktop = useContext(ForceDesktopChrome)
    const touch = useIsMobile()
    const isMobile = touch && !forceDesktop
    const size = touch ? 'w-11 h-11' : `${compact ? 'w-8 h-8' : 'w-9 h-9'} ${hit ? TOUCH_HIT : 'z-[1]'}`
    const resolvedIconSize = iconSize ?? (compact ? (touch ? 20 : 18) : (touch ? 22 : 20))

    const Glyph = busy ? RefreshCw : Icon
    const useUnderline = accent && !isMobile
    const accentCircle = accent && isMobile ? ACCENT_CIRCLE[accent] : ''
    const accentText = useUnderline ? ACCENT_TEXT[accent] : ''

    const color = (circleBg || accent)
        ? accentText
        : variant === 'danger'
            ? 'text-themeredred hover:text-themeredred/80'
            : 'text-tertiary hover:text-primary'

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={busy}
            aria-busy={busy || undefined}
            className={`${size} rounded-full flex items-center justify-center active:scale-95 transition-all duration-200 relative ${color} ${busy ? 'pointer-events-none' : ''}`}
            aria-label={label}
            title={label}
        >
            {circleBg ? (
                <div className={`w-full h-full rounded-full flex items-center justify-center ${circleBg}`}>
                    <Glyph className={busy ? 'animate-spin' : undefined} style={{ width: resolvedIconSize, height: resolvedIconSize }} />
                </div>
            ) : accentCircle ? (
                <div className={`w-full h-full rounded-full flex items-center justify-center ${accentCircle}`}>
                    <Glyph className={busy ? 'animate-spin' : undefined} style={{ width: resolvedIconSize, height: resolvedIconSize }} />
                </div>
            ) : (
                <>
                    <Glyph className={busy ? 'animate-spin' : undefined} style={{ width: resolvedIconSize, height: resolvedIconSize }} />
                    {useUnderline && (
                        <span className={`absolute left-1/2 -translate-x-1/2 bottom-1 h-[2px] w-5 rounded-full ${ACCENT_UNDERLINE[accent]}`} />
                    )}
                </>
            )}
        </button>
    )
}

export function HeaderPill({ children, multi }: { children: ReactNode; multi?: boolean }) {
    const forceDesktop = useContext(ForceDesktopChrome)
    const isMobile = useIsMobile() && !forceDesktop
    const isMulti = multi ?? Children.toArray(children).filter(Boolean).length > 1

    if (!isMobile) return <div className="flex items-center gap-0.5">{children}</div>

    return (
        <div className={isMulti
            ? 'rounded-full bg-themewhite border border-tertiary/15 flex items-center px-1 py-0.5 gap-1'
            : 'rounded-full bg-themewhite border border-tertiary/15 flex items-center justify-center p-0.5 aspect-square'
        }>
            {children}
        </div>
    )
}

