import { useState, type ReactNode } from 'react';
import { Plus, X, RotateCcw } from 'lucide-react';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { FooterPill } from '@/Components/primitives/FooterPill';
import { TextInput } from '@/Components/primitives/FormInputs';
import type { StackScreen } from './stackNav';

export interface DdxEdit {
    available: string[];
    selected: string[];
    custom: string[];
    onChange: (next: { selected: string[]; custom: string[] }) => void;
}

function DdxEditor({ edit, inputRef }: { edit: DdxEdit; inputRef?: React.Ref<HTMLInputElement> }) {
    const [draft, setDraft] = useState('');
    const { available, selected, custom, onChange } = edit;

    const toggle = (dx: string) => {
        if (available.includes(dx)) {
            onChange({
                selected: selected.includes(dx) ? selected.filter(d => d !== dx) : [...selected, dx],
                custom,
            });
        } else {
            onChange({ selected, custom: custom.filter(d => d !== dx) });
        }
    };

    const submit = () => {
        const v = draft.trim();
        if (!v) return;
        if (!selected.includes(v) && !custom.includes(v)) onChange({ selected, custom: [...custom, v] });
        setDraft('');
    };

    const combined = [...selected, ...custom];
    const unselected = available.filter(d => !selected.includes(d));

    return (
        <div className="-mx-4 -my-3">
            <div className="flex items-center border-b border-primary/6">
                <div className="flex-1 min-w-0">
                    <TextInput
                        bare
                        inputRef={inputRef}
                        value={draft}
                        onChange={setDraft}
                        placeholder="Add differential..."
                        ariaLabel="Add differential"
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
                    />
                </div>
                {draft.trim() && (
                    <button
                        type="button"
                        onClick={submit}
                        aria-label="Add differential"
                        className="shrink-0 w-9 h-9 mr-3 rounded-full bg-themeblue3 text-white flex items-center justify-center active:scale-95 transition-all"
                    >
                        <Plus size={16} />
                    </button>
                )}
            </div>
            <div className="py-1.5">
                {combined.length > 0 && (
                    <div className="px-3 pb-2.5">
                        <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-wider pb-1.5">Selected</p>
                        <div className="rounded-xl overflow-hidden">
                            {combined.map((dx, i) => (
                                <div
                                    key={dx}
                                    className={`flex items-center gap-2 px-3 py-2.5 bg-tertiary/4 ${i > 0 ? 'border-t border-tertiary/10' : ''}`}
                                >
                                    <span className="text-[9pt] text-tertiary w-4 text-right shrink-0">{i + 1}.</span>
                                    <span className="flex-1 text-[11pt] text-primary min-w-0 truncate">{dx}</span>
                                    <button
                                        type="button"
                                        onClick={() => toggle(dx)}
                                        className="shrink-0 p-1 text-tertiary active:text-themeredred transition-colors"
                                    >
                                        <X size={12} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {unselected.length > 0 && (
                    <div>
                        {combined.length > 0 && (
                            <p className="px-3 text-[9pt] font-semibold text-tertiary uppercase tracking-wider pb-0.5">Suggested</p>
                        )}
                        <div className="px-3 pb-2 space-y-0.5">
                            {unselected.map(dx => (
                                <button
                                    key={dx}
                                    type="button"
                                    onClick={() => toggle(dx)}
                                    className="flex items-center gap-2.5 w-full text-left py-1.5 px-2 rounded-lg transition-colors active:scale-[0.98] hover:bg-tertiary/5"
                                >
                                    <span className="w-4 h-4 rounded-full shrink-0 ring-[1.5px] ring-inset ring-tertiary/25 bg-transparent" />
                                    <span className="text-sm text-primary min-w-0 truncate">{dx}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export function ddxPaneScreen(edit: DdxEdit, headerActions: ReactNode): StackScreen {
    const field: { el: HTMLInputElement | null } = { el: null };
    const hasPicks = edit.selected.length > 0 || edit.custom.length > 0;
    return {
        title: 'Differential Diagnosis',
        headerActions,
        footer: (
            <FooterPill side="left">
                <ActionButton icon={Plus} label="Add differential" onClick={() => field.el?.focus()} />
                {hasPicks && <ActionButton icon={RotateCcw} label="Reset" onClick={() => edit.onChange({ selected: [], custom: [] })} />}
            </FooterPill>
        ),
        render: () => <DdxEditor edit={edit} inputRef={(el) => { field.el = el }} />,
    };
}
