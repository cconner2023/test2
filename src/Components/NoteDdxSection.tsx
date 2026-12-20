import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { TextSectionEditor } from '@/Components/Provider/ProviderPaneSections';
import type { StackScreen } from './stackNav';

export interface DdxEdit {
    available: string[];
    selected: string[];
    custom: string[];
    onChange: (next: { selected: string[]; custom: string[] }) => void;
}

const LABEL = 'text-[9pt] font-semibold text-tertiary uppercase tracking-widest pb-2';

function DdxEditor({ edit }: { edit: DdxEdit }) {
    const { available, selected, custom, onChange } = edit;
    const freeText = custom.join('\n');
    const unselected = available.filter(d => !selected.includes(d));

    const toggle = (dx: string) => onChange({
        selected: selected.includes(dx) ? selected.filter(d => d !== dx) : [...selected, dx],
        custom,
    });

    const setFreeText = (v: string) => onChange({ selected, custom: v.trim() ? [v] : [] });

    return (
        <div className="space-y-3">
            <div>
                <p className={LABEL}>Free Text</p>
                <TextSectionEditor value={freeText} onChange={setFreeText} placeholder="Free text…" flush />
            </div>

            {selected.length > 0 && (
                <div className="border-b border-primary/6 pb-2">
                    <p className={`${LABEL} pt-1 pb-1`}>Selected</p>
                    <div className="rounded-xl overflow-hidden">
                        {selected.map((dx, i) => (
                            <div
                                key={dx}
                                className={`flex items-center gap-2 px-3 py-2.5 bg-tertiary/4 ${i > 0 ? 'border-t border-tertiary/10' : ''}`}
                            >
                                <span className="text-[9pt] text-tertiary w-4 text-right shrink-0">{i + 1}.</span>
                                <span className="flex-1 text-[11pt] text-primary min-w-0 truncate">{dx}</span>
                                <button
                                    type="button"
                                    onClick={() => toggle(dx)}
                                    aria-label={`Remove ${dx}`}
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
                    <p className={LABEL}>Suggested</p>
                    <div className="space-y-0.5">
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
    );
}

export function ddxPaneScreen(edit: DdxEdit, headerActions: ReactNode): StackScreen {
    return {
        title: 'Differential Diagnosis',
        headerActions,
        render: () => <DdxEditor edit={edit} />,
    };
}
