// components/BaseDrawer.tsx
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
import { DrawerTravelContext, type DrawerTravel } from '@/Components/primitives/BaseOverlay';

/** Render prop type: children can receive handleClose for animated close */
type DrawerRenderProp = (handleClose: () => void) => ReactNode;

/** Configuration for the optional built-in drawer header */
interface DrawerHeaderConfig {
    title: string;
    showBack?: boolean;
    onBack?: () => void;
    badge?: string;
    /** Optional content rendered before the back button / title on the left */
    leftContent?: ReactNode;
    /** Optional content rendered on the right side of the header (before the close button) */
    rightContent?: ReactNode;
    /** When true, the built-in close button is hidden (rightContent handles closing) */
    hideDefaultClose?: boolean;
    /** When true, rightContent fills the header width (title collapses) */
    rightContentFill?: boolean;
    /** Optional content rendered below the title row */
    extraRow?: ReactNode;
    /** When provided, replaces the read-only `<h2>{title}</h2>` slot — lets the
     *  host render an editable input or other interactive title. `title` is
     *  still used as the drawer's aria-label. */
    titleNode?: ReactNode;
}

/** Private header component rendered by BaseDrawer when header config is provided */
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
    onClose,
    isMobile,
    headerFaded,
    mobileFullScreen,
    glass,
}: DrawerHeaderConfig & { onClose: () => void; isMobile: boolean; headerFaded?: boolean; mobileFullScreen?: boolean; glass?: boolean }) {
    // ONE header COLOUR, two backings. Either way the header resolves to the
    // drawer's own surface (themewhite) with no divider, so it reads as the top
    // of the content and never as a separate band:
    //   glass=false — header sits in flow; paint it opaque themewhite.
    //   glass=true  — header FLOATS over content, so it must NOT be opaque or it
    //                 degrades to a static bar that just hides what passes under
    //                 it. GlassBand backs it instead: its 'content' surface is
    //                 `bg-themewhite/15`, which over a themewhite surface
    //                 composites to exactly themewhite where nothing is behind
    //                 it, and to blurred content where something is. Seamless in
    //                 BOTH themes only while the frost tint and the surface name
    //                 the same token — that mismatch is what made glass drift
    //                 light vs dark before.
    const verticalPad = isMobile
        // Glass keeps a bottom feather zone so the masked blur fades to nothing
        // below the button row instead of ending on a hard CSS line.
        ? (mobileFullScreen
            ? `pt-[max(0.75rem,var(--sat,0px))] ${glass ? 'pb-4' : 'pb-2.5'}`
            : (glass ? 'pb-4' : 'pb-2.5'))
        : (glass ? 'pt-2.5 pb-4' : 'py-2.5');
    // Match the content gutters (px-4 mobile / px-5 desktop) so the header's
    // left edge lines up with the body underneath it.
    const horizontalPad = isMobile ? 'px-4' : 'px-5';
    // Desktop only: a hairline under the header so the panel reads as a titled
    // window rather than one undifferentiated slab. Mobile keeps the seamless
    // look (the drag handle already marks the top), and glass never gets a line
    // — a floating frosted band that ends on a hard rule stops reading as glass.
    // Suppressed while faded so a collapsed header doesn't leave a stray rule.
    const desktopBorder = !isMobile && !glass && !headerFaded ? ' border-b border-tertiary/10' : '';
    return (
        <div className={`shrink-0 ${glass ? 'relative' : 'bg-themewhite'}${desktopBorder}`}>
            {/* Glass: one frosted+masked backdrop covering the WHOLE header (drag
             * handle + title row) so the blur hugs the drawer's top edge and
             * feathers to nothing at the bottom — no transparent strip up top. */}
            {glass && <GlassBand edge="top" className="inset-0" />}
            {/* Drag handle — visible on mobile, hidden for full-screen drawers */}
            {isMobile && !mobileFullScreen && (
                <div className="flex justify-center pt-1.5 pb-1" data-drag-zone style={{ touchAction: 'none' }}>
                    <div className="w-9 h-1 rounded-full bg-tertiary/25" />
                </div>
            )}
            {/* Title row — fades when headerFaded is true */}
            <div
                className="overflow-hidden"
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
                        <div className={`flex items-center gap-2 min-w-0 transition-all duration-200${rightContentFill ? ' w-0 overflow-hidden' : ''}`}>
                            {leftContent && <div className="shrink-0">{leftContent}</div>}
                            <div
                                className="shrink-0 overflow-hidden transition-all duration-200"
                                style={{
                                    width: showBack && onBack ? (isMobile ? 45 : 36) : 0,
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
                        <div className={`flex items-center gap-2${rightContentFill ? ' flex-1 min-w-0' : rightContent ? ' flex-1 min-w-0 justify-end' : ' shrink-0'}`}>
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
            {/* Extra row — persists below the title row */}
            {extraRow}
        </div>
    );
}

interface BaseDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    /** Children can be ReactNode or a render function receiving handleClose */
    children: ReactNode | DrawerRenderProp;
    fullHeight?: string;
    disableDrag?: boolean;
    /** Desktop edge the panel enters from; it pushes what's beneath toward the
     *  opposite edge. Default 'right' */
    desktopPosition?: DrawerSide;
    /** Desktop panel size. 'half' (left 45%, right 55%) pushes what's beneath by
     *  its own width and dims it, like the root left-nav. Default 'full' */
    desktopSize?: 'full' | 'half';
    /** If true, only render mobile drawer (no desktop panel). Default false */
    mobileOnly?: boolean;
    /** Extra className for the mobile drawer container */
    mobileClassName?: string;
    /** z-index class for mobile backdrop and drawer. Default 'z-60' */
    zIndex?: string;
    /** Optional header config. When provided, BaseDrawer renders a standardized
     *  header with drag handle (mobile), title, back button (optional), and
     *  close button (always). Children render below the header. */
    header?: DrawerHeaderConfig;
    /** When true, mobile drawer expands to 100dvh with no border-radius,
     *  drag is disabled, and the built-in header is hidden (children provide their own). */
    mobileFullScreen?: boolean;
    /** When true on mobile, the drawer floats as an inset card with margin,
     *  full border-radius, and elevated shadow instead of sitting flush at the bottom. */
    mobileFloating?: boolean;
    /** When true, fades the DrawerHeader content row (title, buttons) while keeping the drag handle visible. */
    headerFaded?: boolean;
    /** When true, the header floats as a frosted OVERLAY above the content
     *  (rather than taking flow space) and content scrolls up behind it, blurred
     *  — iOS large-title style. Use for drawers whose content owns the full box:
     *  a map, a canvas, a custom scroller. The frost is NOT decoration — a
     *  floating header that is opaque merely hides what passes under it, which
     *  is a static bar with extra steps. See DrawerHeader for why the tint is
     *  seamless in both themes. The
     *  measured height is published as the `--drawer-header-h` CSS var on the
     *  panel root so consumers that own their scroll container (scrollDisabled)
     *  can pad their content with `pt-[var(--drawer-header-h)]`. Opt-in so the
     *  rest of the app keeps the static-header behavior. Default false. */
    glassHeader?: boolean;
    /** When this value changes, BaseDrawer's built-in scroll container resets to
     *  the top. Use for multi-view drawers that reuse one scroller across internal
     *  navigation (mimics the fresh-scroller-per-panel reset that scrollDisabled
     *  layouts get for free). No-op when scrollDisabled (consumer owns scroll). */
    scrollResetKey?: string | number;
    /** Skip the built-in scroll container. Header renders fixed above children.
     *  Use for sidebar layouts that manage per-pane scroll. Default false. */
    scrollDisabled?: boolean;
    /** Padding preset applied inside the scroll container.
     *  'standard' = 'px-4 py-3 md:p-5 pb-8'
     *  'compact'  = 'px-4 pb-6'
     *  Default: no padding (children handle their own). */
    contentPadding?: 'standard' | 'compact';
    /** Mobile drawer's initial open position as a percentage of `fullHeight`
     *  (20–100). Default 100 = fully open. Use a smaller value (e.g. 50) to
     *  land partially open — user drags up to expand, down to dismiss. */
    initialPosition?: number;
    /** When true, drag-release settles back to `initialPosition` instead of
     *  snapping to fully-open. Down-fling-to-close still works. Use for
     *  drawers that should stay at their partial height even when the user
     *  taps a header pill or starts a stray drag. */
    lockPosition?: boolean;
    /** Peek-style two-snap behavior. When set, the drawer lands at this
     *  percentage on open (overrides `initialPosition`), drag-down release
     *  settles back to peek instead of closing, and drag-up release snaps
     *  to fully-open (100). Down-fling-to-close still works. Range 10–60. */
    peekPosition?: number;
    /** Disable drag-to-dismiss. Drawer can still be expanded/minimized via
     *  drag (between peek and 100), but a downward fling or release past the
     *  dismiss threshold snaps back to peek instead of closing. The only path
     *  to onClose is the X button. Requires `peekPosition` to be set. */
    noDragDismiss?: boolean;
    mobilePanel?: boolean;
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

    // Glass-header prototype: measure the floating header so content can be
    // padded to clear it (and slide behind it). Published as --drawer-header-h.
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

    // Reset the built-in scroller to top when the consumer's view key changes.
    useEffect(() => {
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }, [scrollResetKey]);

    const useMobileLayout = mobileOnly || isMobile;
    const panelMode = mobilePanel && useMobileLayout;
    const fullScreen = mobileFullScreen || mobilePanel;

    // Desktop push: register before paint so an entering drawer's first frame
    // already sits off its own edge.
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
    // Closing because a newer drawer replaced this one: leave the way it pushes,
    // all the way off, however wide the new drawer is.
    const replacedShift = !isVisible && newestDrawer && newestDrawer.seq > pushSeq.current
        ? (newestDrawer.side === 'left' ? 1 : -1)
        : 0;
    const shift = replacedShift || drawersAbove.reduce((total, d) => total + drawerShift(d), 0);
    // translateX percentages resolve against this panel's own width.
    const desktopTranslate = shift
        ? `${(shift / panelWidth) * 100}%`
        : desktopOpen
            ? '0'
            : (desktopPosition === 'left' ? '-100%' : '100%');
    const desktopHalf = isHalf && !useMobileLayout;
    // Above full panels so its scrim dims the parent whatever the mount order.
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

            // Animate mobile drawer in (desktop ignores drawerPosition)
            setTimeout(() => {
                setDrawerPosition(restPosition);
            }, DRAWER_TIMING.OPEN_DELAY);

            // Desktop: delay open state so the closed frame renders first,
            // allowing the CSS transition to animate.
            desktopOpenRef.current = window.setTimeout(() => {
                setDesktopOpen(true);
            }, DRAWER_TIMING.OPEN_DELAY);
        } else {
            // Start closing animation
            setDrawerPosition(0);
            setDismissing(true);
            setDesktopOpen(false);

            timeoutRef.current = setTimeout(() => {
                setIsMounted(false);
                document.body.style.overflow = '';
            }, DRAWER_TIMING.TRANSITION); // Match animation duration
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
            // Cubic ease-out: 1 - (1 - t)^3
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
            // Only allow drag from drag-zone elements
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
                    // Peek mode: fling-down closes (unless noDragDismiss); otherwise
                    // snap to peek or fully open. With noDragDismiss the drawer can
                    // be minimized to peek but never dismissed by drag — only the X
                    // button calls onClose.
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

    // Mobile: animated slide-down close; Desktop: immediate close
    const mobileHandleClose = useCallback(() => {
        animateToPosition(0);
    }, [animateToPosition]);

    const desktopHandleClose = useCallback(() => {
        onClose();
    }, [onClose]);

    // Stable close handler that always dispatches to the current layout's handler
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

    // Resolve children ONCE — single React tree, no duplicate component instances
    const resolvedChildren = (
        <ShellCardContext.Provider value={null}>
            <DrawerTravelContext.Provider value={travel}>
                {typeof children === 'function' ? (children as DrawerRenderProp)(handleClose) : children}
            </DrawerTravelContext.Provider>
        </ShellCardContext.Provider>
    );

    const mobileHeight = fullScreen ? '100dvh' : fullHeight;

    if (!isMounted && !isVisible) return null;

    return (
        <>
            {/* Backdrop. Desktop half panels dim the pushed content,
                and drop it under a full panel above.
                Desktop full panels have none: nothing is left to dim. */}
            {desktopHalf && (
                <Scrim
                    progress={desktopOpen && !drawersAbove.some((d) => d.width === 1) ? 1 : 0}
                    zIndexClass={panelZIndex}
                    transition={DRAWER_FADE_TRANSITION}
                    onClick={handleClose}
                />
            )}
            {useMobileLayout && (
                // progress is the drawer's TRAVEL fraction (0 -> 1), not a dim
                // level — the tint lives in Scrim's class. Parking this below 1
                // at rest would composite the paint away. See Scrim.tsx.
                <Scrim
                    progress={drawerPosition / 100}
                    zIndexClass={zIndex}
                    transition={panelMode ? DRAWER_FADE_TRANSITION : isDragging ? 'none' : 'opacity 300ms ease-out'}
                    onClick={handleClose}
                />
            )}

            {/* Drawer / Panel — single container that adapts to viewport.
                Desktop: flat, pushes what's beneath toward the opposite edge on
                the same transition as the root left-nav. */}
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
                    bottom: mobileFloating ? 12 : 0,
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
                    /* Header rendered once. With glassHeader it floats as a
                     * frosted overlay so content scrolls up behind it; otherwise
                     * it takes flow space, opaque. Same colour either way. */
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
                                onClose={handleClose}
                                isMobile={useMobileLayout}
                                headerFaded={headerFaded}
                                mobileFullScreen={fullScreen && useMobileLayout}
                                glass={glassHeader}
                            />
                        </div>
                    );
                    return scrollDisabled ? (
                        /* Fixed header + raw children (sidebar layouts manage their own scroll).
                         * With a floating header the consumer pads its own scroller
                         * via pt-[var(--drawer-header-h)]. */
                        <>
                            {headerElement}
                            <div className={`flex-1 min-h-0${glassHeader ? ' isolate' : ''}`}>
                                {resolvedChildren}
                            </div>
                        </>
                    ) : (
                        /* Static header + scrollable content */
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

