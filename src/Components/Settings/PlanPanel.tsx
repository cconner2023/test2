import { Fragment, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Check, X, Plus, ListChecks, Tag } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useEditableClinicContent } from '../../Hooks/useEditableClinicContent';
import type { PlanBlockKey, PlanOrderSet, PlanOrderTags } from '../../Data/User';
import { PLAN_ORDER_CATEGORIES } from '../../Data/User';
import type { CardMorphHost } from '@/Components/primitives/OverlayStack';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { useRowDensity, ROW_META, INSET } from '@/Components/primitives/rowDensity';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { FooterPill } from '@/Components/primitives/FooterPill';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { SearchInput, useSearchGate } from '@/Components/primitives/SearchInput';
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs';
import { PlanAllBlocksPreview } from '../PlanBlockPreview';
import { CATEGORY_META, PlanTagManager, countPlanTags, filterPlanTags } from './PlanTagManager';
import { OrderSetManager, filterOrderSets } from './OrderSetManager';
import { ContentStack, useRowMenu, itemMenuItems } from './contentPrimitives';
import { usePublishHeaderActions } from './panelHeaderSlot';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import { exportOrderSetsCSV, exportPlanCSV } from '../../Utilities/noteBlocksCSV';
import { useClusterEditItem } from './ClusterEditPicker';
import { useNoteBlocksTransferItems } from './NoteBlocksTransferMenu';
import { useNoteBlocksTransfer } from '../../Hooks/useNoteBlocksTransfer';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { parseMedTag, composeMedTag, planTagDisplay } from '@/Utilities/medTag';
import { ListGroupLabel } from '@/Components/primitives/Section';

const ALL_KEYS: PlanBlockKey[] = [...PLAN_ORDER_CATEGORIES, 'instructions'];
const EMPTY_TAGS: PlanOrderTags = { referral: [], meds: [], radiology: [], lab: [], followUp: [] };

type TagGroup = { key: PlanBlockKey; tags: string[] };

type TagDraft = { key: PlanBlockKey; label: string; qty: string; sig: string };

const emptyDraft = (): TagDraft => ({ key: 'meds', label: '', qty: '', sig: '' });

const composeDraft = (d: TagDraft): string => {
    const label = d.label.trim();
    if (!label) return '';
    if (d.key !== 'meds') return label;
    const n = Number.parseInt(d.qty, 10);
    return composeMedTag(label, Number.isFinite(n) ? n : null, d.sig);
};

type TagPopover =
    | { mode: 'edit'; key: PlanBlockKey; original: string }
    | { mode: 'new' };

type OrderSetPopover =
    | { mode: 'edit'; orderSet: PlanOrderSet }
    | { mode: 'new' };

