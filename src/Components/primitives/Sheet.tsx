import { useEffect, useRef, useState, useCallback, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { animated } from '@react-spring/web';
import { X, ChevronUp, ChevronDown } from 'lucide-react';
import { HeaderPill, PillButton, DesktopChrome } from '@/Components/primitives/HeaderPill';
import { HudLoader } from '@/Components/primitives/HudLoader';
import { useLoadingMorph } from '@/Components/primitives/useLoadingMorph';
import { DRAWER_TIMING } from '@/Utilities/constants';
import { Z, OverlayStackContext, DrawerTravelContext, STACK_BUMP } from '@/Components/primitives/BaseOverlay';
import { Scrim } from '@/Components/primitives/Scrim';
import { GlassBand } from '@/Components/primitives/GlassBand';

type SheetHeight = 'fit' | 'snap';
type SheetBackdrop = 'dismiss' | 'block' | 'none';

interface SheetProps {
    isOpen: boolean;
    onClose: () => void;
    children: ReactNode;

    height?: SheetHeight;
    maxHeight?: number;
    maxBodyHeight?: number;
    minHeight?: number;
    peekHeight?: number;
    fullHeight?: number;

    title?: string;
    titleNode?: ReactNode;
    hideClose?: boolean;
    leftContent?: ReactNode;
    rightContent?: ReactNode;
    actions?: ReactNode;

    backdrop?: SheetBackdrop;

    draggable?: boolean;
    zIndex?: number;

    loading?: boolean;
    hudSize?: number;
    onHeightChange?: (px: number) => void;
}

export function Sheet({
    isOpen,
    onClose,
    children,
    height = 'fit',
    maxHeight = 90,
    maxBodyHeight,
    minHeight: minHeightProp,
    peekHeight = 40,
    fullHeight = 92,
    title,
    titleNode,
    hideClose,
    leftContent,
    rightContent,
    actions,
    backdrop = height === 'snap' ? 'block' : 'dismiss',
    draggable = true,
    zIndex = height === 'snap' ? 1200 : Z.SHEET,
    loading,
    hudSize = 88,
    onHeightChange,
}: SheetProps) {
    const isSnap = height === 'snap';
    const FLOAT_INSET = '0.625rem';
    const FLOAT_BOTTOM = `max(${FLOAT_INSET}, calc(var(--sab, 0px) + 0.375rem))`;
    const cardRadius = '1.625rem';
    const cardSkin = 'bg-themewhite3/85 backdrop-blur-[18px] backdrop-saturate-[1.3] border border-primary/10';
    const cardShadow = '0 -20px 40px -20px rgba(0, 0, 0, 0.45), 0 4px 30px rgba(0, 0, 0, 0.12)';
    const viewportCap = `100svh - 1.5rem - ${FLOAT_BOTTOM}`;
    const minHeight = minHeightProp ?? (backdrop === 'none' ? 0 : 33);

    const parentCeiling = useContext(OverlayStackContext);
    const effectiveZ = Math.max(zIndex, parentCeiling);

    const [isMounted, setIsMounted] = useState(false);
    const [shown, setShown] = useState(false);
    const unmountTimer = useRef<number | null>(null);

    useEffect(() => {
        if (unmountTimer.current) {
            clearTimeout(unmountTimer.current);
            unmountTimer.current = null;
        }
        if (isOpen) {
            setIsMounted(true);
            setShown(false);
            setIsFull(false);
            setDragY(0);
            const t = window.setTimeout(() => setShown(true), DRAWER_TIMING.OPEN_DELAY);
            return () => window.clearTimeout(t);
        }
        setShown(false);
        unmountTimer.current = window.setTimeout(() => {
            setIsMounted(false);
            unmountTimer.current = null;
        }, DRAWER_TIMING.TRANSITION);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    useEffect(() => () => {
        if (unmountTimer.current) window.clearTimeout(unmountTimer.current);
    }, []);

    const travel = useContext(DrawerTravelContext);
    const travelOffset = travel?.offset ?? 0;
    const travelDragging = travel?.dragging ?? false;
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const isOpenRef = useRef(isOpen);
    isOpenRef.current = isOpen;
    useEffect(() => {
        if (!travel?.dismissing || !isOpenRef.current) return;
        setShown(false);
        onCloseRef.current();
    }, [travel?.dismissing]);

    const handleClose = useCallback(() => {
        setShown(false);
        if (unmountTimer.current) window.clearTimeout(unmountTimer.current);
        unmountTimer.current = window.setTimeout(() => {
            setIsMounted(false);
            unmountTimer.current = null;
            onClose();
        }, DRAWER_TIMING.TRANSITION);
    }, [onClose]);

    const peek = Math.min(peekHeight, fullHeight);
    const expanded = fullHeight;
    const canToggle = isSnap && expanded > peek;
    const [isFull, setIsFull] = useState(false);

    const scrollRef = useRef<HTMLDivElement>(null);
    const lastTouchY = useRef(0);
    const overscroll = useRef(0);
    const OVERSCROLL_SNAP = 64;

    const headerRef = useRef<HTMLDivElement>(null);
    const [headerHeight, setHeaderHeight] = useState(0);
    useEffect(() => {
        if (!isSnap || !isMounted || !headerRef.current) return;
        const el = headerRef.current;
        const measure = () => setHeaderHeight(el.offsetHeight);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [isSnap, isMounted, isOpen]);

    const toggleExpanded = useCallback(() => {
        if (!canToggle) return;
        setIsFull(f => !f);
    }, [canToggle]);

    const applyOverscroll = useCallback((delta: number) => {
        if (!canToggle) return;
        const el = scrollRef.current;
        if (!el) return;
        const atTop = el.scrollTop <= 0;
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
        if (!isFull && atBottom && delta < 0) {
            overscroll.current += -delta;
            if (overscroll.current > OVERSCROLL_SNAP) { setIsFull(true); overscroll.current = 0; }
        } else if (isFull && atTop && delta > 0) {
            overscroll.current += delta;
            if (overscroll.current > OVERSCROLL_SNAP) { setIsFull(false); overscroll.current = 0; }
        } else {
            overscroll.current = 0;
        }
    }, [canToggle, isFull]);

    const [dragY, setDragY] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const dragStartY = useRef(0);
    const fitDraggable = !isSnap && draggable;

    const fitChromeRef = useRef<HTMLDivElement>(null);
    const [fitChromeH, setFitChromeH] = useState(0);
    useEffect(() => {
        if (isSnap || !isMounted || !fitChromeRef.current) return;
        const el = fitChromeRef.current;
        const measure = () => setFitChromeH(el.offsetHeight);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [isSnap, isMounted, isOpen]);

    const opted = loading !== undefined && !isSnap;
    const morphActive = opted;
    const PUCK_W = 140;
    const PUCK_H = hudSize + 56;

    const wrapRef = useRef<HTMLDivElement>(null);
    const morphContentRef = useRef<HTMLDivElement>(null);
    const [wrapW, setWrapW] = useState(0);
    const [fullH, setFullH] = useState(0);
    const isPuckRef = useRef(false);
    useEffect(() => {
        if (!morphActive) return;
        const measure = () => {
            if (wrapRef.current) setWrapW(wrapRef.current.offsetWidth);
            if (morphContentRef.current && !isPuckRef.current) {
                const capPx = Math.min((maxHeight / 100) * window.innerHeight, window.innerHeight - 24);
                const floorPx = Math.min((minHeight / 100) * window.innerHeight, capPx);
                setFullH(Math.min(Math.max(morphContentRef.current.scrollHeight, floorPx), capPx));
            }
        };
        measure();
        const ro = new ResizeObserver(measure);
        if (morphContentRef.current) ro.observe(morphContentRef.current);
        return () => ro.disconnect();
    }, [morphActive, maxHeight, minHeight, isMounted]);

    const vesselH = fullH || (typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.42) : 320);

    const { isPuck, morph, hudFade, contentFade } = useLoadingMorph({
        loading,
        enabled: !isSnap,
        shown,
        fullW: wrapW,
        fullH,
        vesselH,
        puckW: PUCK_W,
        puckH: PUCK_H,
        hasVessel: true,
    });
    isPuckRef.current = isPuck;

    const cardRef = useRef<HTMLDivElement>(null);
    const onHeightRef = useRef(onHeightChange);
    onHeightRef.current = onHeightChange;
    useEffect(() => {
        const report = onHeightRef.current;
        if (!report) return;
        const el = morphActive ? wrapRef.current : cardRef.current;
        if (!shown || !el) { report(0); return; }
        const measure = () => report(el.offsetHeight + (parseFloat(getComputedStyle(el).bottom) || 0));
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [shown, isMounted, morphActive]);
    useEffect(() => () => onHeightRef.current?.(0), []);

    const onTouchStart = useCallback((e: React.TouchEvent) => {
        lastTouchY.current = e.touches[0].clientY;
        overscroll.current = 0;
        if (fitDraggable) {
            const target = e.target as HTMLElement;
            if (target.closest('[data-drag-zone]')) {
                dragStartY.current = e.touches[0].clientY;
                setIsDragging(true);
            }
        }
    }, [fitDraggable]);
    const onTouchMove = useCallback((e: React.TouchEvent) => {
        const y = e.touches[0].clientY;
        if (isSnap) {
            applyOverscroll(y - lastTouchY.current);
            lastTouchY.current = y;
        } else if (isDragging) {
            setDragY(Math.max(0, y - dragStartY.current));
        }
    }, [isSnap, isDragging, applyOverscroll]);
    const onTouchEnd = useCallback(() => {
        overscroll.current = 0;
        if (!isSnap && isDragging) {
            setIsDragging(false);
            if (dragY > 80) handleClose();
            else setDragY(0);
        }
    }, [isSnap, isDragging, dragY, handleClose]);
    const onWheel = useCallback((e: React.WheelEvent) => {
        if (isSnap) applyOverscroll(-e.deltaY);
    }, [isSnap, applyOverscroll]);

    if (!isMounted && !isOpen) return null;

    const heightDvh = isSnap ? (isFull ? expanded : peek) : undefined;

    const followY = (fitDraggable ? dragY : 0) + travelOffset;
    const translate = shown
        ? `translateY(${followY}px)`
        : `translateY(calc(100% + ${FLOAT_INSET} + var(--sab, 0px)))`;
    const holdTransition = isDragging || travelDragging;

    const fitChrome = (
        <div ref={fitChromeRef} className="absolute top-0 inset-x-0 z-10">
            <GlassBand edge="top" surface="raised" className="inset-0" />
            <div
                className="pt-2.5 pb-1.5"
                data-drag-zone={draggable ? '' : undefined}
                aria-hidden
                style={draggable ? { touchAction: 'none' } : undefined}
                onTouchStart={draggable ? onTouchStart : undefined}
                onTouchMove={draggable ? onTouchMove : undefined}
                onTouchEnd={draggable ? onTouchEnd : undefined}
            >
                {draggable && <div className="mx-auto w-9 h-1 rounded-full bg-primary/20" />}
            </div>
            {(title || titleNode || leftContent || rightContent || actions || !hideClose) && (
                <DesktopChrome>
                    <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2">
                        <div className="flex items-center gap-2 min-w-0">
                            {leftContent && <div className="shrink-0">{leftContent}</div>}
                            {titleNode
                                ? <div className="min-w-0 flex-1">{titleNode}</div>
                                : title && <span className="truncate text-[13pt] font-semibold text-primary min-w-0">{title}</span>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {rightContent}
                            {!hideClose && (
                                <HeaderPill>
                                    {actions}
                                    <PillButton icon={X} onClick={handleClose} label="Close" />
                                </HeaderPill>
                            )}
                        </div>
                    </div>
                </DesktopChrome>
            )}
        </div>
    );
    const fitBody = (
        <div
            className="min-h-0 overflow-y-auto overscroll-y-contain isolate"
            style={{
                paddingTop: fitChromeH,
                maxHeight: maxBodyHeight != null
                    ? `min(${maxBodyHeight + fitChromeH}px, min(${maxHeight}svh, calc(${viewportCap})))`
                    : `min(${maxHeight}svh, calc(${viewportCap}))`,
            }}
        >
            {children}
        </div>
    );

    return createPortal(
        <OverlayStackContext.Provider value={effectiveZ + STACK_BUMP}>
            {backdrop !== 'none' && (
                <Scrim
                    progress={shown ? 1 : 0}
                    zIndex={effectiveZ}
                    onClick={backdrop === 'dismiss' ? handleClose : undefined}
                />
            )}

            {morphActive ? (
                <div
                    ref={wrapRef}
                    className={`fixed flex justify-center ${travelDragging ? 'transition-[bottom]' : 'transition-[transform,bottom]'} duration-300 ease-out`}
                    style={{
                        zIndex: effectiveZ + 1,
                        left: FLOAT_INSET,
                        right: FLOAT_INSET,
                        bottom: isPuck ? 'max(0.5rem, calc(var(--sab, 0px) + 0.5rem))' : FLOAT_BOTTOM,
                        transform: translate,
                    }}
                >
                    <animated.div
                        className={`relative ${cardSkin} text-primary overflow-hidden transition-[border-radius] duration-300 ease-out`}
                        style={{
                            width: morph.width,
                            height: morph.height,
                            borderRadius: isPuck ? '1.5rem' : cardRadius,
                            boxShadow: cardShadow,
                        }}
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                    >
                        <animated.div ref={morphContentRef} style={{ opacity: contentFade.opacity }}>
                            {fitChrome}
                            {fitBody}
                        </animated.div>
                        <animated.div
                            className="absolute inset-0 flex items-center justify-center"
                            style={{
                                opacity: hudFade.opacity,
                                transform: hudFade.scale.to((s) => `scale(${s})`),
                                pointerEvents: 'none',
                            }}
                        >
                            <HudLoader size={hudSize} />
                        </animated.div>
                    </animated.div>
                </div>
            ) : (
                <div
                    ref={cardRef}
                    className={`fixed ${cardSkin} text-primary flex flex-col overflow-hidden ${
                        holdTransition ? '' : 'transition-[transform,height] duration-300 ease-out'
                    }`}
                    style={{
                        zIndex: effectiveZ + 1,
                        left: FLOAT_INSET,
                        right: FLOAT_INSET,
                        bottom: FLOAT_BOTTOM,
                        height: isSnap ? `${heightDvh}dvh` : undefined,
                        maxHeight: isSnap ? undefined : `min(${maxHeight}svh, calc(${viewportCap}))`,
                        minHeight: isSnap ? undefined : `min(${minHeight}svh, ${maxHeight}svh, calc(${viewportCap}))`,
                        transform: translate,
                        borderRadius: cardRadius,
                        boxShadow: cardShadow,
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={title}
                >
                    {isSnap ? (
                        <>
                            <div
                                ref={headerRef}
                                className="absolute top-0 inset-x-0 z-10 backdrop-blur-[2px] bg-themewhite3/15"
                            >
                                <button
                                    type="button"
                                    onClick={toggleExpanded}
                                    disabled={!canToggle}
                                    aria-label={canToggle ? (isFull ? 'Minimize' : 'Expand') : undefined}
                                    className="w-full flex items-center justify-center pt-3 pb-1 disabled:cursor-default"
                                    style={{ touchAction: 'manipulation' }}
                                >
                                    {canToggle && (
                                        isFull
                                            ? <ChevronDown size={12} className="text-tertiary/50" />
                                            : <ChevronUp size={12} className="text-tertiary/50" />
                                    )}
                                </button>
                                <DesktopChrome>
                                    <div className="px-4 pb-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                {leftContent && <div className="shrink-0">{leftContent}</div>}
                                                {titleNode
                                                    ? <div className="min-w-0 flex-1">{titleNode}</div>
                                                    : <h2 className="truncate text-[13pt] font-semibold text-primary min-w-0">{title}</h2>}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {rightContent}
                                                {!hideClose && (
                                                    <HeaderPill>
                                                        {actions}
                                                        <PillButton icon={X} onClick={handleClose} label="Close" />
                                                    </HeaderPill>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </DesktopChrome>
                            </div>
                            <div
                                ref={scrollRef}
                                onTouchStart={onTouchStart}
                                onTouchMove={onTouchMove}
                                onTouchEnd={onTouchEnd}
                                onWheel={onWheel}
                                className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain isolate"
                                style={{ paddingTop: headerHeight }}
                            >
                                {children}
                            </div>
                        </>
                    ) : (
                        <>
                            {fitChrome}
                            {fitBody}
                        </>
                    )}
                </div>
            )}
        </OverlayStackContext.Provider>,
        document.body,
    );
}
