import { useMemo } from 'react';
import { Building2, TextCursorInput } from 'lucide-react';
import type { TextExpander } from '../../Data/User';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { PageSectionHeader } from '@/Components/primitives/Section';
import { RowMoreButton } from '@/Components/primitives/ListItemRow';
import { rowRect } from './contentPrimitives';

export const expansionPreview = (e: TextExpander): string => {
    if (e.template && e.template.length > 0) {
        return e.template.map(n => {
            switch (n.type) {
                case 'text': return n.content;
                case 'step': return `[${n.label}]`;
                case 'choice': return `[${n.label}]`;
                case 'branch': return `[${n.label || n.triggerField}]`;
            }
        }).join(' - ');
    }
    return e.expansion;
};

interface TextExpanderManagerProps {
    expanders: TextExpander[];
    filter?: string;
    clinicAbbrSet?: Set<string>;
    onTapRow: (expander: TextExpander, rect: DOMRect) => void;
    onMore: (expander: TextExpander, rect: DOMRect) => void;
}

export const TextExpanderManager = ({
    expanders, filter = '', clinicAbbrSet, onTapRow, onMore,
}: TextExpanderManagerProps) => {
    const lc = filter.trim().toLowerCase();
    const visible = useMemo(() => {
        if (!lc) return expanders;
        return expanders.filter(e =>
            e.abbr.toLowerCase().includes(lc) ||
            expansionPreview(e).toLowerCase().includes(lc)
        );
    }, [expanders, lc]);

    if (visible.length === 0) {
        return (
            <EmptyState
                variant="surface"
                icon={<TextCursorInput className="w-6 h-6" />}
                title="No matches"
                className="py-10"
            />
        );
    }

    return (
        <section>
            <PageSectionHeader>Templates</PageSectionHeader>
            <div className="rounded-xl bg-themewhite2 overflow-hidden">
                <div className="divide-y divide-primary/5">
                    {visible.map(e => {
                        const isClinic = clinicAbbrSet?.has(e.abbr.toLowerCase()) ?? false;
                        return (
                            <div
                                key={e.abbr}
                                data-list-row
                                className="w-full flex items-center gap-3 py-3 px-4 hover:bg-secondary/5 transition-all"
                            >
                                <button
                                    type="button"
                                    onClick={(ev) => onTapRow(e, rowRect(ev.currentTarget))}
                                    className="flex items-start gap-2 flex-1 min-w-0 text-left active:scale-[0.99] transition-transform"
                                >
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <p className="text-sm font-medium text-primary truncate">{e.abbr}</p>
                                            {isClinic && (
                                                <Building2 size={12} className="text-themeblue2 shrink-0" aria-label="Cluster" />
                                            )}
                                        </div>
                                        <p className="text-[9pt] text-tertiary mt-0.5 break-words">{expansionPreview(e)}</p>
                                    </div>
                                </button>
                                <RowMoreButton onMore={(rect) => onMore(e, rect)} />
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
};
