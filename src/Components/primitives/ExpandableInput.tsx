import { useState, useRef, useCallback, useEffect } from 'react';
import { Brackets } from 'lucide-react';
import { useTextExpander } from '@/Hooks/useTextExpander';
import { useTemplateSession } from '@/Hooks/useTemplateSession';
import { TextExpanderSuggestion, EXPANDER_LIST_ID, EXPANDER_BAR_H, expanderOptionId } from '@/Components/TextExpanderSuggestion';
import { TextTemplatePicker } from '@/Components/TextTemplatePicker';
import { TemplateOverlay } from '@/Components/TemplateOverlay';
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill';
import { MAP_CTRL_SKIN, MAP_CTRL_ARMED } from '@/Components/MapOverlay/mapControls';
import { useIsMobile } from '@/Hooks/useIsMobile';
import type { TextExpander } from '@/Data/User';
import type { MergedTextExpander } from '@/Hooks/useMergedNoteContent';
import { MarkedText } from '@/Components/MarkedText';
import type { SeedMark } from '@/Utilities/noteSeed';

interface ExpandableInputProps {
    value: string;
    onChange: (value: string) => void;
    expanders: MergedTextExpander[];
    placeholder?: string;
    className?: string;
    multiline?: boolean;
    onClick?: (e: React.MouseEvent) => void;
    triggerFlush?: boolean;
    marks?: SeedMark[];
}

