import { useState, useRef, useCallback, useMemo } from 'react';
import { Check, Plus, GripVertical, RotateCcw, Trash2, ChevronLeft, ChevronRight, Activity, Type } from 'lucide-react';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { SectionHeader } from '@/Components/primitives/Section';
import { SectionMenu } from '@/Components/primitives/SectionMenu';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import type { ContextMenuItem, MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import { ExamBlockPreview, addCustomFinding, removeCustomFinding } from '../ExamBlockPreview';
import { TextSectionEditor, resetHeaderMenu } from './ProviderPaneSections';
import { VitalSignsCalculator } from '../VitalSignsCalculator';
import { generatePEText } from '../PhysicalExam';
import { type StackScreen, type StackNav } from '../stackNav';
import {
  MASTER_BLOCKS_TOP_LEVEL,
  MASTER_BLOCK_LIBRARY,
  MSK_CHILD_KEYS,
  getMasterBlockByKey,
  getBlocksForTemplate,
  applySpecify,
  lateralLabel,
  VITAL_SIGNS,
} from '../../Data/PhysicalExamData';
import type { MasterPEBlock, PEBlock, Laterality } from '../../Data/PhysicalExamData';
import type { PEState, PEItemState } from '../../Types/PETypes';
import { beginPointerDrag } from '@/Utilities/GestureUtils';
import { peItemStatus } from '../../Utilities/noteSeed';
import { SEED_CHIP_CLASS } from '../MarkedText';

export function defaultItemState(): PEItemState {
  return { status: 'not-examined', selectedNormals: [], selectedAbnormals: [], specifyDetails: {}, findings: '' };
}

function allNormalState(block: PEBlock): PEItemState {
  return { status: 'normal', selectedNormals: block.findings.filter(f => f.normal).map(f => f.key), selectedAbnormals: [], specifyDetails: {}, findings: '' };
}

function allAbnormalState(block: PEBlock): PEItemState {
  return { status: 'abnormal', selectedNormals: [], selectedAbnormals: block.findings.flatMap(f => f.abnormals.map(a => a.key)), specifyDetails: {}, findings: '' };
}

function toViewBlock(block: MasterPEBlock): PEBlock {
  return { key: block.key, label: block.label, findings: block.findings.map(({ key, normal, abnormals }) => ({ key, normal, abnormals })), ...(block.lateral && { lateral: true as const }) };
}

function toggleNormal(state: PEItemState, block: PEBlock, findingKey: string): PEItemState {
  const wasSelected = state.selectedNormals.includes(findingKey);
  const selectedNormals = wasSelected
    ? state.selectedNormals.filter(k => k !== findingKey)
    : [...state.selectedNormals, findingKey];
  let selectedAbnormals = state.selectedAbnormals;
  if (!wasSelected) {
    const finding = block.findings.find(f => f.key === findingKey);
    if (finding) {
      const abnKeys = new Set(finding.abnormals.map(a => a.key));
      selectedAbnormals = selectedAbnormals.filter(k => !abnKeys.has(k));
    }
  }
  return { ...state, selectedNormals, selectedAbnormals, status: peItemStatus(selectedNormals, selectedAbnormals, state.findings) };
}

function toggleAbnormal(state: PEItemState, block: PEBlock, abnormalKey: string): PEItemState {
  const wasSelected = state.selectedAbnormals.includes(abnormalKey);
  const selectedAbnormals = wasSelected
    ? state.selectedAbnormals.filter(k => k !== abnormalKey)
    : [...state.selectedAbnormals, abnormalKey];
  let selectedNormals = state.selectedNormals;
  if (!wasSelected) {
    const finding = block.findings.find(f => f.abnormals.some(a => a.key === abnormalKey));
    if (finding?.normal) selectedNormals = selectedNormals.filter(k => k !== finding.key);
  }
  return { ...state, selectedNormals, selectedAbnormals, status: peItemStatus(selectedNormals, selectedAbnormals, state.findings) };
}

function setLaterality(state: PEItemState, lat: Laterality): PEItemState {
  return { ...state, laterality: state.laterality === lat ? undefined : lat };
}

function setFindings(state: PEItemState, findings: string): PEItemState {
  return { ...state, findings, status: peItemStatus(state.selectedNormals, state.selectedAbnormals, findings) };
}

function setSpecify(state: PEItemState, abnormalKey: string, value: string): PEItemState {
  return { ...state, specifyDetails: { ...(state.specifyDetails ?? {}), [abnormalKey]: value } };
}

interface SummaryItem { text: string; seeded: boolean }

function summarize(block: PEBlock, state: PEItemState, seeded: string[] = []): { normals: SummaryItem[]; abnormals: SummaryItem[] } {
  const normals: SummaryItem[] = [];
  const abnormals: SummaryItem[] = [];
  for (const finding of block.findings) {
    const linked = seeded.includes(finding.key);
    if (finding.normal && state.selectedNormals.includes(finding.key)) normals.push({ text: finding.normal, seeded: linked });
    for (const abn of finding.abnormals) {
      if (state.selectedAbnormals.includes(abn.key)) abnormals.push({ text: applySpecify(abn.label, state.specifyDetails?.[abn.key]), seeded: linked });
    }
  }
  if (state.findings.trim()) abnormals.push({ text: state.findings.trim(), seeded: false });
  return { normals, abnormals };
}

function peSystemPickerSpec(selectedKeys: string[], onToggleSystem: (key: string) => void): SearchLevelSpec {
  const sel = new Set(selectedKeys);
  return {
    title: 'Systems',
    placeholder: 'Search systems',
    emptyText: 'No system matches',
    rowVariant: 'personnel',
    multi: true,
    rows: (filter: string) => {
      const lc = filter.trim().toLowerCase();
      const tl = lc ? MASTER_BLOCKS_TOP_LEVEL.filter(b => b.label.toLowerCase().includes(lc)) : MASTER_BLOCKS_TOP_LEVEL;
      const childMatch = lc ? MSK_CHILD_KEYS.filter(k => MASTER_BLOCK_LIBRARY[k]?.label.toLowerCase().includes(lc)) : [];
      const hasMsk = tl.some(b => b.key === 'msk');
      const blocks = !hasMsk && childMatch.length > 0 ? [...tl, MASTER_BLOCK_LIBRARY['msk']!] : tl;
      const rows: MenuCardRow[] = [];
      for (const block of blocks) {
        if (!block) continue;
        rows.push({ id: block.key, label: block.label, selected: sel.has(block.key) });
        if (block.key !== 'msk' || !sel.has('msk')) continue;
        for (const childKey of MSK_CHILD_KEYS) {
          const child = MASTER_BLOCK_LIBRARY[childKey];
          if (!child) continue;
          if (lc && !child.label.toLowerCase().includes(lc)) continue;
          rows.push({ id: childKey, label: child.label, sub: 'Musculoskeletal', selected: sel.has(childKey) });
        }
      }
      return rows;
    },
    onPick: (row: MenuCardRow) => onToggleSystem(row.id),
  };
}

function usePESystemPicker(selectedBlockKeys: string[], onToggleSystem: (key: string) => void): SearchLevelSpec {
  return useMemo(() => peSystemPickerSpec(selectedBlockKeys, onToggleSystem), [selectedBlockKeys, onToggleSystem]);
}

function SummaryList({ items }: { items: SummaryItem[] }) {
  return (
    <>
      {items.map((item, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <span className={item.seeded ? SEED_CHIP_CLASS : undefined}>{item.text}</span>
        </span>
      ))}
    </>
  );
}

function PEDetailRow({ block, state, seeded, index, isDragging, dragOffset, onDragStart, onTap }: {
  block: PEBlock;
  state: PEItemState;
  seeded?: string[];
  index: number;
  isDragging: boolean;
  dragOffset: number;
  onDragStart: (index: number, e: React.PointerEvent) => void;
  onTap: (blockKey: string) => void;
}) {
  const { normals, abnormals } = summarize(block, state, seeded);
  const hasSummary = state.status !== 'not-examined' && (normals.length > 0 || abnormals.length > 0);
  return (
    <div
      data-block-row
      style={isDragging ? { transform: `translateY(${dragOffset}px)`, zIndex: 50, position: 'relative' } : undefined}
      className={isDragging ? 'opacity-80 shadow-lg rounded-lg bg-themewhite2' : ''}
    >
      <ListItemRow
        as="div"
        onClick={() => onTap(block.key)}
        className="py-2.5 active:scale-[0.98] transition-all cursor-pointer"
        left={
          <div
            className="shrink-0 text-tertiary touch-none cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => onDragStart(index, e)}
          >
            <GripVertical size={16} />
          </div>
        }
        center={
          <>
            <p className="text-sm font-medium text-primary truncate">{lateralLabel(block.label, block.lateral ? state.laterality : undefined)}</p>
            {hasSummary && (
              <p className="text-[9pt] mt-0.5 whitespace-normal break-words">
                {normals.length > 0 && <span className="text-tertiary"><SummaryList items={normals} /></span>}
                {normals.length > 0 && abnormals.length > 0 && <span className="text-tertiary"> · </span>}
                {abnormals.length > 0 && <span className="text-primary font-medium"><SummaryList items={abnormals} /></span>}
              </p>
            )}
          </>
        }
      />
    </div>
  );
}

function PEDetailList({ blocks, items, seeded, onTap, onReorder }: {
  blocks: MasterPEBlock[];
  items: Record<string, PEItemState>;
  seeded?: Record<string, string[]>;
  onTap: (blockKey: string) => void;
  onReorder: (keys: string[]) => void;
}) {
  const dragStateRef = useRef<{ dragIndex: number; currentIndex: number; startY: number; itemHeight: number } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  const live = useRef<{ move: (x: number, y: number) => void; end: () => void }>({ move: () => { }, end: () => { } });
  live.current = {
    move: (_x, y) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dy = y - ds.startY;
      setDragOffset(dy);
      const shift = Math.round(dy / ds.itemHeight);
      ds.currentIndex = Math.max(0, Math.min(blocks.length - 1, ds.dragIndex + shift));
    },
    end: () => {
      const ds = dragStateRef.current;
      if (ds && ds.dragIndex !== ds.currentIndex) {
        const keys = blocks.map(b => b.key);
        const [moved] = keys.splice(ds.dragIndex, 1);
        keys.splice(ds.currentIndex, 0, moved);
        onReorder(keys);
      }
      dragStateRef.current = null;
      setDragIndex(null);
      setDragOffset(0);
    },
  };

  const handleDragStart = useCallback((index: number, e: React.PointerEvent) => {
    const target = (e.currentTarget as HTMLElement).closest('[data-block-row]') as HTMLElement | null;
    if (!target) return;
    dragStateRef.current = { dragIndex: index, currentIndex: index, startY: e.clientY, itemHeight: target.getBoundingClientRect().height };
    setDragIndex(index);
    setDragOffset(0);
    beginPointerDrag(e, {
      onMove: (x, y) => live.current.move(x, y),
      onEnd: () => live.current.end(),
    });
  }, []);

  return (
    <div>
      {blocks.map((block, i) => (
        <PEDetailRow
          key={block.key}
          block={toViewBlock(block)}
          state={items[block.key] ?? defaultItemState()}
          seeded={seeded?.[block.key]}
          index={i}
          isDragging={dragIndex === i}
          dragOffset={dragIndex === i ? dragOffset : 0}
          onDragStart={handleDragStart}
          onTap={onTap}
        />
      ))}
    </div>
  );
}

