import { useState, useRef, useCallback } from 'react';
import { Check, X, RotateCcw, GripVertical } from 'lucide-react';
import { SearchInput, useSearchGate } from '@/Components/primitives/SearchInput';
import { CounterInput } from '@/Components/primitives/FormInputs';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { Chip, ChipBar } from '@/Components/primitives/Chip';
import { TextSectionEditor } from './ProviderPaneSections';
import { PlanAllBlocksPreview } from '../PlanBlockPreview';
import { generatePlanText } from '../Plan';
import { type StackScreen } from '../stackNav';
import { PLAN_ORDER_CATEGORIES, PLAN_ORDER_LABELS } from '../../Data/User';
import type { PlanBlockKey, PlanOrderSet, PlanOrderTags } from '../../Data/User';
import type { MergedPlanOrderSet } from '../../Hooks/useMergedNoteContent';
import type { PlanState, PlanBlockState } from '../../Types/PlanTypes';
import { medTagLabel, medTagSig, effectiveMedQty } from '@/Utilities/medTag';
import { beginPointerDrag } from '@/Utilities/GestureUtils';

const ALL_BLOCK_KEYS: PlanBlockKey[] = [
  ...PLAN_ORDER_CATEGORIES.filter(k => k !== 'followUp'),
  'instructions',
  'followUp',
];

const BLOCK_LABELS: Record<PlanBlockKey, string> = { ...PLAN_ORDER_LABELS, instructions: 'Instructions' };

function defaultBlockState(): PlanBlockState {
  return { status: 'inactive', selectedTags: [], freeText: '' };
}

function freshStates(): Record<PlanBlockKey, PlanBlockState> {
  return {
    referral: defaultBlockState(), meds: defaultBlockState(), radiology: defaultBlockState(),
    lab: defaultBlockState(), followUp: defaultBlockState(), instructions: defaultBlockState(),
  };
}

function emptyCustomTags(): Record<PlanBlockKey, string[]> {
  return { referral: [], meds: [], radiology: [], lab: [], followUp: [], instructions: [] };
}

export function freshPlanState(): PlanState {
  return { states: freshStates(), customTags: emptyCustomTags(), activeSetIds: [], blockOrder: [] };
}

export const FRESH_PLAN_STATE: PlanState = freshPlanState();

function allTagsFor(
  ps: PlanState, orderTags: PlanOrderTags, instructionTags: string[],
): Record<PlanBlockKey, string[]> {
  const base: Record<PlanBlockKey, string[]> = {
    referral: orderTags.referral, meds: orderTags.meds, radiology: orderTags.radiology,
    lab: orderTags.lab, followUp: orderTags.followUp, instructions: instructionTags,
  };
  for (const key of ALL_BLOCK_KEYS) {
    if (ps.customTags[key].length > 0) base[key] = [...base[key], ...ps.customTags[key]];
  }
  return base;
}

function ensureOrdered(blockOrder: PlanBlockKey[], key: PlanBlockKey): PlanBlockKey[] {
  return blockOrder.includes(key) ? blockOrder : [...blockOrder, key];
}

function toggleTag(ps: PlanState, key: PlanBlockKey, tag: string): PlanState {
  const current = ps.states[key].selectedTags;
  const selectedTags = current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag];
  return {
    ...ps,
    states: { ...ps.states, [key]: { ...ps.states[key], selectedTags, status: selectedTags.length ? 'active' : 'inactive' } },
    blockOrder: ensureOrdered(ps.blockOrder, key),
  };
}

function reorderTag(ps: PlanState, key: PlanBlockKey, from: number, to: number): PlanState {
  const tags = [...ps.states[key].selectedTags];
  const [moved] = tags.splice(from, 1);
  tags.splice(to, 0, moved);
  return { ...ps, states: { ...ps.states, [key]: { ...ps.states[key], selectedTags: tags } } };
}

export function applyOrderSet(ps: PlanState, os: PlanOrderSet): PlanState {
  const isActive = ps.activeSetIds.includes(os.id);
  const states = { ...ps.states };
  let blockOrder = ps.blockOrder;
  for (const key of ALL_BLOCK_KEYS) {
    const preset = os.presets[key];
    if (!preset || preset.length === 0) continue;
    if (isActive) {
      const remaining = states[key].selectedTags.filter(t => !preset.includes(t));
      states[key] = { ...states[key], selectedTags: remaining, status: remaining.length ? 'active' : 'inactive' };
    } else {
      const merged = [...new Set([...states[key].selectedTags, ...preset])];
      states[key] = { ...states[key], selectedTags: merged, status: 'active' };
      blockOrder = ensureOrdered(blockOrder, key);
    }
  }
  return {
    ...ps,
    states,
    blockOrder,
    activeSetIds: isActive ? ps.activeSetIds.filter(id => id !== os.id) : [...ps.activeSetIds, os.id],
  };
}

