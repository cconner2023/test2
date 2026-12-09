import { useEffect, useId, useLayoutEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { useDrag } from '@use-gesture/react';
import { X, ChevronLeft } from 'lucide-react';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { GlassBand } from '@/Components/primitives/GlassBand';
import { Scrim } from '@/Components/primitives/Scrim';
import { GESTURE_THRESHOLDS, clamp } from '@/Utilities/GestureUtils';
import { DRAWER_FADE_TRANSITION, DRAWER_SLIDE_TRANSITION, DRAWER_TIMING } from '@/Utilities/constants';
import { useIsMobile } from '@/Hooks/useIsMobile';
import { drawerShift, useDrawerPushStore, type DrawerSide } from '@/stores/useDrawerPushStore';
import { ComponentCard, ShellCardContext } from '@/Components/primitives/ComponentCard';
import type { ShellSearchScope } from '@/Hooks/search/searchScope';
import { DrawerTravelContext, type DrawerTravel } from '@/Components/primitives/BaseOverlay';
import { HeaderSearch, type HeaderSearchConfig } from '@/Components/primitives/HeaderSearch';

type DrawerRenderProp = (handleClose: () => void) => ReactNode;

interface DrawerHeaderConfig {
    title: string;
    showBack?: boolean;
    onBack?: () => void;
    badge?: string;
    leftContent?: ReactNode;
    rightContent?: ReactNode;
    hideDefaultClose?: boolean;
    rightContentFill?: boolean;
    extraRow?: ReactNode;
    titleNode?: ReactNode;
    search?: HeaderSearchConfig;
}

function DrawerHeader({
    title,
    showBack = false,
    onBack,
    badge,
    leftContent,
    rightContent,
    hideDefaultClose = false,
    rightContentFill = false,
    extraRow,
    titleNode,
    search,
    onClose,
    isMobile,
    headerFaded,
    mobileFullScreen,
    glass,
}: DrawerHeaderConfig & { onClose: () => void; isMobile: boolean; headerFaded?: boolean; mobileFullScreen?: boolean; glass?: boolean }) {
    const verticalPad = isMobile
        ? (mobileFullScreen
            ? `pt-[max(0.75rem,var(--sat,0px))] ${glass ? 'pb-4' : 'pb-2.5'}`
            : (glass ? 'pb-4' : 'pb-2.5'))
        : (glass ? 'pt-2.5 pb-4' : 'py-2.5');
    const horizontalPad = isMobile ? 'px-4' : 'px-5';
    const desktopBorder = !isMobile && !glass && !headerFaded ? ' border-b border-tertiary/10' : '';
    const showSearch = !!search && !isMobile;
    return (
        <div className={`shrink-0 ${glass || showSearch ? 'relative' : ''}${glass ? '' : ' bg-themewhite'}${showSearch ? ' z-30' : ''}${desktopBorder}`}>
            {glass && <GlassBand edge="top" className="inset-0" />}
            {isMobile && !mobileFullScreen && (
                <div className="flex justify-center pt-1.5 pb-1" data-drag-zone style={{ touchAction: 'none' }}>
                    <div className="w-9 h-1 rounded-full bg-tertiary/25" />
                </div>
            )}
            <div
                className={showSearch && !headerFaded ? 'overflow-visible' : 'overflow-hidden'}
                data-drag-zone
                style={{
                    touchAction: 'none',
                    maxHeight: headerFaded ? 0 : 120,
                    opacity: headerFaded ? 0 : 1,
                    transform: headerFaded ? 'scale(0.97)' : 'scale(1)',
                    transition: 'max-height 300ms cubic-bezier(0.25, 0.1, 0.25, 1), opacity 200ms ease-out, transform 300ms cubic-bezier(0.25, 0.1, 0.25, 1)',
                    transformOrigin: 'top center',
                }}
            >
                <div className={`${horizontalPad} ${verticalPad}`}>
                    <div className="flex items-center justify-between">
                        <div className={`flex items-center gap-2 min-w-0 transition-all duration-200${showSearch ? ' max-w-[45%]' : ''}${rightContentFill ? ' w-0 overflow-hidden' : ''}`}>
                            {leftContent && <div className="shrink-0">{leftContent}</div>}
                            <div
                                className="shrink-0 overflow-hidden transition-all duration-200"
                                style={{
                                    width: showBack && onBack ? (isMobile ? 48 : 36) : 0,
                                    opacity: showBack && onBack ? 1 : 0,
                                }}
                            >
                                <HeaderPill>
                                    <PillButton icon={ChevronLeft} onClick={onBack!} label="Go back" compact={!isMobile} />
                                </HeaderPill>
                            </div>
                            {titleNode ?? (
                                <h2 className={`truncate ${isMobile ? 'text-[13pt] font-semibold text-primary' : 'text-[11pt] font-medium text-primary'}`}>
                                    {title}
                                </h2>
                            )}
                            {badge && (
                                <span className="text-[9pt] font-semibold text-themeyellow bg-themeyellow/15 px-2 py-0.5 rounded-full shrink-0 tracking-wide">
                                    {badge}
                                </span>
                            )}
                        </div>
                        {showSearch && <HeaderSearch {...search!} className="flex-1 ml-4 mr-2" />}
                        <div className={`flex items-center gap-2${showSearch ? ' shrink-0' : rightContentFill ? ' flex-1 min-w-0' : rightContent ? ' flex-1 min-w-0 justify-end' : ' shrink-0'}`}>
                            {rightContent}
                            {!hideDefaultClose && (
                                <HeaderPill>
                                    <PillButton icon={X} onClick={onClose} label="Close" />
                                </HeaderPill>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {extraRow}
        </div>
    );
}

interface BaseDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    children: ReactNode | DrawerRenderProp;
    fullHeight?: string;
    disableDrag?: boolean;
    desktopPosition?: DrawerSide;
    desktopSize?: 'full' | 'half';
    mobileOnly?: boolean;
    mobileClassName?: string;
    zIndex?: string;
    header?: DrawerHeaderConfig;
    mobileFullScreen?: boolean;
    mobileFloating?: boolean;
    headerFaded?: boolean;
    glassHeader?: boolean;
    scrollResetKey?: string | number;
    scrollDisabled?: boolean;
    contentPadding?: 'standard' | 'compact';
    initialPosition?: number;
    lockPosition?: boolean;
    peekPosition?: number;
    noDragDismiss?: boolean;
    mobilePanel?: boolean;
    searchScope?: ShellSearchScope;
}

export function BaseDrawer({
    isVisible,
    onClose,
    children,
    fullHeight = '90dvh',
    disableDrag = false,
    desktopPosition = 'right',
    desktopSize = 'full',
    mobileOnly = false,
    mobileClassName = '',
    zIndex = 'z-60',
    header,
    mobileFullScreen = false,
    mobileFloating = false,
    headerFaded = false,
    glassHeader = false,
    scrollResetKey,
    scrollDisabled = false,
    contentPadding,
    initialPosition = 100,
    lockPosition = false,
    peekPosition,
    noDragDismiss = false,
    mobilePanel = false,
    searchScope,
}: BaseDrawerProps) {
    const restPosition = peekPosition ?? initialPosition;
    const dragMin = peekPosition !== undefined ? Math.max(10, peekPosition) : 20;
    const [drawerPosition, setDrawerPosition] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    const [desktopOpen, setDesktopOpen] = useState(false);
    const [dismissing, setDismissing] = useState(false);
    const mobileRef = useRef<HTMLDivElement>(null);
    const dragHeightPx = useRef(0);

    const isMobile = useIsMobile();
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const headerRef = useRef<HTMLDivElement>(null);
    const [headerHeight, setHeaderHeight] = useState(0);
    useEffect(() => {
        if (!glassHeader || !headerRef.current) return;
        const el = headerRef.current;
        const measure = () => setHeaderHeight(el.offsetHeight);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [glassHeader, isVisible, headerFaded, isMobile]);

    useEffect(() => {
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }, [scrollResetKey]);

    const useMobileLayout = mobileOnly || isMobile;
    const panelMode = mobilePanel && useMobileLayout;
    const fullScreen = mobileFullScreen || mobilePanel;

    const drawerId = useId();
    const pushSeq = useRef(0);
    const stack = useDrawerPushStore((s) => s.stack);
    const isHalf = desktopSize === 'half';
    const panelWidth = !isHalf ? 1 : desktopPosition === 'left' ? 0.45 : 0.55;
    const pushing = isVisible && !useMobileLayout;
    useLayoutEffect(() => {
        if (!pushing) return;
        const { pushDrawer, removeDrawer } = useDrawerPushStore.getState();
        pushSeq.current = pushDrawer(drawerId, desktopPosition, panelWidth);
        return () => removeDrawer(drawerId);
    }, [pushing, drawerId, desktopPosition, panelWidth]);

    const stackIndex = stack.findIndex((d) => d.id === drawerId);
    const drawersAbove = stackIndex >= 0 ? stack.slice(stackIndex + 1) : [];
    const newestDrawer = stack[stack.length - 1];
    const replacedShift = !isVisible && newestDrawer && newestDrawer.seq > pushSeq.current
        ? (newestDrawer.side === 'left' ? 1 : -1)
        : 0;
    const shift = replacedShift || drawersAbove.reduce((total, d) => total + drawerShift(d), 0);
    const desktopTranslate = shift
        ? `${(shift / panelWidth) * 100}%`
        : desktopOpen
            ? '0'
            : (desktopPosition === 'left' ? '-100%' : '100%');
    const desktopHalf = isHalf && !useMobileLayout;
    const panelZIndex = desktopHalf ? 'z-[65]' : zIndex;
    const halfClass = desktopPosition === 'left' ? 'left-0 w-[45%]' : 'right-0 w-[55%]';

    const dragStartPosition = useRef(0);
    const animationFrameId = useRef<number>(0);
    const timeoutRef = useRef<number | null>(null);
    const desktopOpenRef = useRef<number>(0);

    useEffect(() => {
        if (isVisible) {
            setIsMounted(true);
            setDrawerPosition(0);
            setDismissing(false);
            document.body.style.overflow = 'hidden';

            setTimeout(() => {
                setDrawerPosition(restPosition);
            }, DRAWER_TIMING.OPEN_DELAY);

            desktopOpenRef.current = window.setTimeout(() => {
                setDesktopOpen(true);
            }, DRAWER_TIMING.OPEN_DELAY);
        } else {
            setDrawerPosition(0);
            setDismissing(true);
            setDesktopOpen(false);

            timeoutRef.current = setTimeout(() => {
                setIsMounted(false);
                document.body.style.overflow = '';
            }, DRAWER_TIMING.TRANSITION);
        }

        return () => {
            if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            if (closeDelayRef.current) clearTimeout(closeDelayRef.current);
            if (desktopOpenRef.current) clearTimeout(desktopOpenRef.current);
        };
    }, [isVisible]);

    const closeDelayRef = useRef<number>(0);

    const animateToPosition = useCallback((targetPosition: number) => {
        if (animationFrameId.current) {
            cancelAnimationFrame(animationFrameId.current);
        }

        if (targetPosition === 0) setDismissing(true);

        const startPosition = drawerPosition;
        const startTime = performance.now();
        const duration = DRAWER_TIMING.TRANSITION;

        const animate = (timestamp: number) => {
            const elapsed = timestamp - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const easeProgress = 1 - Math.pow(1 - progress, 3);
            const currentPosition = startPosition + (targetPosition - startPosition) * easeProgress;

            setDrawerPosition(currentPosition);

            if (progress < 1) {
                animationFrameId.current = requestAnimationFrame(animate);
            } else {
                animationFrameId.current = 0;
                if (targetPosition === 0) {
                    closeDelayRef.current = window.setTimeout(() => {
                        onClose();
                        setIsMounted(false);
                        closeDelayRef.current = 0;
                    }, DRAWER_TIMING.CLOSE_UNMOUNT_DELAY);
                }
            }
        };

        animationFrameId.current = requestAnimationFrame(animate);
    }, [drawerPosition, onClose]);

    const bindDrawerDrag = useDrag(
        ({ active, first, movement: [, my], velocity: [, vy], direction: [, dy], event, cancel }) => {
            if (first) {
                const target = event?.target as HTMLElement;
                if (!target?.closest('[data-drag-zone]')) {
                    cancel();
                    return;
                }
                dragStartPosition.current = drawerPosition;
                dragHeightPx.current = mobileRef.current?.offsetHeight ?? 0;
            }

            if (active) {
                setIsDragging(true);
                const newPosition = clamp(dragStartPosition.current - (my * 0.8), dragMin, 100);
                setDrawerPosition(newPosition);
            } else {
                setIsDragging(false);
                const flungDown = vy > GESTURE_THRESHOLDS.DRAWER_FLING_VELOCITY && dy > 0;
                if (peekPosition !== undefined) {
                    if (flungDown && !noDragDismiss) {
                        animateToPosition(0);
                    } else {
                        const midpoint = (peekPosition + 100) / 2;
                        animateToPosition(drawerPosition >= midpoint ? 100 : peekPosition);
                    }
                } else if (flungDown || drawerPosition < 40) {
                    animateToPosition(0);
                } else {
                    animateToPosition(lockPosition ? initialPosition : 100);
                }
            }
        },
        {
            enabled: !disableDrag && !(useMobileLayout && fullScreen),
            axis: 'y',
            filterTaps: true,
            pointer: { touch: true },
        }
    );

    const mobileHandleClose = useCallback(() => {
        animateToPosition(0);
    }, [animateToPosition]);

    const desktopHandleClose = useCallback(() => {
        onClose();
    }, [onClose]);

    const closeHandlerRef = useRef(mobileHandleClose);
    closeHandlerRef.current = useMobileLayout && !panelMode ? mobileHandleClose : desktopHandleClose;
    const handleClose = useCallback(() => { closeHandlerRef.current(); }, []);

    if (panelMode) {
        return (
            <ComponentCard
                isVisible={isVisible}
                onClose={onClose}
                title={header?.title ?? ''}
                actions={header?.rightContent}
                actionsFill={header?.rightContentFill}
                leftContent={header?.leftContent}
                showBack={header?.showBack}
                onBack={header?.onBack}
                extraRow={header?.extraRow}
                glass={glassHeader}
                searchScope={searchScope}
            >
                {(close) => {
                    const content = typeof children === 'function' ? (children as DrawerRenderProp)(close) : children;
                    if (scrollDisabled) return content;
                    return (
                        <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain" style={glassHeader ? { paddingTop: 'var(--drawer-header-h)' } : undefined}>
                            {contentPadding ? (
                                <div className={contentPadding === 'standard' ? 'px-4 py-3 md:p-5 pb-8' : 'px-4 pb-6'}>{content}</div>
                            ) : content}
                        </div>
                    );
                }}
            </ComponentCard>
        );
    }

    const travel: DrawerTravel | null = useMobileLayout
        ? {
            offset: isDragging ? Math.max(0, (dragStartPosition.current - drawerPosition) / 100) * dragHeightPx.current : 0,
            dragging: isDragging,
            dismissing,
        }
        : null;

    const resolvedChildren = (
        <ShellCardContext.Provider value={null}>
            <DrawerTravelContext.Provider value={travel}>
                {typeof children === 'function' ? (children as DrawerRenderProp)(handleClose) : children}
            </DrawerTravelContext.Provider>
        </ShellCardContext.Provider>
    );

    const mobileHeight = fullScreen ? '100vh' : fullHeight;

    if (!isMounted && !isVisible) return null;

    return (
        <>
            {desktopHalf && (
                <Scrim
                    progress={desktopOpen && !drawersAbove.some((d) => d.width === 1) ? 1 : 0}
                    zIndexClass={panelZIndex}
                    transition={DRAWER_FADE_TRANSITION}
                    onClick={handleClose}
                />
            )}
            {useMobileLayout && (
                <Scrim
                    progress={drawerPosition / 100}
                    zIndexClass={zIndex}
                    transition={panelMode ? DRAWER_FADE_TRANSITION : isDragging ? 'none' : 'opacity 300ms ease-out'}
                    onClick={handleClose}
                />
            )}

            <div
                ref={mobileRef}
                className={useMobileLayout
                    ? `fixed ${mobileFloating ? 'left-3 right-3' : 'left-0 right-0'} ${zIndex} bg-themewhite ${fullScreen ? '' : `border-themeblue3 ${mobileFloating ? 'border' : 'border-t border-x'}`} ${isDragging || panelMode ? '' : 'transition-all duration-300 ease-out'} ${mobileClassName} ${header ? 'flex flex-col' : ''}`
                    : `absolute inset-y-0 ${isHalf ? halfClass : 'inset-x-0'} ${panelZIndex} flex flex-col bg-themewhite transform-gpu overflow-hidden text-primary text-sm`
                }
                style={useMobileLayout ? {
                    height: mobileHeight,
                    maxHeight: mobileHeight,
                    width: mobileFloating ? undefined : '100%',
                    bottom: mobileFloating ? 'calc(12px + var(--vvb, 0px))' : 0,
                    transform: panelMode ? `translateX(${100 - drawerPosition}%)` : `translateY(${100 - drawerPosition}%)`,
                    transition: panelMode ? DRAWER_SLIDE_TRANSITION : undefined,
                    opacity: panelMode ? 1 : Math.min(1, drawerPosition / Math.max(10, restPosition)),
                    borderRadius: mobileFloating ? '1.25rem' : (fullScreen ? '0' : '1.25rem 1.25rem 0 0'),
                    willChange: isDragging ? 'transform' : 'auto',
                    boxShadow: mobileFloating
                        ? '0 4px 30px rgba(0, 0, 0, 0.12)'
                        : (fullScreen ? 'none' : '0 -4px 20px rgba(0, 0, 0, 0.1)'),
                    overflow: 'hidden',
                    visibility: isMounted ? 'visible' : 'hidden',
                    ...(glassHeader ? { ['--drawer-header-h' as string]: `${headerHeight}px` } : {}),
                } : {
                    transition: DRAWER_SLIDE_TRANSITION,
                    transform: `translateX(${desktopTranslate})`,
                    pointerEvents: desktopOpen ? 'auto' : 'none',
                        ...(glassHeader ? { ['--drawer-header-h' as string]: `${headerHeight}px` } : {}),
                }}
                role="dialog"
                aria-modal="true"
                aria-label={header?.title}
                inert={!useMobileLayout && drawersAbove.length > 0}
                {...(useMobileLayout && !header ? bindDrawerDrag() : {})}
                onClick={useMobileLayout ? undefined : (e) => e.stopPropagation()}
            >
                {header ? (() => {
                    const headerElement = (
                        <div
                            ref={glassHeader ? headerRef : undefined}
                            className={glassHeader
                                ? 'absolute top-0 inset-x-0 z-10'
                                : undefined}
                            {...(useMobileLayout ? bindDrawerDrag() : {})}
                        >
                            <DrawerHeader
                                title={header.title}
                                showBack={header.showBack}
                                onBack={header.onBack}
                                badge={header.badge}
                                leftContent={header.leftContent}
                                rightContent={header.rightContent}
                                hideDefaultClose={header.hideDefaultClose}
                                rightContentFill={header.rightContentFill}
                                extraRow={header.extraRow}
                                titleNode={header.titleNode}
                                search={header.search}
                                onClose={handleClose}
                                isMobile={useMobileLayout}
                                headerFaded={headerFaded}
                                mobileFullScreen={fullScreen && useMobileLayout}
                                glass={glassHeader}
                            />
                        </div>
                    );
                    return scrollDisabled ? (
                        <>
                            {headerElement}
                            <div className={`flex-1 min-h-0${glassHeader ? ' isolate' : ''}`}>
                                {resolvedChildren}
                            </div>
                        </>
                    ) : (
                        <>
                                {headerElement}
                            <div
                                ref={scrollContainerRef}
                                className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain${glassHeader ? ' isolate' : ''}`}
                                    style={glassHeader ? { paddingTop: headerHeight } : undefined}
                            >
                                {contentPadding ? (
                                    <div className={contentPadding === 'standard' ? 'px-4 py-3 md:p-5 pb-8' : 'px-4 pb-6'}>
                                        {resolvedChildren}
                                    </div>
                                ) : resolvedChildren}
                            </div>
                        </>
                    );
                })() : resolvedChildren}
            </div>
        </>
    );
}

