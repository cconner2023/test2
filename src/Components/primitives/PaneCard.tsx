import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { Sheet } from '@/Components/primitives/Sheet'
import { PaneHeader } from '@/Components/primitives/PaneHeader'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { useOverlay } from '../../Hooks/useOverlay'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { useHeldWhileOpen } from '../../Hooks/useHeldWhileOpen'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, usePaneHost, usePublishToPaneHost, type PaneHost } from '@/Components/primitives/paneHost'

/**
 * PaneCard — the desktop lifted card floated over a split panel's main pane
 * (rail + main pane + card). It positions itself `absolute top-3 right-3
 * bottom-3`, so render it inside the main pane's `relative` box (or any
 * `relative` box whose right edge is the main pane's). The main pane never
 * shifts or pads to make room; instead the user drags the card by its header
 * (anywhere but a control) to uncover what's beneath. Headerless cards
 * (`header={false}`) aren't draggable.
 *
 * Enters and exits through `surface-motion` (drops in from above, lifts out on
 * close). Title, header actions and body are held through the exit, so callers
 * can null their state on close and the card still leaves with its content.
 *
 * Header = PaneHeader: optional back / eyebrow / leading, the title, then
 * `rightContent` (caller pills) and the close pill with `actions` folded in
 * (the Sheet prop names, so PaneSurface maps 1:1).
 *
 * PaneSurface is the adaptive wrapper: this card on desktop, a fit Sheet on
 * mobile. Use PaneCard directly only when mobile needs a different surface.
 *
 * Never hand-roll the `absolute top-3 right-3 w-[360px]` box: a card is a
 * PaneCard, and a non-card occupant of the same slot (a morph portal target)
 * is a PaneSlot.
 */
export type PaneSide = 'left' | 'right'

interface PaneSlotProps {
    children?: ReactNode
    /** Edge the slot hangs from. Default right. */
    side?: PaneSide
    /** Px from that edge. Default 12 (Map clears its rail with 252). */
    inset?: number
    /** Slot width in px. Default 360. */
    width?: number
    /** Default 50. Lower it under a host's popovers (Calendar's view options). */
    zIndex?: number
    /** display:none, still mounted (forms keep state under a covering card). */
    hidden?: boolean
    /** Extra px down from the slot's top edge: the cascade step for a card
     *  layered over another. Default 0. */
    offsetY?: number
}

/** PaneSlot — the positioned box a PaneCard floats in, over the main pane's
 *  `relative` box. Pointer-transparent; the occupant opts back in. */
export function PaneSlot({ children, side = 'right', inset = 12, width = 360, zIndex = 50, hidden, offsetY = 0 }: PaneSlotProps) {
    return (
        <div
            className={`absolute bottom-3 pointer-events-none flex flex-col ${hidden ? 'hidden' : ''}`}
            style={{ top: 12 + offsetY, [side]: inset, width, zIndex, maxWidth: `calc(100% - ${inset + 12}px)` }}
        >
            {children}
        </div>
    )
}

