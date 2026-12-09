import { useState, useRef, useCallback, useEffect } from 'react';
import { X, Brackets } from 'lucide-react';
import { useTextExpander } from '@/Hooks/useTextExpander';
import { useTemplateSession } from '@/Hooks/useTemplateSession';
import { TextExpanderSuggestion, EXPANDER_LIST_ID, EXPANDER_BAR_H, expanderOptionId } from '@/Components/TextExpanderSuggestion';
import { TextTemplatePicker } from '@/Components/TextTemplatePicker';
import { TemplateOverlay } from '@/Components/TemplateOverlay';
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill';
import { useIsMobile } from '@/Hooks/useIsMobile';
import type { TextExpander } from '@/Data/User';
import type { MergedTextExpander } from '@/Hooks/useMergedNoteContent';

interface ExpandableInputProps {
    value: string;
    onChange: (value: string) => void;
    expanders: MergedTextExpander[];
    placeholder?: string;
    className?: string;
    /** Render as <textarea> instead of <input> */
    multiline?: boolean;
    onClick?: (e: React.MouseEvent) => void;
    /** Suppress the trailing clear (X) button — use when matching a plain text-input look. */
    hideClear?: boolean;
}

export function ExpandableInput({
    value,
    onChange,
    expanders,
    placeholder,
    className,
    multiline = false,
    onClick,
    hideClear = false,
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
    const hasValue = value.trim().length > 0;
    const showClose = focused || hasValue;
    // Browse affordance: only on multiline note editors that actually have templates,
    // and hidden while a template fill session is running.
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

        // Template expander — start a template session instead of plain insertion
        if (target?.template && target.template.length > 0) {
            // accept() replaced the abbreviation with '' — result.newText has abbr removed
            const tmpl = startSession(result.newText, result.newCursorPosition, target.template);
            onChange(tmpl.newText);
            applyCursor(tmpl.cursorPosition);
            return;
        }

        // Simple expander — apply the expansion text directly
        onChange(result.newText);
        applyCursor(result.newCursorPosition);
    }, [accept, suggestions, selectedIndex, onChange, startSession, applyCursor]);

    // Browse-picker insertion — no typed abbreviation to replace, so insert at the
    // caret (or end of text). A templated entry kicks off its fill session, just
    // like accepting one from the abbreviation suggestion list.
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
        // --- Template session keyboard handlers ---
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

        // --- Text expander keyboard handlers ---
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

    const handleClose = useCallback(() => {
        onChange('');
        setFocused(false);
        if (templateSession.isActive) endSession();
        inputRef.current?.blur();
    }, [onChange, templateSession.isActive, endSession]);

    const handleFocus = useCallback(() => setFocused(true), []);
    const handleBlur = useCallback(() => {
        if (templateSession.isActive) endSession();
        setFocused(false);
    }, [templateSession.isActive, endSession]);

    // Auto-resize textarea to fit content
    useEffect(() => {
        const el = inputRef.current;
        if (el && multiline) {
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
            // Scroll into view after resize so the input doesn't grow off-screen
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
                    <textarea
                        ref={inputRef as React.RefObject<HTMLTextAreaElement>}
                        {...sharedProps}
                    />
                ) : (
                    <input
                        type="text"
                        ref={inputRef as React.RefObject<HTMLInputElement>}
                        {...sharedProps}
                    />
                )}
                {!hideClear && (
                    <div className={`transition-all duration-200 overflow-hidden ${
                        showClose ? 'w-9 opacity-100' : 'w-0 opacity-0'
                    }`}>
                        <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleClose}
                            className="w-9 h-9 rounded-full flex items-center justify-center bg-tertiary/10 active:scale-95 shrink-0"
                            aria-label="Clear"
                        >
                            <X size={16} className="text-tertiary" />
                        </button>
                    </div>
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
                    className="absolute top-0 right-0 z-10"
                >
                    <button
                        type="button"
                        onClick={() => setPickerOpen((o) => !o)}
                        aria-label="Browse text templates"
                        title="Browse text templates"
                        style={{ borderRadius: touch ? 12 : 10 }}
                        className={`relative shrink-0 flex items-center justify-center active:scale-95 transition-all duration-200 ${TOUCH_HIT} ${
                            touch ? 'w-11 h-11' : 'w-9 h-9'
                        } ${pickerOpen ? 'bg-themeblue2 text-white' : 'bg-themeblue3 text-white'}`}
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
