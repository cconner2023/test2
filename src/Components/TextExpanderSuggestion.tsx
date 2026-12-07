import { useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X, Layers } from 'lucide-react';
import { Z, OverlayStackContext, STACK_BUMP, SHEET_FLOAT } from '@/Components/primitives/BaseOverlay';
import { DRAWER_TIMING } from '@/Utilities/constants';
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill';
import { useIsMobile } from '@/Hooks/useIsMobile';
import { useKeyboardViewport } from '@/Hooks/useKeyboardViewport';
import type { TextExpander } from '../Data/User';
import type { MergedTextExpander } from '../Hooks/useMergedNoteContent';

export const EXPANDER_LIST_ID = 'text-expander-matches';
export const expanderOptionId = (i: number) => `${EXPANDER_LIST_ID}-opt-${i}`;

export const EXPANDER_BAR_H = 72;

const MAX_SHOWN = 8;
const LIST_MAX_H = 164;
const ROW_H = 37;
const LIST_GAP = 6;

interface TextExpanderSuggestionProps {
    suggestions: MergedTextExpander[];
    selectedIndex: number;
    onDismiss: () => void;
    onAccept?: (expander: TextExpander) => void;
    anchorRef: RefObject<HTMLElement | null>;
}

function previewOf(s: MergedTextExpander, limit: number): string {
    if (s.template && s.template.length > 0) {
        return s.template.length === 1 ? '1 step template' : `${s.template.length} step template`;
    }
    const firstLine = s.expansion.split('\n')[0];
    const isMultiLine = s.expansion.includes('\n');
    return firstLine.length > limit
        ? `${firstLine.slice(0, limit - 3)}...`
        : firstLine + (isMultiLine ? ' ...' : '');
}

const sourceOf = (s: MergedTextExpander) => (s.sourceCollides ? s.sourceClinicName ?? 'Personal' : null);

function useScrollSelectedIntoView(selectedIndex: number) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = ref.current?.querySelector<HTMLElement>(`[data-opt="${selectedIndex}"]`);
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [selectedIndex]);
    return ref;
}

function useOverlayZ() {
    const ceiling = useContext(OverlayStackContext);
    return Math.max(ceiling + STACK_BUMP, Z.POPOVER);
}

export const TextExpanderSuggestion = (props: TextExpanderSuggestionProps) => {
    const mobile = useIsMobile();
    return mobile ? <ExpanderAccessoryBar {...props} /> : <ExpanderList {...props} />;
};