export interface PaneCardProps extends Omit<PaneSlotProps, 'children'> {
    isOpen: boolean
    onClose: () => void
    title: string
    children: ReactNode
    /** Above the title (a breadcrumb trail). */
    eyebrow?: ReactNode
    /** Below the title, same caption treatment as the eyebrow. */
    subtitle?: ReactNode
    onBack?: () => void
    leading?: ReactNode
    /** Header-right cluster, before the close pill (pass your own HeaderPill). */
    rightContent?: ReactNode
    /** PillButtons folded INSIDE the close pill (Save, Check in …). */
    actions?: ReactNode
    /** Hide the close pill (the caller's rightContent carries its own). */
    hideClose?: boolean
    /** Dialog label when `title` is empty or absent from the header. Default title. */
    ariaLabel?: string
    /** LoadingOverlay over the card while a write runs. */
    loading?: boolean
    /** Body fills the card height and owns its own scroll (a chat thread). */
    fill?: boolean
    /** Body is a flex-1 column that owns its header / scroller; the card keeps
     *  content height (TC3 editors, Calendar's dispatch detail). */
    selfScroll?: boolean
    /** `false` drops the header row: the body renders its own. `title` still
     *  labels the dialog. */
    header?: false
    /** Pinned below the body (a screen's footer pills). */
    footer?: ReactNode
    /** Stay mounted while closed (hidden), for a host that portals into the
     *  body and needs the target to outlive a close. */
    keepMounted?: boolean
    /** A nested `PaneSurface` / `PaneStack` cascades OVER this card instead of
     *  taking its slot: this card stays, and the nested card hangs `CASCADE_STEP`
     *  off its hanging edge and starts below its header row, so the host's title
     *  and one edge stay visible. For a pane that reads as a main content window,
     *  not a step (WriteNotePage's note). Default: the nested view takes the slot. */
    cascadeNested?: boolean
    /** Esc closes the card (desktop layered Esc). Default true; turn off when the
     *  host runs its own useEscBackout (drill-back, dirty guard). */
    closeOnEsc?: boolean
    /** Temporary hover hint (the nav rail's): pinned at a viewport point (left
     *  edge, vertical centre) instead of the slot, and inert, so no drag, close
     *  pill or Esc. Held through the exit like the rest of the content. */
    anchor?: { x: number; y: number }
    /** With `anchor`: the hint takes pointer input (a hover card with actions).
     *  Pair with useSafeTriangle so the pointer can travel onto it. */
    interactive?: boolean
    /** With `anchor`: ref on the pinned wrapper, for hover-intent geometry. */
    anchorRef?: Ref<HTMLDivElement>
}

const DRAG_IGNORE = 'button, a, input, textarea, select, [role="button"], [contenteditable="true"]'

/** Header drag offset for a PaneCard. Clamped to the slot's offsetParent (the
 *  main pane) so the card can't be lost off-screen; reset on close and on
 *  window resize, since a stale offset can strand the card outside a resized pane. */
function usePaneDrag(mounted: boolean) {
    const boxRef = useRef<HTMLDivElement>(null)
    const [offset, setOffset] = useState({ x: 0, y: 0 })
    const [dragging, setDragging] = useState(false)
    const drag = useRef<{ px: number; py: number; ox: number; oy: number; minX: number; maxX: number; minY: number; maxY: number } | null>(null)

    useEffect(() => { if (!mounted) setOffset({ x: 0, y: 0 }) }, [mounted])
    useEffect(() => {
        const reset = () => setOffset({ x: 0, y: 0 })
        window.addEventListener('resize', reset)
        return () => window.removeEventListener('resize', reset)
    }, [])

    const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
        // Portaled descendants (a header ellipsis's AnchoredMenu catcher) bubble here
        // through the React tree; capturing + preventDefault on them swallows their
        // mousedown, so click-out never closes the menu. Only DOM-contained presses drag.
        if (!e.currentTarget.contains(e.target as Node)) return
        if (e.button !== 0 || (e.target as Element).closest(DRAG_IGNORE)) return
        const box = boxRef.current
        const parent = box?.parentElement?.offsetParent
        if (!box || !parent) return
        const r = box.getBoundingClientRect()
        const p = parent.getBoundingClientRect()
        drag.current = {
            px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y,
            minX: offset.x + p.left - r.left, maxX: offset.x + p.right - r.right,
            minY: offset.y + p.top - r.top, maxY: offset.y + p.bottom - r.bottom,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        e.preventDefault()
        setDragging(true)
    }, [offset])

    const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
        const d = drag.current
        if (!d) return
        setOffset({
            x: Math.min(d.maxX, Math.max(d.minX, d.ox + e.clientX - d.px)),
            y: Math.min(d.maxY, Math.max(d.minY, d.oy + e.clientY - d.py)),
        })
    }, [])

    const onPointerUp = useCallback(() => { drag.current = null; setDragging(false) }, [])

    return {
        boxRef,
        style: offset.x || offset.y ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined,
        handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
        dragging,
    }
}

interface Held {
    title: string
    children: ReactNode
    eyebrow?: ReactNode
    subtitle?: ReactNode
    rightContent?: ReactNode
    actions?: ReactNode
    footer?: ReactNode
    leading?: ReactNode
    header?: false
    selfScroll?: boolean
    hideClose?: boolean
    ariaLabel?: string
    anchor?: { x: number; y: number }
}