interface SelectedEntry { catKey: PlanBlockKey; tag: string }

function SelectedList({ items, onReorder, onRemove, medQty, onMedQtyChange }: {
  items: SelectedEntry[];
  onReorder: (catKey: PlanBlockKey, from: number, to: number) => void;
  onRemove: (catKey: PlanBlockKey, tag: string) => void;
  medQty: Record<string, number>;
  onMedQtyChange: (tag: string, next: number) => void;
}) {
  const dragRef = useRef<{ index: number; currentIndex: number; startY: number; itemHeight: number } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  const live = useRef<{ move: (x: number, y: number) => void; end: () => void }>({ move: () => { }, end: () => { } });
  live.current = {
    move: (_x, y) => {
      const ds = dragRef.current;
      if (!ds) return;
      const dy = y - ds.startY;
      setDragOffset(dy);
      ds.currentIndex = Math.max(0, Math.min(items.length - 1, ds.index + Math.round(dy / ds.itemHeight)));
    },
    end: () => {
      const ds = dragRef.current;
      if (ds && ds.index !== ds.currentIndex) {
        const dragged = items[ds.index];
        const target = items[ds.currentIndex];
        if (dragged.catKey === target.catKey) {
          const catItems = items.filter(x => x.catKey === dragged.catKey);
          const from = catItems.findIndex(x => x.tag === dragged.tag);
          const to = catItems.findIndex(x => x.tag === target.tag);
          if (from !== -1 && to !== -1) onReorder(dragged.catKey, from, to);
        }
      }
      dragRef.current = null;
      setDragIndex(null);
      setDragOffset(0);
    },
  };

  const handleDragStart = useCallback((index: number, e: React.PointerEvent) => {
    const row = (e.currentTarget as HTMLElement).closest('[data-selected-row]') as HTMLElement | null;
    if (!row) return;
    dragRef.current = { index, currentIndex: index, startY: e.clientY, itemHeight: row.getBoundingClientRect().height };
    setDragIndex(index);
    setDragOffset(0);
    beginPointerDrag(e, {
      onMove: (x, y) => live.current.move(x, y),
      onEnd: () => live.current.end(),
    });
  }, []);

  return (
    <div>
      {items.map((it, i) => {
        const isDragging = dragIndex === i;
        return (
          <div
            key={`${it.catKey}-${it.tag}`}
            data-selected-row
            style={isDragging ? { transform: `translateY(${dragOffset}px)`, zIndex: 50, position: 'relative' } : undefined}
            className={`flex items-center gap-2 py-1.5 text-sm ${isDragging ? 'opacity-80 shadow-lg rounded-lg bg-themewhite2' : ''}`}
          >
            <div
              className="shrink-0 text-tertiary touch-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => { e.stopPropagation(); handleDragStart(i, e); }}
            >
              <GripVertical size={16} />
            </div>
            <span className="flex-1 text-sm text-primary break-words min-w-0">
              {it.catKey === 'meds' ? medTagLabel(it.tag) : it.tag}
              {it.catKey === 'meds' && medTagSig(it.tag) && (
                <span className="block text-[9pt] text-tertiary">Sig: {medTagSig(it.tag)}</span>
              )}
            </span>
            {it.catKey === 'meds' && (
              <CounterInput
                value={effectiveMedQty(it.tag, medQty) ?? 0}
                onChange={(n) => onMedQtyChange(it.tag, n)}
                min={0}
                ariaLabel={medTagLabel(it.tag)}
              />
            )}
            <button
              type="button"
              onClick={() => onRemove(it.catKey, it.tag)}
              className="shrink-0 ml-3 p-2 -mr-1 text-tertiary active:text-themeredred transition-colors"
              aria-label={`Remove ${it.tag}`}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function PlanEditorBody({ planState, orderSets, allTags, onToggleTag, onReorderTag, onApplyOrderSet, onAdditionalChange, onMedQtyChange }: {
  planState: PlanState;
  orderSets: MergedPlanOrderSet[];
  allTags: Record<PlanBlockKey, string[]>;
  onToggleTag: (key: PlanBlockKey, tag: string) => void;
  onReorderTag: (key: PlanBlockKey, from: number, to: number) => void;
  onApplyOrderSet: (os: PlanOrderSet) => void;
  onAdditionalChange: (value: string) => void;
  onMedQtyChange: (tag: string, next: number) => void;
}) {
  const poolCount = ALL_BLOCK_KEYS.reduce((n, key) => n + (allTags[key]?.length ?? 0), 0);
  const { show: showSearch, query: search, setQuery: setSearch } = useSearchGate(poolCount);
  const additional = planState.additional ?? '';

  const selectedFlat: SelectedEntry[] = ALL_BLOCK_KEYS.flatMap(key =>
    planState.states[key].selectedTags.map(tag => ({ catKey: key, tag })),
  );

  const availableCount = ALL_BLOCK_KEYS.reduce((n, key) => {
    const selected = new Set(planState.states[key].selectedTags);
    return n + (allTags[key] ?? []).filter(t => !selected.has(t)).length;
  }, 0);

  const categories = ALL_BLOCK_KEYS.map(key => ({
    key, label: BLOCK_LABELS[key], tags: allTags[key], state: planState.states[key],
  }));

  return (
    <div className="space-y-3">
      {showSearch && (
        <SearchInput value={search} onChange={setSearch} placeholder="Search items" className="w-full" />
      )}

      <div>
        <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest pb-2">Free Text</p>
        <TextSectionEditor value={additional} onChange={onAdditionalChange} placeholder="Free text…" flush />
      </div>

      {orderSets.length > 0 && (
        <div>
          <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest pb-2">Order Sets</p>
          <ChipBar bordered>
            {orderSets.map(os => {
              const active = planState.activeSetIds.includes(os.id);
              return (
                <Chip key={os.id} active={active} onClick={() => onApplyOrderSet(os)}>
                  {os.name}
                  {os.sourceCollides && (
                    <span className={`ml-1 text-[8pt] ${active ? 'text-white/80' : 'text-themeblue2/80'}`}>· {os.sourceClinicName ?? 'Personal'}</span>
                  )}
                </Chip>
              );
            })}
          </ChipBar>
        </div>
      )}

      {selectedFlat.length > 0 && (
        <div className="border-b border-primary/6 pb-2">
          <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest pt-1 pb-1">Selected Items</p>
          <SelectedList
            items={selectedFlat}
            onReorder={onReorderTag}
            onRemove={onToggleTag}
            medQty={planState.medQty ?? {}}
            onMedQtyChange={onMedQtyChange}
          />
        </div>
      )}

      {availableCount > 0 && (
        <div>
          <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest pb-2">Available Items</p>
          <PlanAllBlocksPreview
            categories={categories}
            filter={search}
            onToggleTag={(k, t) => onToggleTag(k as PlanBlockKey, t)}
            activeTab={null}
          />
        </div>
      )}
    </div>
  );
}

function PlanHeaderMenu({ items }: { items: ContextMenuItem[] }) {
  return <OverlayHeaderMenu items={items} align="left" label="Plan actions" />;
}

export function usePlanPaneScreens({
  planState, orderTags, instructionTags, orderSets, onPlanStateChange, onPlanNoteChange, onClose, keyPrefix = '',
}: {
  planState: PlanState | null;
  orderTags: PlanOrderTags;
  instructionTags: string[];
  orderSets: MergedPlanOrderSet[];
  onPlanStateChange: (s: PlanState) => void;
  onPlanNoteChange: (text: string) => void;
  onClose: () => void;
  keyPrefix?: string;
}): { screens: Record<string, StackScreen> } {
  const base = planState ?? FRESH_PLAN_STATE;
  const allTags = allTagsFor(base, orderTags, instructionTags);

  const commit = (next: PlanState) => {
    onPlanStateChange(next);
    onPlanNoteChange(generatePlanText(next));
  };

  const headerMenuItems: ContextMenuItem[] = [
    { key: 'reset', label: 'Reset', icon: RotateCcw, destructive: true, onAction: () => commit(freshPlanState()) },
  ];

  const screens: Record<string, StackScreen> = {
    [`${keyPrefix}s-plan`]: {
      title: 'Plan',
      headerLeft: (
        <PlanHeaderMenu items={headerMenuItems} />
      ),
      headerActions: (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={onClose} label="Done" />
      ),
      render: () => (
        <PlanEditorBody
          planState={base}
          orderSets={orderSets}
          allTags={allTags}
          onToggleTag={(key, tag) => commit(toggleTag(base, key, tag))}
          onReorderTag={(key, from, to) => commit(reorderTag(base, key, from, to))}
          onApplyOrderSet={(os) => commit(applyOrderSet(base, os))}
          onAdditionalChange={(value) => commit({ ...base, additional: value })}
          onMedQtyChange={(tag, next) => commit({ ...base, medQty: { ...(base.medQty ?? {}), [tag]: Math.max(0, next) } })}
        />
      ),
    },
  };

  return { screens };
}
