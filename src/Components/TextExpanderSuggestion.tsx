import { type RefObject } from 'react';
import { Layers } from 'lucide-react';
import { useIsMobile } from '@/Hooks/useIsMobile';
import {
    AccessoryBar,
    AnchoredPanel,
    ACCESSORY_BAR_H,
    ANCHORED_MAX_H,
    useScrollSelectedIntoView,
} from '@/Components/primitives/InputAccessory';
import type { TextExpander } from '../Data/User';
import type { MergedTextExpander } from '../Hooks/useMergedNoteContent';

export const EXPANDER_LIST_ID = 'text-expander-matches';
export const expanderOptionId = (i: number) => `${EXPANDER_LIST_ID}-opt-${i}`;

export const EXPANDER_BAR_H = ACCESSORY_BAR_H;

const MAX_SHOWN = 8;
const ROW_H = 37;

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

export const TextExpanderSuggestion = (props: TextExpanderSuggestionProps) => {
    const mobile = useIsMobile();
    return mobile ? <ExpanderAccessoryBar {...props} /> : <ExpanderList {...props} />;
};

const ExpanderAccessoryBar = ({ suggestions, selectedIndex, onDismiss, onAccept }: TextExpanderSuggestionProps) => {
    const scrollerRef = useScrollSelectedIntoView(selectedIndex);
    const items = suggestions.slice(0, MAX_SHOWN);

    return (
        <AccessoryBar onDismiss={onDismiss} dismissLabel="Dismiss suggestions">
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
        </AccessoryBar>
    );
};

const ExpanderList = ({ suggestions, selectedIndex, onDismiss, onAccept, anchorRef }: TextExpanderSuggestionProps) => {
    const scrollerRef = useScrollSelectedIntoView(selectedIndex);
    const items = suggestions.slice(0, MAX_SHOWN);

    return (
        <AnchoredPanel
            anchorRef={anchorRef}
            estHeight={Math.min(items.length * ROW_H + 2, ANCHORED_MAX_H)}
            onDismiss={onDismiss}
            dismissLabel="Dismiss suggestions"
        >
            <div
                ref={scrollerRef}
                role="listbox"
                id={EXPANDER_LIST_ID}
                aria-label="Text expander matches"
                className="flex-1 min-w-0 overflow-y-auto overscroll-contain"
                style={{ maxHeight: ANCHORED_MAX_H }}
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
        </AnchoredPanel>
    );
};