export function PaneCard({
    isOpen, onClose, title, children, eyebrow, subtitle, onBack, leading, rightContent, actions,
    hideClose, ariaLabel, loading, fill, selfScroll, header, footer, keepMounted, closeOnEsc = true, anchor, interactive, anchorRef,
    side, inset, width, zIndex, hidden, offsetY, cascadeNested,
}: PaneCardProps) {
    const card = useOverlay(isOpen)
    // Every mode-dependent slot is held, so a card whose host flips mode on close
    // (a headerless detail → none) leaves in the shape it had.
    const shown = useHeldWhileOpen<Held>(isOpen, { title, children, eyebrow, subtitle, rightContent, actions, footer, leading, header, selfScroll, hideClose, ariaLabel, anchor })
    const hint = shown.anchor
    const outerHost = usePaneHost()
    const [ownStore] = useState(createPaneHostStore)
    const [covered, setCovered] = useState(false)
    const ownHost = useMemo<PaneHost>(() => ({ store: ownStore, onActiveChange: setCovered }), [ownStore])
    const hostsNested = !outerHost && !hint
    const nested = hostsNested && covered
    const isHidden = hidden || (nested && !cascadeNested)
    useEscBackout(closeOnEsc && !hint && isOpen && !loading && !isHidden && !nested, onClose)
    const drag = usePaneDrag(card.mounted)
    const headerRef = useRef<HTMLDivElement>(null)
    const [headerH, setHeaderH] = useState(0)
    useLayoutEffect(() => {
        const el = headerRef.current
        if (!cascadeNested || !el) { setHeaderH(0); return }
        const measure = () => setHeaderH(el.offsetHeight)
        measure()
        const ro = new ResizeObserver(measure)
        ro.observe(el)
        return () => ro.disconnect()
    }, [cascadeNested, card.mounted])
    if (!card.mounted && !keepMounted) return null

    const headerRow = (
        <PaneHeader
            onBack={isOpen ? onBack : undefined}
            eyebrow={shown.eyebrow}
            subtitle={shown.subtitle}
            leading={shown.leading}
            title={shown.title}
            actions={hint ? undefined : (
                <>
                    {shown.rightContent}
                    {!shown.hideClose && (
                        <HeaderPill>
                            {!loading && shown.actions}
                            <PillButton icon={X} iconSize={18} onClick={onClose} label="Close" />
                        </HeaderPill>
                    )}
                </>
            )}
        />
    )

    const body = hostsNested
        ? <PaneHostContext.Provider value={ownHost}>{shown.children}</PaneHostContext.Provider>
        : shown.children

    const surface = (
        <div
            role={hint ? (interactive ? 'menu' : 'tooltip') : 'dialog'}
            aria-label={shown.ariaLabel || shown.title}
            aria-hidden={!card.open || undefined}
            className={`relative flex flex-col min-h-0 ${fill ? 'h-full' : 'max-h-full'} rounded-2xl bg-themewhite3 border border-primary/15 shadow-xl overflow-hidden surface-motion ${
                card.open ? (hint && !interactive ? '' : 'pointer-events-auto') : 'surface-hidden-above'
            }`}
        >
            {shown.header !== false && (hint ? headerRow : (
                <div ref={headerRef} {...drag.handle} className={`shrink-0 touch-none select-none ${drag.dragging ? 'cursor-grabbing' : 'cursor-grab'}`}>
                    {headerRow}
                </div>
            ))}
            {fill
                ? <div className="flex-1 min-h-0">{body}</div>
                : shown.selfScroll
                    ? <div className="flex flex-col flex-1 min-h-0">{body}</div>
                    : <div className="min-h-0 overflow-y-auto overscroll-contain">{body}</div>}
            {shown.footer && <div className="shrink-0">{shown.footer}</div>}
            {loading !== undefined && <LoadingOverlay visible={loading} />}
        </div>
    )

    if (hint) {
        return (
            <div ref={anchorRef} className="fixed -translate-y-1/2 w-max pointer-events-none" style={{ left: hint.x, top: hint.y, zIndex: zIndex ?? 100 }}>
                {surface}
            </div>
        )
    }

    return (
        <>
        <PaneSlot side={side} inset={inset} width={width} zIndex={zIndex} offsetY={offsetY} hidden={isHidden || !card.mounted}>
            {/* The drag offset lives on this wrapper, not the card: the card's
                transform belongs to surface-motion and would fight it. */}
            <div ref={drag.boxRef} style={drag.style} className={`flex flex-col min-h-0 ${fill ? 'h-full' : 'max-h-full'}`}>
                {surface}
            </div>
        </PaneSlot>
        {nested && (
            <HostedPaneCard
                store={ownStore}
                fallback={CLOSED_FALLBACK}
                side={side}
                inset={cascadeNested ? (inset ?? 12) + CASCADE_STEP : inset}
                offsetY={cascadeNested ? (offsetY ?? 0) + headerH : offsetY}
                zIndex={cascadeNested ? (zIndex ?? 50) + 1 : zIndex}
                hidden={hidden}
                width={width}
            />
        )}
        </>
    )
}