export const PlanPanel = ({ cardHost }: { cardHost?: CardMorphHost } = {}) => {
    const transfer = useNoteBlocksTransfer();
    const isSupervisorRole = useAuthStore(s => s.isSupervisorRole);
    const homeClinicId = useAuthStore(s => s.clinicId);
    const [editingClinicId, setEditingClinicId] = useState<string | null>(homeClinicId);
    const { content: clinicContent, update: updateClinicContent } = useEditableClinicContent(editingClinicId);
    const clinicPlanOrderTags = clinicContent.planOrderTags;
    const clinicPlanInstructionTags = clinicContent.planInstructionTags;
    const clinicPlanOrderSets = clinicContent.planOrderSets;
    const clinicId = editingClinicId;

    const activePlanOrderTags = useMemo<PlanOrderTags>(() => {
        const c = clinicPlanOrderTags;
        return {
            referral:  c?.referral  ?? [],
            meds:      c?.meds      ?? [],
            radiology: c?.radiology ?? [],
            lab:       c?.lab       ?? [],
            followUp:  c?.followUp  ?? [],
        };
    }, [clinicPlanOrderTags]);

    const activePlanInstructionTags = useMemo(() => clinicPlanInstructionTags ?? [], [clinicPlanInstructionTags]);

    const activePlanOrderSets = useMemo(() => clinicPlanOrderSets ?? [], [clinicPlanOrderSets]);

    const writeClinic = useCallback((updates: { planOrderTags?: PlanOrderTags; planInstructionTags?: string[]; planOrderSets?: PlanOrderSet[] }) => {
        if (!clinicId) return;
        updateClinicContent(updates);
    }, [clinicId, updateClinicContent]);

    const mutateTags = useCallback((key: PlanBlockKey, fn: (current: string[]) => string[]) => {
        if (key === 'instructions') {
            writeClinic({ planInstructionTags: fn(clinicPlanInstructionTags ?? []) });
        } else {
            const base = clinicPlanOrderTags ?? EMPTY_TAGS;
            writeClinic({ planOrderTags: { ...base, [key]: fn(base[key] ?? []) } });
        }
    }, [clinicPlanInstructionTags, clinicPlanOrderTags, writeClinic]);

    const cascadeRenameInSets = (sets: PlanOrderSet[], key: PlanBlockKey, original: string, next: string) =>
        sets.map(os => {
            const presets = os.presets[key];
            if (!presets || !presets.includes(original)) return os;
            return { ...os, presets: { ...os.presets, [key]: presets.map(t => t === original ? next : t) } };
        });

    const cascadeDeleteFromSets = (sets: PlanOrderSet[], key: PlanBlockKey, tag: string) =>
        sets.map(os => {
            const presets = os.presets[key];
            if (!presets || !presets.includes(tag)) return os;
            const remaining = presets.filter(t => t !== tag);
            const nextPresets = { ...os.presets };
            if (remaining.length > 0) nextPresets[key] = remaining;
            else delete nextPresets[key];
            return { ...os, presets: nextPresets };
        });

    const addMany = useCallback((groups: TagGroup[]) => {
        let nextOrderTags = clinicPlanOrderTags ?? EMPTY_TAGS;
        let nextInstr = clinicPlanInstructionTags ?? [];
        let touchedOrderTags = false;
        let touchedInstr = false;
        for (const { key, tags } of groups) {
            const cur = key === 'instructions' ? nextInstr : (nextOrderTags[key] ?? []);
            const have = new Set(cur);
            const add = [...new Set(tags.map(t => t.trim()).filter(Boolean))].filter(t => !have.has(t));
            if (add.length === 0) continue;
            if (key === 'instructions') {
                nextInstr = [...cur, ...add];
                touchedInstr = true;
            } else {
                nextOrderTags = { ...nextOrderTags, [key]: [...cur, ...add] };
                touchedOrderTags = true;
            }
        }
        if (!touchedOrderTags && !touchedInstr) return;
        const updates: { planOrderTags?: PlanOrderTags; planInstructionTags?: string[] } = {};
        if (touchedOrderTags) updates.planOrderTags = nextOrderTags;
        if (touchedInstr) updates.planInstructionTags = nextInstr;
        writeClinic(updates);
    }, [clinicPlanOrderTags, clinicPlanInstructionTags, writeClinic]);

    const renameTag = useCallback((key: PlanBlockKey, original: string, next: string) => {
        if (original === next) return;
        mutateTags(key, (cur) => cur.map(t => t === original ? next : t));
        writeClinic({ planOrderSets: cascadeRenameInSets(clinicPlanOrderSets ?? [], key, original, next) });
    }, [mutateTags, clinicPlanOrderSets, writeClinic]);

    const deleteTag = useCallback((key: PlanBlockKey, tag: string) => {
        mutateTags(key, (cur) => cur.filter(t => t !== tag));
        writeClinic({ planOrderSets: cascadeDeleteFromSets(clinicPlanOrderSets ?? [], key, tag) });
    }, [mutateTags, clinicPlanOrderSets, writeClinic]);

    const upsertOrderSet = useCallback((set: PlanOrderSet) => {
        const cur = clinicPlanOrderSets ?? [];
        const exists = cur.some(s => s.id === set.id);
        writeClinic({ planOrderSets: exists ? cur.map(s => s.id === set.id ? set : s) : [...cur, set] });
    }, [clinicPlanOrderSets, writeClinic]);

    const deleteOrderSet = useCallback((id: string) => {
        writeClinic({ planOrderSets: (clinicPlanOrderSets ?? []).filter(s => s.id !== id) });
    }, [clinicPlanOrderSets, writeClinic]);

    const [tagPopover, setTagPopover] = useState<TagPopover | null>(null);
    const [orderSetPopover, setOrderSetPopover] = useState<OrderSetPopover | null>(null);
    const [viewSet, setViewSet] = useState<PlanOrderSet | null>(null);
    const contentCount = useMemo(() =>
        activePlanOrderSets.length
        + activePlanInstructionTags.length
        + PLAN_ORDER_CATEGORIES.reduce((n, k) => n + (activePlanOrderTags[k]?.length ?? 0), 0),
        [activePlanOrderSets, activePlanInstructionTags, activePlanOrderTags]
    );
    const search = useSearchGate(contentCount);
    const searchQuery = search.query;
    const rowMenu = useRowMenu();

    const canManage = !!isSupervisorRole && !!clinicId;

    const shownSets = useMemo(
        () => filterOrderSets(activePlanOrderSets, searchQuery),
        [activePlanOrderSets, searchQuery]
    );
    const shownTags = useMemo(
        () => filterPlanTags(activePlanOrderTags, activePlanInstructionTags, searchQuery),
        [activePlanOrderTags, activePlanInstructionTags, searchQuery]
    );
    const shownCount = shownSets.length + countPlanTags(shownTags);
    const newSet = useCallback(() => setOrderSetPopover({ mode: 'new' }), []);
    const newTag = useCallback(() => setTagPopover({ mode: 'new' }), []);

    const editSet = useCallback((os: PlanOrderSet) =>
        setOrderSetPopover({ mode: 'edit', orderSet: os }), []);
    const setActions = useCallback((os: PlanOrderSet, withOpen: boolean) => itemMenuItems({
        canEdit: canManage,
        onOpen: withOpen ? () => setViewSet(os) : undefined,
        onEdit: () => { setViewSet(null); editSet(os); },
        onShare: () => transfer.share({ planOrderSets: [os] }, os.name),
        onExport: () => exportOrderSetsCSV([os]),
        onDelete: () => { setViewSet(null); deleteOrderSet(os.id); },
    }), [canManage, editSet, transfer, deleteOrderSet]);
    const tagActions = useCallback((key: PlanBlockKey, tag: string) => itemMenuItems({
        canEdit: canManage,
        onEdit: () => setTagPopover({ mode: 'edit', key, original: tag }),
        onShare: () => transfer.share(tagToData(key, tag), tag),
        onExport: () => { const d = tagToData(key, tag); exportPlanCSV({ orderTags: d.planOrderTags, instructionTags: d.planInstructionTags, base: 'plan-tag' }); },
        onDelete: () => deleteTag(key, tag),
    }), [canManage, transfer, deleteTag]);

    const clusterItem = useClusterEditItem({ selectedClinicId: editingClinicId, onSelect: setEditingClinicId });
    const { items: transferItems, overlays: transferOverlays } = useNoteBlocksTransferItems({
        baseName: 'order sets',
        kind: 'orderSets',
        cardHost,
        data: { planOrderSets: activePlanOrderSets, planOrderTags: activePlanOrderTags, planInstructionTags: activePlanInstructionTags },
        hasData: activePlanOrderSets.length > 0 || activePlanInstructionTags.length > 0 || Object.values(activePlanOrderTags).some(v => v.length > 0),
    });
    const addItems = useMemo<ContextMenuItem[]>(() => [
        ...(canManage ? [{ key: 'new-set', label: 'New order set', icon: ListChecks, onAction: newSet }] : []),
        ...(canManage ? [{ key: 'new-tag', label: 'New tag', icon: Tag, onAction: newTag }] : []),
    ], [canManage, newSet, newTag]);
    const moreItems = useMemo<ContextMenuItem[]>(() => [
        ...(clusterItem ? [clusterItem] : []),
        ...transferItems,
    ], [clusterItem, transferItems]);
    const addAction = useMemo(() => ({ items: addItems }), [addItems]);

    usePublishHeaderActions(null, moreItems, addAction);

    return (
        <>
            <div className="h-full overflow-y-auto overscroll-contain">
            <div className="pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
                {search.show && (
                    <div className="px-3 pb-2">
                        <SearchInput
                            value={searchQuery}
                            onChange={search.setQuery}
                            placeholder="Search order sets and tags..."
                        />
                    </div>
                )}
            </div>
            <div className="px-5 py-4 pb-24 space-y-5">
                    <p className="text-[10pt] text-tertiary leading-relaxed">
                        Manage order tags and order sets for the plan section of your notes.
                        {(clinicPlanOrderTags || (clinicPlanOrderSets?.length ?? 0) > 0) && (
                            <span className="text-tertiary"> Includes cluster-wide items.</span>
                        )}
                    </p>

                    {contentCount === 0 ? (
                        <EmptyState
                            variant="surface"
                            icon={<ListChecks className="w-6 h-6" />}
                            title={clinicId ? 'No order sets or tags' : 'No cluster'}
                            subtitle={clinicId
                                ? canManage ? 'Tap to add one' : undefined
                                : 'Order sets and tags live in a cluster'}
                            onTap={canManage ? newTag : undefined}
                            className="w-full py-16"
                        />
                    ) : shownCount === 0 ? (
                        <EmptyState
                            variant="surface"
                            icon={<ListChecks className="w-6 h-6" />}
                            title="No matches"
                            className="w-full py-16"
                        />
                    ) : (
                        <>
                            <OrderSetManager
                                orderSets={shownSets}
                                onAdd={canManage && !searchQuery.trim() ? newSet : undefined}
                                onTapRow={(os, rect) => canManage ? editSet(os) : rowMenu.open(rect, setActions(os, true))}
                                onMore={(os, rect) => rowMenu.open(rect, setActions(os, true))}
                            />

                            <PlanTagManager
                                tagsByKey={shownTags}
                                onAdd={canManage && !searchQuery.trim() ? newTag : undefined}
                                onTapTag={(key, tag, rect) => canManage
                                    ? setTagPopover({ mode: 'edit', key, original: tag })
                                    : rowMenu.open(rect, tagActions(key, tag))}
                                onMoreTag={(key, tag, rect) => rowMenu.open(rect, tagActions(key, tag))}
                            />
                        </>
                    )}
            </div>
            </div>

            {rowMenu.node}

            <OrderSetView
                orderSet={viewSet}
                onClose={() => setViewSet(null)}
                items={viewSet ? setActions(viewSet, false) : []}
                cardHost={cardHost}
            />

            <TagEditPopover
                state={tagPopover}
                onClose={() => setTagPopover(null)}
                onSubmitGroups={(groups) => { addMany(groups); setTagPopover(null); }}
                onRename={(key, original, next) => { renameTag(key, original, next); setTagPopover(null); }}
                cardHost={cardHost}
            />

            <OrderSetEditPopover
                state={orderSetPopover}
                onClose={() => setOrderSetPopover(null)}
                allOrderTags={activePlanOrderTags}
                allInstructionTags={activePlanInstructionTags}
                onSave={(set) => { upsertOrderSet(set); setOrderSetPopover(null); }}
                cardHost={cardHost}
            />

            {transfer.picker}
            {transferOverlays}
        </>
    );
};