function emptyVitals(): Record<string, string> {
  return Object.fromEntries(VITAL_SIGNS.map(v => [v.key, '']));
}

function summarizeVitals(vitals: Record<string, string>): string {
  const parts: string[] = [];
  const sys = vitals['bpSys']?.trim();
  const dia = vitals['bpDia']?.trim();
  if (sys || dia) parts.push(`BP ${sys || '—'}/${dia || '—'}`);
  for (const v of VITAL_SIGNS) {
    if (v.key === 'bpSys' || v.key === 'bpDia') continue;
    const val = vitals[v.key]?.trim();
    if (val) parts.push(`${v.shortLabel} ${val}`);
  }
  return parts.join(' · ');
}

interface PEBodyProps {
  selectedBlockKeys: string[];
  items: Record<string, PEItemState>;
  seeded?: Record<string, string[]>;
  vitals?: Record<string, string>;
  onToggleSystem: (key: string) => void;
  onOpenBlock: (blockKey: string) => void;
  onOpenVitals?: () => void;
  onReorder: (keys: string[]) => void;
  additional?: string;
  onOpenFreeText?: () => void;
}

export function PESectionMenu({ selectedBlockKeys, onToggleSystem, onOpenFreeText }: Pick<PEBodyProps, 'selectedBlockKeys' | 'onToggleSystem' | 'onOpenFreeText'>) {
  const anchor = useRef<HTMLSpanElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const picker = usePESystemPicker(selectedBlockKeys, onToggleSystem);
  const items: ContextMenuItem[] = [
    { key: 'systems', label: 'Add systems', icon: Plus, onAction: () => setPickerOpen(true) },
  ];
  if (onOpenFreeText) items.push({ key: 'freetext', label: 'Additional findings', icon: Type, onAction: onOpenFreeText });
  return (
    <>
      <SectionMenu ref={anchor} items={items} label="Exam sections" />
      <AnchoredMenu
        isOpen={pickerOpen}
        anchorRect={null}
        anchorRef={anchor}
        layout="list"
        items={[]}
        rootSearch={picker}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
}

export function PECenter(body: PEBodyProps) {
  return (
    <div>
      <SectionHeader action={<PESectionMenu selectedBlockKeys={body.selectedBlockKeys} onToggleSystem={body.onToggleSystem} onOpenFreeText={body.onOpenFreeText} />}>
        Physical Exam
      </SectionHeader>
      <PEBody {...body} />
    </div>
  );
}

export function PEBody({ selectedBlockKeys, items, seeded, vitals = {}, onToggleSystem, onOpenBlock, onOpenVitals, onReorder, additional = '', onOpenFreeText }: PEBodyProps) {
  const blocks = getBlocksForTemplate(selectedBlockKeys);
  const vitalsSummary = summarizeVitals(vitals);
  const [pickerRect, setPickerRect] = useState<DOMRect | null>(null);
  const picker = usePESystemPicker(selectedBlockKeys, onToggleSystem);
  return (
    <div className="space-y-3 md:space-y-2">
      {onOpenVitals && (
      <ListItemRow
        as="div"
        onClick={onOpenVitals}
        className="py-2.5 active:scale-[0.98] transition-all cursor-pointer"
        left={<div className="shrink-0 text-tertiary"><Activity size={16} /></div>}
        center={
          <>
            <p className="text-sm font-medium text-primary truncate">Vital Signs</p>
            <p className={`text-[9pt] mt-0.5 whitespace-normal break-words ${vitalsSummary ? 'text-tertiary' : 'text-tertiary/60 italic'}`}>
              {vitalsSummary || 'Tap to add'}
            </p>
          </>
        }
      />
      )}
      {blocks.length > 0 && (
        <PEDetailList blocks={blocks} items={items} seeded={seeded} onTap={onOpenBlock} onReorder={onReorder} />
      )}
      {onOpenFreeText && additional.trim() ? (
        <ListItemRow
          as="div"
          onClick={onOpenFreeText}
          className="py-2.5 active:scale-[0.98] transition-all cursor-pointer"
          left={<div className="shrink-0 text-tertiary"><Type size={16} /></div>}
          center={
            <>
              <p className="text-sm font-medium text-primary truncate">Additional Findings</p>
              <p className="text-[9pt] mt-0.5 whitespace-pre-line break-words text-primary">
                {additional.trim()}
              </p>
            </>
          }
        />
      ) : onOpenFreeText ? (
        <EmptyState
          title="Add additional findings"
          action={{ icon: Plus, label: 'Add additional findings', onClick: onOpenFreeText }}
        />
      ) : blocks.length === 0 ? (
        <EmptyState
          title="Add physical exam"
          action={{ icon: Plus, label: 'Add physical exam', onClick: (anchor) => setPickerRect(anchor.getBoundingClientRect()) }}
        />
      ) : null}
      <AnchoredMenu
        isOpen={!!pickerRect}
        anchorRect={pickerRect}
        layout="list"
        items={[]}
        rootSearch={picker}
        onClose={() => setPickerRect(null)}
      />
    </div>
  );
}

function PEBlockMenu({ onRefresh, onRemove }: { onRefresh: () => void; onRemove: () => void }) {
  const items: ContextMenuItem[] = [
    { key: 'refresh', label: 'Refresh', icon: RotateCcw, onAction: onRefresh },
    { key: 'remove', label: 'Remove', icon: Trash2, destructive: true, onAction: onRemove },
  ];
  return <OverlayHeaderMenu items={items} align="left" label="Block actions" />;
}

const FRESH_PE_STATE: PEState = {
  categoryLetter: 'A', laterality: 'right', spineRegion: 'lumbar',
  items: {}, vitals: {}, additional: '', mode: 'template', blockKeys: [],
};

export function makeTemplatePEState(blockKeys: string[], items: Record<string, PEItemState>): PEState {
  return { ...FRESH_PE_STATE, items, blockKeys, blockOrder: blockKeys };
}

export function usePEPaneScreens({
  peState, selectedBlockKeys, onPeStateChange, onBlockKeysChange, onPeNoteChange, onClose, keyPrefix = '',
}: {
  peState: PEState | null;
  selectedBlockKeys: string[];
  onPeStateChange: (s: PEState) => void;
  onBlockKeysChange: (keys: string[]) => void;
  onPeNoteChange: (text: string) => void;
  onClose: () => void;
  keyPrefix?: string;
}): { screens: Record<string, StackScreen>; reorder: (keys: string[]) => void; toggleSystem: (key: string) => void } {
  const base = peState ?? FRESH_PE_STATE;
  const BLOCK_KEY = `${keyPrefix}s-pe-block`;
  const VITALS_KEY = `${keyPrefix}s-pe-vitals`;
  const FREETEXT_KEY = `${keyPrefix}s-pe-freetext`;

  const commit = (items: Record<string, PEItemState>, blockKeys: string[], vitals = base.vitals, additional = base.additional) => {
    const next: PEState = { ...base, items, blockKeys, blockOrder: blockKeys, vitals, additional, mode: 'template' };
    onPeStateChange(next);
    onBlockKeysChange(blockKeys);
    onPeNoteChange(generatePEText(next));
  };

  const toggleSystem = (key: string) => {
    if (selectedBlockKeys.includes(key)) {
      const blockKeys = selectedBlockKeys.filter(k => k !== key);
      const items = { ...base.items };
      delete items[key];
      commit(items, blockKeys);
    } else {
      commit({ ...base.items, [key]: defaultItemState() }, [...selectedBlockKeys, key]);
    }
  };

  const applyItem = (blockKey: string, nextState: PEItemState) => {
    commit({ ...base.items, [blockKey]: nextState }, selectedBlockKeys);
  };

  const reorder = (keys: string[]) => commit(base.items, keys);

  const removeSystem = (blockKey: string, nav: StackNav) => {
    const idx = selectedBlockKeys.indexOf(blockKey);
    const remaining = selectedBlockKeys.filter(k => k !== blockKey);
    const items = { ...base.items };
    delete items[blockKey];
    commit(items, remaining);
    if (remaining.length === 0) onClose();
    else nav.replace(BLOCK_KEY, { blockKey: remaining[Math.min(idx, remaining.length - 1)] });
  };

  const screens: Record<string, StackScreen> = {
    [VITALS_KEY]: {
      title: 'Vital Signs',
      flush: true,
      headerLeft: resetHeaderMenu(!!summarizeVitals(base.vitals ?? {}), () => commit(base.items, selectedBlockKeys, emptyVitals()), 'Vitals actions'),
      headerActions: (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={onClose} label="Done" />
      ),
      render: () => (
        <VitalSignsCalculator
          value={{ ...emptyVitals(), ...base.vitals }}
          onChange={(vitals) => commit(base.items, selectedBlockKeys, vitals)}
        />
      ),
    },
    [FREETEXT_KEY]: {
      title: 'Additional Findings',
      headerLeft: resetHeaderMenu(!!base.additional?.trim(), () => commit(base.items, selectedBlockKeys, base.vitals, ''), 'Findings actions'),
      headerActions: (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={onClose} label="Done" />
      ),
      render: () => (
        <TextSectionEditor
          value={base.additional ?? ''}
          onChange={(v) => commit(base.items, selectedBlockKeys, base.vitals, v)}
          placeholder="Free-text exam findings…"
        />
      ),
    },
    [BLOCK_KEY]: {
      title: (p: { blockKey: string }) => getMasterBlockByKey(p?.blockKey)?.label ?? 'System',
      headerLeft: (p: { blockKey: string }, nav: StackNav) => (
        <PEBlockMenu
          onRefresh={() => applyItem(p.blockKey, defaultItemState())}
          onRemove={() => removeSystem(p.blockKey, nav)}
        />
      ),
      headerActions: (p: { blockKey: string }, nav: StackNav) => {
        const idx = selectedBlockKeys.indexOf(p.blockKey);
        const hasPrev = idx > 0;
        const hasNext = idx >= 0 && idx < selectedBlockKeys.length - 1;
        return (
          <>
            {hasPrev && (
              <PillButton icon={ChevronLeft} iconSize={18} label="Previous system"
                onClick={() => nav.replace(BLOCK_KEY, { blockKey: selectedBlockKeys[idx - 1] })} />
            )}
            {hasNext && (
              <PillButton icon={ChevronRight} iconSize={18} label="Next system"
                onClick={() => nav.replace(BLOCK_KEY, { blockKey: selectedBlockKeys[idx + 1] })} />
            )}
          </>
        );
      },
      render: (p: { blockKey: string }) => {
        const master = getMasterBlockByKey(p.blockKey);
        if (!master) return null;
        const view = toViewBlock(master);
        const st = base.items[p.blockKey] ?? defaultItemState();
        return (
          <ExamBlockPreview
            block={view}
            state={{ ...st, specifyDetails: st.specifyDetails ?? {} }}
            onToggleNormal={fk => applyItem(p.blockKey, toggleNormal(st, view, fk))}
            onToggleAbnormal={ak => applyItem(p.blockKey, toggleAbnormal(st, view, ak))}
            onSpecifyChange={(ak, v) => applyItem(p.blockKey, setSpecify(st, ak, v))}
            onAllNormal={() => applyItem(p.blockKey, { ...allNormalState(view), laterality: st.laterality })}
            onAllAbnormal={() => applyItem(p.blockKey, { ...allAbnormalState(view), findings: st.findings, laterality: st.laterality })}
            onLateralityChange={lat => applyItem(p.blockKey, setLaterality(st, lat))}
            onAddCustom={text => applyItem(p.blockKey, setFindings(st, addCustomFinding(st.findings, text)))}
            onRemoveCustom={i => applyItem(p.blockKey, setFindings(st, removeCustomFinding(st.findings, i)))}
          />
        );
      },
    },
  };

  return { screens, reorder, toggleSystem };
}