export function ExpandableInput({
    value,
    onChange,
    expanders,
    placeholder,
    className,
    multiline = false,
    onClick,
    triggerFlush = false,
    marks,
}: ExpandableInputProps) {
    const [cursorPosition, setCursorPosition] = useState(0);
    const [focused, setFocused] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const touch = useIsMobile();
    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
    const triggerRef = useRef<HTMLSpanElement>(null);

    const { suggestions, selectedIndex, accept, dismiss, selectNext, selectPrev } =
        useTextExpander({ text: value, cursorPosition, expanders });

    const {
        session: templateSession,
        stepStartRef,
        startSession,
        fillCurrentAndAdvance,
        dismissDropdown,
        selectNextChoice,
        selectPrevChoice,
        endSession,
    } = useTemplateSession();

    const hasSuggestions = focused && suggestions.length > 0 && !templateSession.isActive;
    const showTemplatesTrigger = multiline && expanders.length > 0 && !templateSession.isActive;

    const applyCursor = useCallback((pos: number) => {
        setCursorPosition(pos);
        requestAnimationFrame(() => {
            const el = inputRef.current;
            if (el) el.setSelectionRange(pos, pos);
        });
    }, []);

    const handleSelect = useCallback((e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setCursorPosition(e.currentTarget.selectionStart ?? 0);
    }, []);

    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        onChange(e.target.value);
        setCursorPosition(e.target.selectionStart ?? 0);
    }, [onChange]);

    const handleAccept = useCallback((expander?: TextExpander) => {
        const target = expander ?? suggestions[selectedIndex];
        const result = accept(expander);
        if (!result) return;

        if (target?.template && target.template.length > 0) {
            const tmpl = startSession(result.newText, result.newCursorPosition, target.template);
            onChange(tmpl.newText);
            applyCursor(tmpl.cursorPosition);
            return;
        }

        onChange(result.newText);
        applyCursor(result.newCursorPosition);
    }, [accept, suggestions, selectedIndex, onChange, startSession, applyCursor]);

    const handlePick = useCallback((expander: TextExpander) => {
        const raw = inputRef.current?.selectionStart;
        const pos = Math.min(typeof raw === 'number' ? raw : value.length, value.length);
        if (expander.template && expander.template.length > 0) {
            const tmpl = startSession(value, pos, expander.template);
            onChange(tmpl.newText);
            applyCursor(tmpl.cursorPosition);
        } else {
            const newText = value.slice(0, pos) + expander.expansion + value.slice(pos);
            onChange(newText);
            applyCursor(pos + expander.expansion.length);
        }
        setPickerOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [value, onChange, startSession, applyCursor]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (templateSession.isActive && templateSession.activeNode) {
            const { activeNode } = templateSession;

            if (e.key === 'Escape') {
                e.preventDefault();
                if (activeNode.type === 'choice' && !activeNode.noInsert && templateSession.showDropdown) {
                    dismissDropdown();
                } else {
                    endSession();
                }
                return;
            }
            if (templateSession.showDropdown && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
                e.preventDefault();
                if (e.key === 'ArrowRight') selectNextChoice();
                else selectPrevChoice();
                return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (templateSession.showDropdown && templateSession.selectedChoiceIndex >= 0 && activeNode.type !== 'step') {
                    const opts = activeNode.options.filter((o) => o.trim() !== '');
                    if (templateSession.selectedChoiceIndex < opts.length) {
                        const result = fillCurrentAndAdvance(value, opts[templateSession.selectedChoiceIndex]);
                        if (result) { onChange(result.newText); applyCursor(result.cursorPosition); }
                    } else if (activeNode.type === 'choice') {
                        dismissDropdown();
                    }
                    return;
                }
                if (activeNode.type === 'branch') return;
                const typedValue = value.slice(stepStartRef.current, cursorPosition);
                const result = fillCurrentAndAdvance(value, typedValue);
                if (result) { onChange(result.newText); applyCursor(result.cursorPosition); }
                return;
            }
            if (activeNode.type === 'branch') {
                if (!e.shiftKey) e.preventDefault();
                return;
            }
            return;
        }

        if (!hasSuggestions) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            handleAccept();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            dismiss();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectNext();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectPrev();
        }
    }, [templateSession, hasSuggestions, handleAccept, dismiss, selectNext, selectPrev,
        value, cursorPosition, stepStartRef, fillCurrentAndAdvance, dismissDropdown,
        selectNextChoice, selectPrevChoice, endSession, onChange, applyCursor]);

    const handleFocus = useCallback(() => setFocused(true), []);
    const handleBlur = useCallback(() => {
        if (templateSession.isActive) endSession();
        setFocused(false);
    }, [templateSession.isActive, endSession]);

    useEffect(() => {
        const el = inputRef.current;
        if (el && multiline) {
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
            if (document.activeElement === el) {
                el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }, [value, multiline]);

    const sharedProps = {
        value,
        onChange: handleChange,
        onSelect: handleSelect,
        onKeyDown: handleKeyDown,
        onFocus: handleFocus,
        onBlur: handleBlur,
        onClick,
        placeholder,
        className: `${className} flex-1 min-w-0`,
        style: touch && (hasSuggestions || templateSession.isActive) ? { scrollMarginBottom: EXPANDER_BAR_H } : undefined,
        role: 'combobox' as const,
        'aria-expanded': hasSuggestions,
        'aria-autocomplete': 'list' as const,
        'aria-controls': hasSuggestions ? EXPANDER_LIST_ID : undefined,
        'aria-activedescendant': hasSuggestions ? expanderOptionId(selectedIndex) : undefined,
    };

    return (
        <div className="relative">
            <div className={`flex gap-2 ${multiline ? 'items-start' : 'items-center'}`}>
                {multiline ? (
                    <div className="relative flex flex-1 min-w-0">
                        {marks && marks.length > 0 && (
                            <div
                                aria-hidden
                                className={`${className} input-mirror absolute inset-0 whitespace-pre-wrap break-words pointer-events-none select-none`}
                                style={{ color: 'transparent' }}
                            >
                                <MarkedText text={value} marks={marks} />
                            </div>
                        )}
                        <textarea
                            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
                            {...sharedProps}
                            className={`${sharedProps.className} relative`}
                        />
                    </div>
                ) : (
                    <input
                        type="text"
                        ref={inputRef as React.RefObject<HTMLInputElement>}
                        {...sharedProps}
                    />
                )}
            </div>
            {hasSuggestions && (
                <TextExpanderSuggestion
                    suggestions={suggestions}
                    selectedIndex={selectedIndex}
                    onDismiss={dismiss}
                    onAccept={handleAccept}
                    anchorRef={inputRef}
                />
            )}
            {templateSession.isActive && templateSession.activeNode && (
                <TemplateOverlay
                    activeNode={templateSession.activeNode}
                    showDropdown={templateSession.showDropdown}
                    selectedChoiceIndex={templateSession.selectedChoiceIndex}
                    onSelectOption={(val) => {
                        const result = fillCurrentAndAdvance(value, val);
                        if (result) { onChange(result.newText); applyCursor(result.cursorPosition); }
                    }}
                    onDismissDropdown={dismissDropdown}
                    onEndSession={endSession}
                    anchorRef={inputRef}
                />
            )}
            {showTemplatesTrigger && !hasSuggestions && (
                <span
                    ref={triggerRef}
                    onMouseDown={(e) => e.preventDefault()}
                    className={`absolute top-0 z-10 ${triggerFlush ? 'right-[calc(16px-var(--inset-r))] md:right-[calc(12px-var(--inset-r))]' : 'right-0'}`}
                >
                    <button
                        type="button"
                        onClick={() => setPickerOpen((o) => !o)}
                        aria-label="Browse text templates"
                        title="Browse text templates"
                        style={{ borderRadius: touch ? 12 : 10 }}
                        className={`relative shrink-0 flex items-center justify-center border border-primary/10 ${MAP_CTRL_SKIN} ${TOUCH_HIT} ${
                            touch ? 'w-11 h-11' : 'w-9 h-9'
                        } ${pickerOpen ? MAP_CTRL_ARMED : ''}`}
                    >
                        <Brackets size={touch ? 22 : 20} />
                    </button>
                </span>
            )}
            <TextTemplatePicker
                isOpen={pickerOpen}
                anchorRef={triggerRef}
                expanders={expanders}
                onPick={handlePick}
                onClose={() => setPickerOpen(false)}
            />
        </div>
    );
}