function OrderSetView({ orderSet, onClose, items, cardHost }: {
    orderSet: PlanOrderSet | null;
    onClose: () => void;
    items: ContextMenuItem[];
    cardHost?: CardMorphHost;
}) {
    return (
        <ContentStack
            isOpen={!!orderSet}
            onClose={onClose}
            initial={{ key: 'view' }}
            cardHost={cardHost}
            screens={{
                view: {
                    title: orderSet?.name ?? 'Order set',
                    headerLeft: <OverlayHeaderMenu items={items} align="left" />,
                    flush: true,
                    render: () => {
                        const keys = orderSet ? ALL_KEYS.filter(k => (orderSet.presets[k]?.length ?? 0) > 0) : [];
                        if (keys.length === 0) return <p className="text-[10pt] text-tertiary py-6 text-center">No tags in this order set</p>;
                        return (
                            <div className="pb-2">
                                {keys.map(k => (
                                    <div key={k}>
                                        <div className="border-b border-primary/6">
                                            <ListGroupLabel>{CATEGORY_META[k].label}</ListGroupLabel>
                                        </div>
                                        {orderSet!.presets[k]!.map(tag => (
                                            <p key={tag} className={`${INSET} py-2 text-sm text-primary break-words border-b border-primary/6 last:border-0`}>
                                                {planTagDisplay(k, tag)}
                                            </p>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        );
                    },
                },
            }}
        />
    );
}

function tagToData(key: PlanBlockKey, tag: string): { planOrderTags?: PlanOrderTags; planInstructionTags?: string[] } {
    if (key === 'instructions') return { planInstructionTags: [tag] };
    return { planOrderTags: { ...EMPTY_TAGS, [key]: [tag] } };
}


function TagEditPopover({ state, onClose, onSubmitGroups, onRename, cardHost }: {
    state: TagPopover | null;
    onClose: () => void;
    onSubmitGroups: (groups: TagGroup[]) => void;
    onRename: (key: PlanBlockKey, original: string, next: string) => void;
    cardHost?: CardMorphHost;
}) {
    const [queue, setQueue] = useState<TagDraft[]>([]);
    const [draft, setDraft] = useState<TagDraft>(() => emptyDraft());
    const [seq, setSeq] = useState(0);

    useEffect(() => {
        if (!state) return;
        setQueue([]);
        setSeq(n => n + 1);
        if (state.mode === 'edit') {
            const isMed = state.key === 'meds';
            const { label, qty, sig } = parseMedTag(state.original);
            setDraft({
                key: state.key,
                label: isMed ? label : state.original,
                qty: isMed && qty != null ? String(qty) : '',
                sig: isMed && sig ? sig : '',
            });
        } else {
            setDraft(emptyDraft());
        }
    }, [state]);

    const isOpen = !!state;
    const isEdit = state?.mode === 'edit';
    const original = isEdit ? (state as Extract<TagPopover, { mode: 'edit' }>).original : '';
    const isMedDraft = draft.key === 'meds';

    const drafts = useMemo(() => {
        const live = composeDraft(draft);
        return live ? [...queue, draft] : queue;
    }, [queue, draft]);
    const batch = drafts.length;
    const liveValid = !!composeDraft(draft);
    const canSave = isEdit
        ? (liveValid && composeDraft(draft) !== original)
        : batch > 0;

    const patch = (u: Partial<TagDraft>) => setDraft(d => ({ ...d, ...u }));

    const groups = useMemo<TagGroup[]>(() => {
        const byKey = new Map<string, TagGroup>();
        for (const d of drafts) {
            const tag = composeDraft(d);
            if (!tag) continue;
            const g = byKey.get(d.key);
            if (g) g.tags.push(tag);
            else byKey.set(d.key, { key: d.key, tags: [tag] });
        }
        return [...byKey.values()];
    }, [drafts]);

    const handleSave = () => {
        if (!state || !canSave) return;
        if (state.mode === 'edit') onRename(state.key, state.original, composeDraft(draft));
        else onSubmitGroups(groups);
    };

    const stage = () => {
        if (!liveValid) return;
        setQueue(q => [...q, draft]);
        setDraft({ key: draft.key, label: '', qty: '', sig: '' });
        setSeq(n => n + 1);
    };

    const editQueued = (i: number) => {
        const next = queue[i];
        if (!next) return;
        const keepLive = liveValid;
        setQueue(q => (keepLive ? q.map((d, j) => (j === i ? draft : d)) : q.filter((_, j) => j !== i)));
        setDraft(next);
        setSeq(n => n + 1);
    };

    const removeQueued = (i: number) => setQueue(q => q.filter((_, j) => j !== i));

    const categoryOptions = useMemo(
        () => ALL_KEYS.map(k => ({ value: k, label: CATEGORY_META[k].label })),
        [],
    );

    const placeholder = CATEGORY_META[draft.key].label;
    const title = isEdit
        ? `Edit ${CATEGORY_META[draft.key].label} tag`
        : batch > 1 ? `New tags · ${batch}` : 'New tag';

    const fields = (
        <>
            {!isEdit && (
                <>
                    <PickerInput
                        value={draft.key}
                        onChange={(v) => patch({ key: v as PlanBlockKey })}
                        options={categoryOptions}
                        placeholder="Tag type"
                    />
                </>
            )}
            <div className="flex items-center border-b border-primary/6 last:border-b-0">
                <div className="flex-1 min-w-0">
                    <TextInput
                        autoFocus
                        value={draft.label}
                        onChange={(v) => patch({ label: v })}
                        onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            e.preventDefault();
                            if (!isEdit && liveValid) stage();
                            else handleSave();
                        }}
                        placeholder={placeholder}
                    />
                </div>
                {isMedDraft && (
                    <div className="w-20 shrink-0 border-l border-primary/6">
                        <TextInput
                            value={draft.qty}
                            onChange={(v) => patch({ qty: v.replace(/\D/g, '') })}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSave(); } }}
                            placeholder="Qty"
                            inputMode="numeric"
                        />
                    </div>
                )}
            </div>
            {isMedDraft && (
                <TextInput
                    value={draft.sig}
                    onChange={(v) => patch({ sig: v })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSave(); } }}
                    placeholder="Sig — 1 tab PO q8h PRN pain"
                />
            )}
        </>
    );

    return (
        <ContentStack
            isOpen={isOpen}
            onClose={onClose}
            initial={{ key: 'edit' }}
            cardHost={cardHost}
            screens={{
                edit: {
                    title,
                    flush: true,
                    footer: !isEdit && liveValid ? (
                        <FooterPill>
                            <ActionButton icon={Plus} label="Add another" onClick={stage} />
                        </FooterPill>
                    ) : undefined,
                    headerActions: canSave && (
                        <PillButton
                            icon={Check}
                            iconSize={18}
                            accent="success"
                            label={batch > 1 ? `Save ${batch}` : 'Save'}
                            onClick={handleSave}
                        />
                    ),
                    render: () => (
                        <div className="pb-8">
                            <TagQueue drafts={queue} onEdit={editQueued} onRemove={removeQueued} />
                            <Fragment key={seq}>{fields}</Fragment>
                        </div>
                    ),
                },
            }}
        />
    );
}

