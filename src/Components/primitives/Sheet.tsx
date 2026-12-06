import { useEffect, useRef, useState, useCallback, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { animated } from '@react-spring/web';
import { X } from 'lucide-react';
import { HeaderPill, PillButton, DesktopChrome } from '@/Components/primitives/HeaderPill';
import { HudLoader } from '@/Components/primitives/HudLoader';
import { useLoadingMorph } from '@/Components/primitives/useLoadingMorph';
import { DRAWER_TIMING } from '@/Utilities/constants';
import { Z, OverlayStackContext, DrawerTravelContext, STACK_BUMP } from '@/Components/primitives/BaseOverlay';
import { Scrim } from '@/Components/primitives/Scrim';
import { useKeyboardViewport } from '@/Hooks/useKeyboardViewport';

type SheetBackdrop = 'dismiss' | 'block' | 'none';

interface SheetProps {
    isOpen: boolean;
    onClose: () => void;
    children: ReactNode;

    maxHeight?: number;
    maxBodyHeight?: number;
    minHeight?: number;

    title?: string;
    titleNode?: ReactNode;
    hideClose?: boolean;
    leftContent?: ReactNode;
    rightContent?: ReactNode;
    actions?: ReactNode;
    footer?: ReactNode;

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
    maxHeight = 90,
    maxBodyHeight,
    minHeight: minHeightProp,
    title,
    titleNode,
    hideClose,
    leftContent,
    rightContent,
    actions,
    footer,
    backdrop = 'dismiss',
    draggable = true,
    zIndex = Z.SHEET,
    loading,
    hudSize = 88,
    onHeightChange,
}: SheetProps) {
    const FLOAT_INSET = '0.625rem';
    const cardRadius = '1.625rem';
    const cardSkin = 'bg-themewhite3/85 backdrop-blur-[18px] backdrop-saturate-[1.3] border border-primary/10';
    const cardShadow = '0 -20px 40px -20px rgba(0, 0, 0, 0.45), 0 4px 30px rgba(0, 0, 0, 0.12)';
    const minHeight = minHeightProp ?? (backdrop === 'none' ? 0 : 33);

    const parentCeiling = useContext(OverlayStackContext);
    const effectiveZ = Math.max(zIndex, parentCeiling);

    const [isMounted, setIsMounted] = useState(false);
    const [shown, setShown] = useState(false);
    const unmountTimer = useRef<number | null>(null);

    const kbRaw = useKeyboardViewport(isMounted);

    useEffect(() => {
        if (unmountTimer.current) {
            clearTimeout(unmountTimer.current);
            unmountTimer.current = null;
        }
        if (isOpen) {
            setIsMounted(true);
            setShown(false);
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

    const [dragY, setDragY] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const dragStartY = useRef(0);

    const morphActive = loading !== undefined;
    const PUCK_W = 140;
    const PUCK_H = hudSize + 56;

    const wrapRef = useRef<HTMLDivElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const morphContentRef = useRef<HTMLDivElement>(null);
    const [wrapW, setWrapW] = useState(0);
    const [fullH, setFullH] = useState(0);
    const isPuckRef = useRef(false);

    const [kbFocused, setKbFocused] = useState(false);
    useEffect(() => {
        if (!isMounted) { setKbFocused(false); return; }
        let raf = 0;
        const read = () => {
            const root = morphActive ? wrapRef.current : cardRef.current;
            const el = document.activeElement;
            setKbFocused(!!root && !!el && root.contains(el));
        };
        const check = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(read); };
        read();
        document.addEventListener('focusin', check);
        document.addEventListener('focusout', check);
        return () => {
            cancelAnimationFrame(raf);
            document.removeEventListener('focusin', check);
            document.removeEventListener('focusout', check);
        };
    }, [isMounted, morphActive]);

    const kb = kbFocused ? kbRaw : null;
    const FLOAT_BOTTOM = kb
        ? `calc(${FLOAT_INSET} + ${kb.bottom}px)`
        : `max(${FLOAT_INSET}, calc(var(--sab, 0px) + 0.375rem))`;
    const viewportCap = kb
        ? `${kb.height}px - 1.5rem - ${FLOAT_INSET}`
        : `100svh - 1.5rem - ${FLOAT_BOTTOM}`;
    const heightCap = kb ? `calc(${viewportCap})` : `min(${maxHeight}svh, calc(${viewportCap}))`;

    useEffect(() => {
        if (!morphActive) return;
        const measure = () => {
            if (wrapRef.current) setWrapW(wrapRef.current.offsetWidth);
            if (morphContentRef.current && !isPuckRef.current) {
                const vh = kb?.height ?? window.innerHeight;
                const capPx = kb ? vh - 34 : Math.min((maxHeight / 100) * vh, vh - 24);
                const floorPx = Math.min((minHeight / 100) * vh, capPx);
                setFullH(Math.min(Math.max(morphContentRef.current.scrollHeight, floorPx), capPx));
            }
        };
        measure();
        const ro = new ResizeObserver(measure);
        if (morphContentRef.current) ro.observe(morphContentRef.current);
        return () => ro.disconnect();
    }, [morphActive, maxHeight, minHeight, isMounted, kb]);

    const vesselH = fullH || (typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.42) : 320);

    const { isPuck, morph, hudFade, contentFade } = useLoadingMorph({
        loading,
        shown,
        fullW: wrapW,
        fullH,
        vesselH,
        puckW: PUCK_W,
        puckH: PUCK_H,
        hasVessel: true,
    });
    isPuckRef.current = isPuck;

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

    useEffect(() => {
        if (!kb) return;
        const root = morphActive ? wrapRef.current : cardRef.current;
        const el = document.activeElement as HTMLElement | null;
        if (!root || !el || !root.contains(el)) return;
        const t = window.setTimeout(() => el.scrollIntoView({ block: 'nearest' }), DRAWER_TIMING.TRANSITION);
        return () => window.clearTimeout(t);
    }, [kb, morphActive]);

    const onTouchStart = useCallback((e: React.TouchEvent) => {
        if (!draggable) return;
        const target = e.target as HTMLElement;
        if (target.closest('[data-drag-zone]')) {
            dragStartY.current = e.touches[0].clientY;
            setIsDragging(true);
        }
    }, [draggable]);
    const onTouchMove = useCallback((e: React.TouchEvent) => {
        if (!isDragging) return;
        setDragY(Math.max(0, e.touches[0].clientY - dragStartY.current));
    }, [isDragging]);
    const onTouchEnd = useCallback(() => {
        if (!isDragging) return;
        setIsDragging(false);
        if (dragY > 80) handleClose();
        else setDragY(0);
    }, [isDragging, dragY, handleClose]);

    if (!isMounted && !isOpen) return null;

    const followY = (draggable ? dragY : 0) + travelOffset;
    const translate = shown
        ? `translateY(${followY}px)`
        : `translateY(calc(100% + ${FLOAT_INSET} + var(--sab, 0px)))`;
    const holdTransition = isDragging || travelDragging;

    const fitChrome = (
        <div className="shrink-0">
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
            className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain"
            style={maxBodyHeight != null ? { maxHeight: maxBodyHeight } : undefined}
        >
            {children}
        </div>
    );
    const fitFooter = footer ? <div className="shrink-0">{footer}</div> : null;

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
                        bottom: isPuck && !kb ? 'max(0.5rem, calc(var(--sab, 0px) + 0.5rem))' : FLOAT_BOTTOM,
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
                        <animated.div
                            ref={morphContentRef}
                            className="flex flex-col"
                            style={{ opacity: contentFade.opacity, maxHeight: heightCap }}
                        >
                            {fitChrome}
                            {fitBody}
                            {fitFooter}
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
                        holdTransition ? '' : 'transition-[transform,height,bottom,max-height] duration-300 ease-out'
                    }`}
                    style={{
                        zIndex: effectiveZ + 1,
                        left: FLOAT_INSET,
                        right: FLOAT_INSET,
                        bottom: FLOAT_BOTTOM,
                        maxHeight: heightCap,
                        minHeight: `min(${minHeight}svh, ${maxHeight}svh, calc(${viewportCap}))`,
                        transform: translate,
                        borderRadius: cardRadius,
                        boxShadow: cardShadow,
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={title}
                >
                    {fitChrome}
                    {fitBody}
                    {fitFooter}
                </div>
            )}
        </OverlayStackContext.Provider>,
        document.body,
    );
}
