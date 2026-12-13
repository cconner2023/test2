import { useState, useCallback, useMemo } from 'react';
import { useUserProfile } from '../../Hooks/useUserProfile';
import { useAuthStore } from '../../stores/useAuthStore';
import { useEditableClinicContent } from '../../Hooks/useEditableClinicContent';
import type { UserTypes, TextExpander } from '../../Data/User';
import { TextCursorInput } from 'lucide-react';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { SearchInput, useSearchGate } from '@/Components/primitives/SearchInput';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { TextExpanderManager, expansionPreview } from './TextExpanderManager';
import { ContentStack, useRowMenu, itemMenuItems } from './contentPrimitives';
import { usePublishHeaderActions } from './panelHeaderSlot';
import { exportTemplatesCSV } from '../../Utilities/noteBlocksCSV';
import { TextExpanderEditPopover, type TextExpanderEditState, type ExpanderScope } from './TextExpanderEditPopover';
import type { CardMorphHost } from '@/Components/primitives/OverlayStack';
import { useClusterEditItem } from './ClusterEditPicker';
import { useNoteBlocksTransferItems } from './NoteBlocksTransferMenu';
import { useNoteBlocksTransfer } from '../../Hooks/useNoteBlocksTransfer';

export const TextTemplatesPanel = ({ cardHost }: { cardHost?: CardMorphHost } = {}) => {
    const { profile, updateProfile, syncProfileField } = useUserProfile();
    const transfer = useNoteBlocksTransfer();
    const isSupervisorRole = useAuthStore(s => s.isSupervisorRole);
    const homeClinicId = useAuthStore(s => s.clinicId);
    const [editingClinicId, setEditingClinicId] = useState<string | null>(homeClinicId);
    const { content: clinicContent, update: updateClinicContent } = useEditableClinicContent(editingClinicId);
    const clinicTextExpanders = clinicContent.textExpanders;

    const textExpanders = profile.textExpanders ?? [];

    const allExpanders = useMemo(() => {
        return [...clinicTextExpanders, ...textExpanders];
    }, [textExpanders, clinicTextExpanders]);

    const clinicAbbrSet = useMemo(() =>
        new Set(clinicTextExpanders.map(e => e.abbr.toLowerCase())),
        [clinicTextExpanders]
    );

    const [editState, setEditState] = useState<TextExpanderEditState | null>(null);

    const clusterItem = useClusterEditItem({ selectedClinicId: editingClinicId, onSelect: setEditingClinicId });
    const { items: transferItems, overlays: transferOverlays } = useNoteBlocksTransferItems({
        baseName: 'text templates',
        kind: 'templates',
        cardHost,
        data: { textExpanders },
        hasData: textExpanders.length > 0,
    });

    const handleUpdate = useCallback((fields: Partial<UserTypes>) => {
        updateProfile(fields);
        const dbFields: Record<string, unknown> = {};
        if (fields.textExpanders !== undefined) dbFields.text_expanders = fields.textExpanders;
        syncProfileField(dbFields);
    }, [updateProfile, syncProfileField]);

    const startNew = useCallback(() => {
        setEditState({ mode: 'new', anchor: null, source: 'personal' });
    }, []);

    const isClinicItem = useCallback((e: TextExpander) => clinicAbbrSet.has(e.abbr.toLowerCase()), [clinicAbbrSet]);
    const canEditItem = useCallback((e: TextExpander) => !isClinicItem(e) || !!isSupervisorRole, [isClinicItem, isSupervisorRole]);

    const startEdit = useCallback((expander: TextExpander) => {
        if (!canEditItem(expander)) return;
        setEditState({ mode: 'edit', expander, anchor: null, source: isClinicItem(expander) ? 'clinic' : 'personal' });
    }, [canEditItem, isClinicItem]);

    const writeClinic = useCallback((next: TextExpander[]) => {
        if (!editingClinicId) return;
        updateClinicContent({ textExpanders: next });
    }, [editingClinicId, updateClinicContent]);

    const handleSave = useCallback((entry: TextExpander, source: ExpanderScope, originalAbbr?: string, originalSource?: ExpanderScope) => {
        const personal = profile.textExpanders ?? [];
        const clinic = clinicTextExpanders;

        if (originalAbbr && originalSource && originalSource !== source) {
            if (originalSource === 'clinic' && editingClinicId) {
                writeClinic(clinic.filter(e => e.abbr !== originalAbbr));
                handleUpdate({ textExpanders: [...personal, entry] });
            } else {
                handleUpdate({ textExpanders: personal.filter(e => e.abbr !== originalAbbr) });
                if (editingClinicId) writeClinic([...clinic, entry]);
            }
            setEditState(null);
            return;
        }

        if (source === 'clinic' && editingClinicId) {
            const next = originalAbbr
                ? clinic.map(e => e.abbr === originalAbbr ? entry : e)
                : [...clinic, entry];
            writeClinic(next);
        } else {
            const next = originalAbbr
                ? personal.map(e => e.abbr === originalAbbr ? entry : e)
                : [...personal, entry];
            handleUpdate({ textExpanders: next });
        }
        setEditState(null);
    }, [profile.textExpanders, clinicTextExpanders, editingClinicId, writeClinic, handleUpdate]);

    const deleteItems = useCallback((abbrs: Set<string>) => {
        const clinicDrop = clinicTextExpanders.filter(x => abbrs.has(x.abbr));
        if (clinicDrop.length > 0 && editingClinicId) writeClinic(clinicTextExpanders.filter(x => !abbrs.has(x.abbr)));
        const personal = profile.textExpanders ?? [];
        if (personal.some(x => abbrs.has(x.abbr))) handleUpdate({ textExpanders: personal.filter(x => !abbrs.has(x.abbr)) });
    }, [clinicTextExpanders, editingClinicId, writeClinic, profile.textExpanders, handleUpdate]);

    const search = useSearchGate(allExpanders.length);
    const rowMenu = useRowMenu();
    const [viewing, setViewing] = useState<TextExpander | null>(null);
    const itemActions = useCallback((e: TextExpander, withOpen: boolean): ContextMenuItem[] => itemMenuItems({
        canEdit: canEditItem(e),
        onOpen: withOpen ? () => setViewing(e) : undefined,
        onEdit: () => { setViewing(null); startEdit(e); },
        onShare: () => transfer.share({ textExpanders: [e] }, e.abbr),
        onExport: () => exportTemplatesCSV([e]),
        onDelete: () => { setViewing(null); deleteItems(new Set([e.abbr])); },
    }), [canEditItem, startEdit, transfer, deleteItems]);

    const moreItems = useMemo<ContextMenuItem[]>(() => [
        ...(clusterItem ? [clusterItem] : []),
        ...transferItems,
    ], [clusterItem, transferItems]);
    const addAction = useMemo(() => ({ onClick: startNew, label: 'New template' }), [startNew]);

    usePublishHeaderActions(null, moreItems, addAction);

    return (
        <>
            <div className="h-full overflow-y-auto overscroll-contain">
            <div className="pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
                {search.show && (
                    <div className="px-3 pb-2">
                        <SearchInput
                            value={search.query}
                            onChange={search.setQuery}
                            placeholder="Search templates..."
                        />
                    </div>
                )}
            </div>
            <div className="px-5 py-4 pb-24 space-y-5">
                    <p className="text-[10pt] text-tertiary leading-relaxed">
                        Autotext templates that expand abbreviations as you type in your notes.
                        {clinicTextExpanders.length > 0 && (
                            <span className="text-tertiary"> Includes cluster-wide templates.</span>
                        )}
                    </p>

                    {allExpanders.length === 0 ? (
                        <EmptyState
                            variant="surface"
                            icon={<TextCursorInput className="w-6 h-6" />}
                            title="No text templates"
                            subtitle="Tap to add one"
                            onTap={startNew}
                            className="w-full py-16"
                        />
                    ) : (
                        <TextExpanderManager
                            expanders={allExpanders}
                            clinicAbbrSet={clinicAbbrSet}
                            filter={search.query}
                            onTapRow={(e, rect) => canEditItem(e)
                                ? startEdit(e)
                                : rowMenu.open(rect, itemActions(e, true))}
                            onMore={(e, rect) => rowMenu.open(rect, itemActions(e, true))}
                        />
                    )}
            </div>
            </div>

            {rowMenu.node}

            <ContentStack
                isOpen={!!viewing}
                onClose={() => setViewing(null)}
                initial={{ key: 'view' }}
                cardHost={cardHost}
                screens={{
                    view: {
                        title: viewing?.abbr ?? '',
                        headerLeft: <OverlayHeaderMenu items={viewing ? itemActions(viewing, false) : []} align="left" />,
                        render: () => viewing ? (
                            <div className="pb-4 space-y-2">
                                <p className="text-sm text-primary whitespace-pre-wrap break-words rounded-xl bg-themewhite2 px-3 py-2.5">
                                    {expansionPreview(viewing)}
                                </p>
                            </div>
                        ) : null,
                    },
                }}
            />

            <TextExpanderEditPopover
                state={editState}
                existingAbbrs={allExpanders.map(e => e.abbr)}
                isSupervisorRole={isSupervisorRole}
                onClose={() => setEditState(null)}
                onSave={handleSave}
                cardHost={cardHost}
            />

            {transfer.picker}
            {transferOverlays}
        </>
    );
};
