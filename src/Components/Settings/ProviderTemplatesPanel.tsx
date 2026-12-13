import { useState, useCallback, useMemo } from 'react';
import { LayoutTemplate, Plus } from 'lucide-react';
import { useUserProfile } from '../../Hooks/useUserProfile';
import { useAuthStore } from '../../stores/useAuthStore';
import type { UserTypes, ProviderNoteTemplate } from '../../Data/User';
import { useCsvActionsItems } from './CsvActionsMenu';
import { usePublishHeaderActions } from './panelHeaderSlot';
import { exportProviderTemplatesCSV } from '../../Utilities/noteBlocksCSV';
import { ProviderTemplateEditPopover, type EditState } from '../Provider/ProviderTemplateEditPopover';
import { templateFieldPreview } from '../Provider/ProviderTemplateTree';
import type { CardMorphHost } from '@/Components/primitives/OverlayStack';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { PageSectionHeader } from '@/Components/primitives/Section';
import { RowMoreButton } from '@/Components/primitives/ListItemRow';
import { SearchInput, useSearchGate } from '@/Components/primitives/SearchInput';
import { itemMenuItems, useRowMenu } from './contentPrimitives';

export const ProviderTemplatesPanel = ({ cardHost }: { cardHost?: CardMorphHost } = {}) => {
    const { profile, updateProfile, syncProfileField } = useUserProfile();
    const clinicPlanOrderSets = useAuthStore(s => s.clinicPlanOrderSets);

    const templates = profile.providerNoteTemplates ?? [];
    const orderSets = [...(clinicPlanOrderSets ?? []), ...(profile.planOrderSets ?? [])];

    const [editState, setEditState] = useState<EditState | null>(null);
    const search = useSearchGate(templates.length);
    const rowMenu = useRowMenu();
    const visible = useMemo(() => {
        const lc = search.query.trim().toLowerCase();
        if (!lc) return templates;
        return templates.filter(t =>
            t.name.toLowerCase().includes(lc) || templateFieldPreview(t).toLowerCase().includes(lc)
        );
    }, [templates, search.query]);

    const { items: csvItems, importDrawer } = useCsvActionsItems({
        kind: 'providerTemplates',
        hasData: templates.length > 0,
        onExportCsv: () => exportProviderTemplatesCSV(templates, orderSets),
    });

    const handleUpdate = useCallback((next: ProviderNoteTemplate[]) => {
        updateProfile({ providerNoteTemplates: next });
        syncProfileField({ provider_note_templates: next as unknown as UserTypes['providerNoteTemplates'] });
    }, [updateProfile, syncProfileField]);

    const handleSave = useCallback((entry: ProviderNoteTemplate, isNew: boolean) => {
        const next = isNew
            ? [...templates, entry]
            : templates.map(t => t.id === entry.id ? entry : t);
        handleUpdate(next);
        setEditState(null);
    }, [templates, handleUpdate]);

    const handleDelete = useCallback((id: string) => {
        handleUpdate(templates.filter(t => t.id !== id));
        setEditState(null);
    }, [templates, handleUpdate]);

    const startNew = useCallback(() => setEditState({ mode: 'new' }), []);
    const startEdit = useCallback((t: ProviderNoteTemplate) => setEditState({ mode: 'edit', template: t }), []);
    const rowActions = useCallback((t: ProviderNoteTemplate) => itemMenuItems({
        canEdit: true,
        onEdit: () => startEdit(t),
        onExport: () => exportProviderTemplatesCSV([t], orderSets),
        onDelete: () => handleDelete(t.id),
    }), [startEdit, orderSets, handleDelete]);

    const addAction = useMemo(() => ({
        items: [{ key: 'new', label: 'New template', icon: Plus, onAction: startNew }],
    }), [startNew]);

    usePublishHeaderActions(null, csvItems, addAction);

    return (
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
                    Compose note skeletons with HPI, exam, assessment, and plan presets. Apply them to pre-fill fields.
                </p>

                {templates.length === 0 ? (
                    <EmptyState
                        variant="surface"
                        icon={<LayoutTemplate className="w-6 h-6" />}
                        title="No note templates"
                        subtitle="Tap to add one"
                        onTap={startNew}
                        className="w-full py-16"
                    />
                ) : visible.length === 0 ? (
                    <EmptyState
                        variant="surface"
                        icon={<LayoutTemplate className="w-6 h-6" />}
                        title="No matches"
                        className="w-full py-16"
                    />
                ) : (
                    <section>
                        <PageSectionHeader>Templates</PageSectionHeader>
                        <div className="rounded-xl bg-themewhite2 overflow-hidden">
                            <div className="divide-y divide-primary/5">
                                {visible.map(t => (
                                    <div
                                        key={t.id}
                                        data-list-row
                                        className="w-full flex items-center gap-3 py-3 px-4 hover:bg-secondary/5 transition-all"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => startEdit(t)}
                                            className="flex items-start gap-2 flex-1 min-w-0 text-left active:scale-[0.99] transition-transform"
                                        >
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-primary truncate">{t.name}</p>
                                                <p className="text-[9pt] text-tertiary mt-0.5 break-words">{templateFieldPreview(t)}</p>
                                            </div>
                                        </button>
                                        <RowMoreButton onMore={(rect) => rowMenu.open(rect, rowActions(t))} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>
                )}
            </div>

            {rowMenu.node}

            {importDrawer}

            <ProviderTemplateEditPopover
                state={editState}
                onClose={() => setEditState(null)}
                onSave={handleSave}
                onDelete={handleDelete}
                cardHost={cardHost}
            />
        </div>
    );
};

