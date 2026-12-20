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
import { beginPointerDrag } from '@/Utilities/GestureUtils'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, usePaneHost, usePublishToPaneHost, type PaneHost } from '@/Components/primitives/paneHost'
import { insetScope } from '@/Components/primitives/rowDensity'
import { SURFACE } from '@/Components/primitives/BaseOverlay'
import { CardWatermark } from '@/Components/primitives/CardWatermark'

export type PaneSide = 'left' | 'right'

interface PaneSlotProps {
    children?: ReactNode
    side?: PaneSide
    inset?: number
    width?: number
    zIndex?: number
    hidden?: boolean
    offsetY?: number
}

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
    titleNode?: ReactNode
    children: ReactNode
    eyebrow?: ReactNode
    subtitle?: ReactNode
    onBack?: () => void
    leading?: ReactNode
    rightContent?: ReactNode
    actions?: ReactNode
    hideClose?: boolean
    ariaLabel?: string
    loading?: boolean
    fill?: boolean
    selfScroll?: boolean
    header?: false
    footer?: ReactNode
    keepMounted?: boolean
    cascadeNested?: boolean
    closeOnEsc?: boolean
    anchor?: { x: number; y: number }
    interactive?: boolean
    anchorRef?: Ref<HTMLDivElement>
    watermark?: ReactNode
}

const DRAG_IGNORE = 'button, a, input, textarea, select, [role="button"], [contenteditable="true"]'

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
        if (!e.currentTarget.contains(e.target as Node)) return
        if (e.button !== 0 || (e.target as Element).closest(DRAG_IGNORE)) return
        const box = boxRef.current
        let parent: Element | null | undefined = null
        try {
            parent = box?.closest(':has(> [data-desktop-rail])')
        } catch {
            parent = null
        }
        parent = parent ?? box?.parentElement?.offsetParent
        if (!box || !parent) return
        const r = box.getBoundingClientRect()
        const p = parent.getBoundingClientRect()
        drag.current = {
            px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y,
            minX: offset.x + p.left - r.left, maxX: offset.x + p.right - r.right,
            minY: offset.y + p.top - r.top, maxY: offset.y + p.bottom - r.bottom,
        }
        setDragging(true)
        beginPointerDrag(e, {
            onMove: (x, y) => {
                const d = drag.current
                if (!d) return
                setOffset({
                    x: Math.min(d.maxX, Math.max(d.minX, d.ox + x - d.px)),
                    y: Math.min(d.maxY, Math.max(d.minY, d.oy + y - d.py)),
                })
            },
            onEnd: () => { drag.current = null; setDragging(false) },
        })
    }, [offset])

    return {
        boxRef,
        style: offset.x || offset.y ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined,
        handle: { onPointerDown },
        dragging,
    }
}

interface Held {
    title: string
    titleNode?: ReactNode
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
    watermark?: ReactNode
    anchor?: { x: number; y: number }
}

