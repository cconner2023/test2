import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Z, OverlayStackContext, STACK_BUMP, SHEET_FLOAT } from '@/Components/primitives/BaseOverlay';
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill';
import { DRAWER_TIMING } from '@/Utilities/constants';
import { useKeyboardViewport } from '@/Hooks/useKeyboardViewport';

export const ACCESSORY_BAR_H = 72;
export const ANCHORED_MAX_H = 164;
const ANCHOR_GAP = 6;

export function useAccessoryZ() {
    const ceiling = useContext(OverlayStackContext);
    return Math.max(ceiling + STACK_BUMP, Z.POPOVER);
}

export function useScrollSelectedIntoView(selectedIndex: number, resetKey?: string) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = ref.current?.querySelector<HTMLElement>(`[data-opt="${selectedIndex}"]`);
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [selectedIndex, resetKey]);
    return ref;
}

interface AccessoryBarProps {
    onDismiss: () => void;
    dismissLabel: string;
    children: ReactNode;
}

export const AccessoryBar = ({ onDismiss, dismissLabel, children }: AccessoryBarProps) => {
    const kb = useKeyboardViewport(true);
    const zIndex = useAccessoryZ();
    const [shown, setShown] = useState(false);
    useEffect(() => {
        const t = window.setTimeout(() => setShown(true), DRAWER_TIMING.OPEN_DELAY);
        return () => window.clearTimeout(t);
    }, []);

    return createPortal(
        <div
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            className={`fixed flex items-stretch gap-1 overflow-hidden pl-3 pr-1.5 py-1.5 transition-transform duration-300 ease-out ${SHEET_FLOAT.SKIN}`}
            style={{
                left: SHEET_FLOAT.INSET,
                right: SHEET_FLOAT.INSET,
                bottom: kb
                    ? `calc(${SHEET_FLOAT.INSET} + ${kb.bottom}px)`
                    : `max(${SHEET_FLOAT.INSET}, calc(var(--sab, 0px) + 0.375rem))`,
                borderRadius: SHEET_FLOAT.PUCK_RADIUS,
                boxShadow: SHEET_FLOAT.SHADOW,
                transform: shown
                    ? 'translateY(0)'
                    : `translateY(calc(100% + ${SHEET_FLOAT.INSET} + var(--sab, 0px)))`,
                zIndex,
            }}
        >
            {children}
            <button
                type="button"
                onClick={onDismiss}
                aria-label={dismissLabel}
                tabIndex={-1}
                className={`relative shrink-0 w-11 h-11 flex items-center justify-center rounded-xl text-tertiary active:scale-95 ${TOUCH_HIT}`}
            >
                <X size={18} />
            </button>
        </div>,
        document.body,
    );
};

interface AnchoredPanelProps {
    anchorRef: RefObject<HTMLElement | null>;
    estHeight: number;
    onDismiss: () => void;
    dismissLabel: string;
    children: ReactNode;
}

export const AnchoredPanel = ({ anchorRef, estHeight, onDismiss, dismissLabel, children }: AnchoredPanelProps) => {
    const zIndex = useAccessoryZ();
    const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);

    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const place = () => {
            const r = anchor.getBoundingClientRect();
            const below = window.innerHeight - r.bottom - ANCHOR_GAP;
            const up = below < estHeight && r.top - ANCHOR_GAP > below;
            setBox({
                left: r.left,
                width: r.width,
                top: up ? undefined : r.bottom + ANCHOR_GAP,
                bottom: up ? window.innerHeight - r.top + ANCHOR_GAP : undefined,
            });
        };
        place();
        const ro = new ResizeObserver(place);
        ro.observe(anchor);
        window.addEventListener('resize', place, { passive: true });
        window.addEventListener('scroll', place, { passive: true, capture: true });
        return () => {
            ro.disconnect();
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [anchorRef, estHeight]);

    if (!box) return null;

    return createPortal(
        <div
            onMouseDown={(e) => e.preventDefault()}
            className={`fixed flex items-stretch rounded-lg bg-themewhite border border-themeblue2/25 shadow-lg overflow-hidden ${
                box.top === undefined ? 'animate-surface-in' : 'animate-surface-in-down'
            }`}
            style={{ top: box.top, bottom: box.bottom, left: box.left, width: box.width || undefined, minWidth: 220, zIndex }}
        >
            {children}
            <button
                type="button"
                onClick={onDismiss}
                aria-label={dismissLabel}
                tabIndex={-1}
                className="shrink-0 w-8 flex items-start justify-center pt-2 border-l border-tertiary/8 text-tertiary hover:bg-tertiary/10 transition-colors"
            >
                <X size={14} />
            </button>
        </div>,
        document.body,
    );
};