const ExpanderAccessoryBar = ({ suggestions, selectedIndex, onDismiss, onAccept }: TextExpanderSuggestionProps) => {
    const kb = useKeyboardViewport(true);
    const zIndex = useOverlayZ();
    const [shown, setShown] = useState(false);
    useEffect(() => {
        const t = window.setTimeout(() => setShown(true), DRAWER_TIMING.OPEN_DELAY);
        return () => window.clearTimeout(t);
    }, []);
    const scrollerRef = useScrollSelectedIntoView(selectedIndex);
    const items = suggestions.slice(0, MAX_SHOWN);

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
            <div
                ref={scrollerRef}
                role="listbox"
                id={EXPANDER_LIST_ID}
                aria-label="Text expander matches"
                className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto touch-pan-xy"
            >
                {items.map((s, i) => {
                    const isSelected = i === selectedIndex;
                    const hasTemplate = !!s.template && s.template.length > 0;
                    const sourceLabel = sourceOf(s);
                    return (
                        <button
                            key={`${s.abbr}-${i}`}
                            type="button"
                            role="option"
                            id={expanderOptionId(i)}
                            data-opt={i}
                            aria-selected={isSelected}
                            onClick={() => onAccept?.(s)}
                            className={`shrink-0 h-11 flex items-center gap-1.5 px-2.5 rounded-xl border active:scale-[0.97] transition-transform ${
                                isSelected
                                    ? 'border-themeblue2/40 bg-themeblue2/12'
                                    : 'border-themeblue2/15 bg-themewhite2'
                            }`}
                        >
                            <code className="shrink-0 font-mono text-[9pt] font-semibold text-themeblue2">{s.abbr}</code>
                            {hasTemplate && <Layers size={12} className="shrink-0 text-themepurple/70" />}
                            <span className="text-[10pt] text-tertiary max-w-[11rem] truncate">{previewOf(s, 48)}</span>
                            {sourceLabel && (
                                <span className="shrink-0 text-[8pt] font-medium text-themeblue2/80 bg-themeblue2/10 px-1.5 py-0.5 rounded-full max-w-[5rem] truncate">
                                    {sourceLabel}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss suggestions"
                tabIndex={-1}
                className={`relative shrink-0 w-11 h-11 flex items-center justify-center rounded-xl text-tertiary active:scale-95 ${TOUCH_HIT}`}
            >
                <X size={18} />
            </button>
        </div>,
        document.body,
    );
};

const ExpanderList = ({ suggestions, selectedIndex, onDismiss, onAccept, anchorRef }: TextExpanderSuggestionProps) => {
    const scrollerRef = useScrollSelectedIntoView(selectedIndex);
    const zIndex = useOverlayZ();
    const items = suggestions.slice(0, MAX_SHOWN);

    const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const place = () => {
            const r = anchor.getBoundingClientRect();
            const h = Math.min(items.length * ROW_H + 2, LIST_MAX_H);
            const below = window.innerHeight - r.bottom - LIST_GAP;
            const up = below < h && r.top - LIST_GAP > below;
            setBox({
                left: r.left,
                width: r.width,
                top: up ? undefined : r.bottom + LIST_GAP,
                bottom: up ? window.innerHeight - r.top + LIST_GAP : undefined,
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
    }, [anchorRef, items.length]);

    if (!box) return null;

    return createPortal(
        <div
            onMouseDown={(e) => e.preventDefault()}
            className={`fixed flex items-stretch rounded-lg bg-themewhite border border-themeblue2/25 shadow-lg overflow-hidden ${
                box.top === undefined ? 'animate-surface-in' : 'animate-surface-in-down'
            }`}
            style={{ top: box.top, bottom: box.bottom, left: box.left, width: box.width || undefined, minWidth: 220, zIndex }}
        >
            <div
                ref={scrollerRef}
                role="listbox"
                id={EXPANDER_LIST_ID}
                aria-label="Text expander matches"
                className="flex-1 min-w-0 overflow-y-auto overscroll-contain"
                style={{ maxHeight: LIST_MAX_H }}
            >
                {items.map((s, i) => {
                    const isSelected = i === selectedIndex;
                    const hasTemplate = !!s.template && s.template.length > 0;
                    const sourceLabel = sourceOf(s);
                    return (
                        <div
                            key={`${s.abbr}-${i}`}
                            role="option"
                            id={expanderOptionId(i)}
                            data-opt={i}
                            aria-selected={isSelected}
                            onClick={() => onAccept?.(s)}
                            className={`flex items-center gap-2 px-3 py-2 cursor-pointer active:bg-themeblue2/12 ${
                                isSelected ? 'bg-themeblue2/8' : ''
                            } ${i > 0 ? 'border-t border-tertiary/8' : ''}`}
                        >
                            <code className="shrink-0 text-[9pt] font-mono font-semibold bg-themeblue2/10 text-themeblue2 px-1.5 py-0.5 rounded">
                                {s.abbr}
                            </code>
                            {hasTemplate && <Layers size={11} className="shrink-0 text-themepurple/70" />}
                            <span className="shrink-0 text-tertiary text-[10pt]">&rarr;</span>
                            <span className="text-sm text-tertiary truncate flex-1 min-w-0">{previewOf(s, 80)}</span>
                            {sourceLabel && (
                                <span className="shrink-0 text-[8pt] font-medium text-themeblue2/80 bg-themeblue2/8 px-1.5 py-0.5 rounded-full max-w-[6rem] truncate">
                                    {sourceLabel}
                                </span>
                            )}
                            {isSelected && (
                                <kbd className="shrink-0 text-[9pt] text-tertiary border border-tertiary/15 rounded px-1.5 py-0.5 font-mono">
                                    Enter &crarr;
                                </kbd>
                            )}
                        </div>
                    );
                })}
            </div>
            <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss suggestions"
                tabIndex={-1}
                className="shrink-0 w-8 flex items-start justify-center pt-2 border-l border-tertiary/8 text-tertiary hover:bg-tertiary/10 transition-colors"
            >
                <X size={14} />
            </button>
        </div>,
        document.body,
    );
};