export function PaneCard({
    isOpen, onClose, title, titleNode, children, eyebrow, subtitle, onBack, leading, rightContent, actions,
    hideClose, ariaLabel, loading, fill, selfScroll, header, footer, keepMounted, closeOnEsc = true, anchor, interactive, anchorRef, watermark,
    side, inset, width, zIndex, hidden, offsetY, cascadeNested,
}: PaneCardProps) {
    const card = useOverlay(isOpen)
    const shown = useHeldWhileOpen<Held>(isOpen, { title, titleNode, children, eyebrow, subtitle, rightContent, actions, footer, leading, header, selfScroll, hideClose, ariaLabel, watermark, anchor })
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
            titleNode={shown.titleNode}
            actions={hint ? undefined : (
                <>
                    {shown.rightContent}
                    {!shown.hideClose && (
                        <HeaderPill>
                            {!loading && shown.actions}
                            <PillButton icon={X} iconSize={18} onClick={onClose} label="Close" hit />
                        </HeaderPill>
                    )}
                </>
            )}
        />
    )

    const body = hostsNested
        ? <PaneHostContext.Provider value={ownHost}>{shown.children}</PaneHostContext.Provider>
        : shown.children

    const scope = insetScope(!!(shown.leading || (isOpen && onBack)), !hint && !!(shown.rightContent || !shown.hideClose))
    const surface = (
        <div
            role={hint ? (interactive ? 'menu' : 'tooltip') : 'dialog'}
            aria-label={shown.ariaLabel || shown.title}
            aria-hidden={!card.open || undefined}
            className={`relative ${shown.watermark ? 'isolate' : ''} flex flex-col min-h-0 ${scope} ${fill ? 'h-full' : 'max-h-full'} ${SURFACE.PANE_SKIN} overflow-hidden surface-motion ${
                card.open ? (hint && !interactive ? '' : 'pointer-events-auto') : 'surface-hidden-above'
            }`}
        >
            {shown.watermark && <CardWatermark>{shown.watermark}</CardWatermark>}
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

const CASCADE_STEP = 24

interface PaneSurfaceProps extends Omit<PaneCardProps, 'selfScroll' | 'header' | 'keepMounted'> {
    maxHeight?: number
    minHeight?: number
    zIndex?: number
    desktopZIndex?: number
    backdrop?: 'dismiss' | 'block' | 'none'
    draggable?: boolean
    maxBodyHeight?: number
    onHeightChange?: (px: number) => void
}

export function PaneSurface({ maxHeight = 80, minHeight, zIndex = 1200, desktopZIndex, backdrop, draggable, maxBodyHeight, onHeightChange, ...card }: PaneSurfaceProps) {
    const isMobile = useIsMobile()
    const host = usePaneHost()
    const shown = useHeldWhileOpen(card.isOpen, card)
    if (!isMobile && host) return card.isOpen ? <PaneSurfacePublisher host={host} card={card} /> : null
    if (!isMobile) return <PaneCard {...card} zIndex={desktopZIndex} />
    const captioned = shown.eyebrow != null || shown.subtitle != null
    const back = card.onBack ? (
        <HeaderPill>
            <PillButton icon={ChevronLeft} iconSize={18} onClick={card.onBack} label="Back" />
        </HeaderPill>
    ) : null
    return (
        <Sheet
            isOpen={card.isOpen}
            onClose={card.onClose}
            title={shown.title}
            titleNode={shown.titleNode ?? (captioned ? (
                <div className="min-w-0">
                    {shown.eyebrow != null && <div className={`${SURFACE.CAPTION} mb-0.5`}>{shown.eyebrow}</div>}
                    <div className={SURFACE.TITLE.sheet}>{shown.title}</div>
                    {shown.subtitle != null && <div className={`${SURFACE.CAPTION} mt-0.5`}>{shown.subtitle}</div>}
                </div>
            ) : undefined)}
            maxHeight={maxHeight}
            minHeight={minHeight}
            maxBodyHeight={maxBodyHeight}
            onHeightChange={onHeightChange}
            backdrop={backdrop}
            draggable={draggable}
            hideClose={shown.hideClose}
            zIndex={zIndex}
            loading={card.loading}
            leftContent={back && shown.leading ? <div className="flex items-center gap-2">{back}{shown.leading}</div> : back ?? shown.leading}
            rightContent={shown.rightContent}
            actions={card.loading ? undefined : shown.actions}
            footer={card.loading ? undefined : shown.footer}
            watermark={shown.watermark}
        >
            {shown.children}
        </Sheet>
    )
}

function PaneSurfacePublisher({ host, card }: { host: PaneHost; card: Omit<PaneSurfaceProps, 'maxHeight' | 'zIndex' | 'desktopZIndex'> }) {
    useEscBackout(card.closeOnEsc !== false && !card.loading, card.onBack ?? card.onClose)
    usePublishToPaneHost(host, {
        title: card.title,
        titleNode: card.titleNode,
        hideClose: card.hideClose,
        width: card.width,
        leading: card.leading,
        eyebrow: card.eyebrow,
        subtitle: card.subtitle,
        onBack: card.onBack,
        rightContent: card.rightContent,
        actions: card.loading ? undefined : card.actions,
        footer: card.loading ? undefined : card.footer,
        loading: card.loading,
        watermark: card.watermark,
        onClose: card.onClose,
        body: card.children,
    })
    return null
}