const CLOSED_FALLBACK = { isOpen: false, onClose: () => {}, title: '', children: null }

/** Horizontal cascade offset of a nested card over its host card, px. */
export const CASCADE_STEP = 24

interface PaneSurfaceProps extends Omit<PaneCardProps, 'selfScroll' | 'header' | 'footer' | 'keepMounted' | 'leading' | 'hideClose'> {
    /** Mobile Sheet cap, % of dvh. Default 80. */
    maxHeight?: number
    minHeight?: number
    /** Mobile Sheet z-index. Default 1200. */
    zIndex?: number
    /** Desktop PaneCard z-index. Default 50; raise it for an app-level card that
     *  must clear the desktop drawers (z-60 / z-[65]). */
    desktopZIndex?: number
}

/**
 * PaneSurface — the adaptive record / form / settings surface for split panels:
 * a PaneCard on desktop, a fit Sheet on mobile, from one set of props. Content
 * is held through the exit on both.
 */
export function PaneSurface({ maxHeight = 80, minHeight, zIndex = 1200, desktopZIndex, ...card }: PaneSurfaceProps) {
    const isMobile = useIsMobile()
    const host = usePaneHost()
    const shown = useHeldWhileOpen(card.isOpen, card)
    if (!isMobile && host) return card.isOpen ? <PaneSurfacePublisher host={host} card={card} /> : null
    if (!isMobile) return <PaneCard {...card} zIndex={desktopZIndex} />
    const captioned = shown.eyebrow != null || shown.subtitle != null
    return (
        <Sheet
            isOpen={card.isOpen}
            onClose={card.onClose}
            title={shown.title}
            titleNode={captioned ? (
                <div className="min-w-0">
                    {shown.eyebrow != null && <div className="truncate text-[9pt] text-tertiary mb-0.5">{shown.eyebrow}</div>}
                    <div className="truncate text-[13pt] font-semibold text-primary">{shown.title}</div>
                    {shown.subtitle != null && <div className="truncate text-[9pt] text-tertiary mt-0.5">{shown.subtitle}</div>}
                </div>
            ) : undefined}
            maxHeight={maxHeight}
            minHeight={minHeight}
            zIndex={zIndex}
            loading={card.loading}
            leftContent={card.onBack ? (
                <HeaderPill>
                    <PillButton icon={ChevronLeft} iconSize={18} onClick={card.onBack} label="Back" />
                </HeaderPill>
            ) : undefined}
            rightContent={shown.rightContent}
            actions={card.loading ? undefined : shown.actions}
        >
            {shown.children}
        </Sheet>
    )
}

function PaneSurfacePublisher({ host, card }: { host: PaneHost; card: Omit<PaneSurfaceProps, 'maxHeight' | 'zIndex' | 'desktopZIndex'> }) {
    useEscBackout(!card.loading, card.onBack ?? card.onClose)
    usePublishToPaneHost(host, {
        title: card.title,
        eyebrow: card.eyebrow,
        subtitle: card.subtitle,
        onBack: card.onBack,
        rightContent: card.rightContent,
        actions: card.loading ? undefined : card.actions,
        loading: card.loading,
        onClose: card.onClose,
        body: card.children,
    })
    return null
}
