import { useMemo, type RefObject } from 'react';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import type { MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu';
import { expansionPreview } from '@/Components/Settings/TextExpanderManager';
import type { TextExpander } from '@/Data/User';

type PickableExpander = TextExpander & {
    sourceClinicName?: string | null;
    sourceCollides?: boolean;
};

interface TextTemplatePickerProps {
    isOpen: boolean;
    anchorRef: RefObject<HTMLElement | null>;
    expanders: PickableExpander[];
    onPick: (expander: TextExpander) => void;
    onClose: () => void;
}

export const TextTemplatePicker = ({ isOpen, anchorRef, expanders, onPick, onClose }: TextTemplatePickerProps) => {
    const spec = useMemo<SearchLevelSpec>(() => ({
        title: 'Text templates',
        placeholder: 'Search templates…',
        emptyText: expanders.length === 0 ? 'No text templates yet' : 'No matching templates',
        rows: (filter: string): MenuCardRow[] => {
            const q = filter.trim().toLowerCase();
            return expanders
                .map((e, i) => ({ e, i }))
                .filter(({ e }) => !q || e.abbr.toLowerCase().includes(q) || e.expansion.toLowerCase().includes(q))
                .map(({ e, i }) => {
                    const preview = expansionPreview(e);
                    return {
                        id: String(i),
                        label: e.abbr,
                        sub: e.sourceClinicName ? `${e.sourceClinicName} · ${preview}` : preview,
                    };
                });
        },
        onPick: (row: MenuCardRow) => {
            const e = expanders[Number(row.id)];
            if (e) onPick(e);
        },
    }), [expanders, onPick]);

    return (
        <AnchoredMenu
            isOpen={isOpen}
            anchorRef={anchorRef}
            anchorRect={null}
            layout="list"
            rootSearch={spec}
            items={[]}
            onClose={onClose}
        />
    );
};