function TagQueue({ drafts, onEdit, onRemove }: {
    drafts: TagDraft[];
    onEdit: (index: number) => void;
    onRemove: (index: number) => void;
}) {
    const row = useRowDensity();
    if (drafts.length === 0) return null;
    return (
        <div className="divide-y divide-primary/6 border-b border-primary/6">
            {drafts.map((d, i) => (
                <ListItemRow
                    key={i}
                    as="div"
                    onClick={() => onEdit(i)}
                    className={`${row.pad} ${row.press} cursor-pointer transition-all`}
                    center={
                        <>
                            <p className={`${row.label} font-medium text-primary truncate`}>
                                {planTagDisplay(d.key, composeDraft(d))}
                            </p>
                            <p className={`${ROW_META} truncate`}>{CATEGORY_META[d.key].label}</p>
                        </>
                    }
                    right={
                        <PillButton
                            icon={X}
                            iconSize={18}
                            onClick={(e) => { e.stopPropagation(); onRemove(i); }}
                            label="Remove"
                        />
                    }
                />
            ))}
        </div>
    );
}


function OrderSetEditPopover({
    state, onClose, allOrderTags, allInstructionTags,
    onSave, cardHost,
}: {
    state: OrderSetPopover | null;
    onClose: () => void;
    allOrderTags: PlanOrderTags;
    allInstructionTags: string[];
    onSave: (set: PlanOrderSet) => void;
    cardHost?: CardMorphHost;
}) {
    const [name, setName] = useState('');
    const [presets, setPresets] = useState<Partial<Record<PlanBlockKey, string[]>>>({});
    const idRef = useRef<string>('');

    useEffect(() => {
        if (!state) return;
        if (state.mode === 'edit') {
            setName(state.orderSet.name);
            setPresets(JSON.parse(JSON.stringify(state.orderSet.presets)));
            idRef.current = state.orderSet.id;
        } else {
            setName('');
            setPresets({});
            idRef.current = crypto.randomUUID();
        }
    }, [state]);

    const isOpen = !!state;
    const isEdit = state?.mode === 'edit';
    const trimmed = name.trim();
    const canSave = !!trimmed;

    const togglePreset = useCallback((key: PlanBlockKey, tag: string) => {
        setPresets(prev => {
            const current = prev[key] ?? [];
            const next = current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag];
            const nextMap = { ...prev };
            if (next.length > 0) nextMap[key] = next;
            else delete nextMap[key];
            return nextMap;
        });
    }, []);

    const allFor = useCallback((key: PlanBlockKey) =>
        key === 'instructions' ? allInstructionTags : (allOrderTags[key] ?? []),
        [allOrderTags, allInstructionTags]
    );

    const categories = useMemo(() => ALL_KEYS.map(key => ({
        key,
        label: CATEGORY_META[key].label,
        tags: allFor(key),
        state: { status: 'active' as const, selectedTags: presets[key] ?? [], freeText: '' },
    })), [allFor, presets]);

    const selectedFlat = useMemo(() =>
        ALL_KEYS.flatMap(key => (presets[key] ?? []).map(tag => ({ catKey: key, tag }))),
        [presets]
    );

    const poolCount = useMemo(() => ALL_KEYS.reduce((n, key) => n + allFor(key).length, 0), [allFor]);

    const buildCurrentSet = (): PlanOrderSet => {
        const cleaned: Partial<Record<PlanBlockKey, string[]>> = {};
        for (const k of ALL_KEYS) {
            const v = presets[k];
            if (v && v.length > 0) cleaned[k] = v;
        }
        return { id: idRef.current, name: trimmed, presets: cleaned };
    };

    const handleSave = () => {
        if (!canSave) return;
        onSave(buildCurrentSet());
    };

    const osTitle = isEdit ? 'Edit order set' : 'New order set';

    const nameField = (
        <TextInput
            value={name}
            onChange={setName}
            placeholder="Name (e.g. URI Basic)"
        />
    );

    const renderList = (filter: string, clearFilter: () => void) => (
        <div>
            {selectedFlat.length > 0 && (
                <div className="border-b border-primary/6">
                    <ListGroupLabel>Selected</ListGroupLabel>
                    <div className={`${INSET} pb-2`}>
                        {selectedFlat.map(({ catKey, tag }) => (
                            <div key={`${catKey}-${tag}`} className="flex items-center gap-2 py-1">
                                <span className="flex-1 text-sm text-primary break-words min-w-0">{planTagDisplay(catKey, tag)}</span>
                                <button
                                    type="button"
                                    onClick={() => togglePreset(catKey, tag)}
                                    className="shrink-0 p-1 text-tertiary active:text-themeredred transition-colors"
                                >
                                    <X size={12} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            <div className={INSET}>
                <PlanAllBlocksPreview
                    categories={categories}
                    filter={filter}
                    onToggleTag={(catKey, tag) => { togglePreset(catKey as PlanBlockKey, tag); clearFilter(); }}
                    activeTab={null}
                />
            </div>
        </div>
    );

    return (
        <ContentStack
            isOpen={isOpen}
            onClose={onClose}
            initial={{ key: 'edit' }}
            cardHost={cardHost}
            screens={{
                edit: {
                    title: osTitle,
                    flush: true,
                    headerActions: canSave && <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={handleSave} />,
                    render: () => <LocalSearch placeholder="Search tags" pinned={nameField} count={poolCount}>{renderList}</LocalSearch>,
                },
            }}
        />
    );
}

function LocalSearch({ placeholder, pinned, count, children }: {
    placeholder: string;
    pinned?: ReactNode;
    count: number;
    children: (filter: string, clearFilter: () => void) => ReactNode;
}) {
    const { show, query, setQuery } = useSearchGate(count);
    return (
        <>
            <div className="sticky top-0 z-10 bg-themewhite3">
                {show && (
                    <div className={`${INSET} py-2`}>
                        <SearchInput value={query} onChange={setQuery} placeholder={placeholder} />
                    </div>
                )}
                {pinned}
            </div>
            {children(query, () => setQuery(''))}
        </>
    );
}
