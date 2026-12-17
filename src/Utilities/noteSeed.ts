import type { PEItemState, PEState } from '../Types/PETypes';
import type { PlanState } from '../Types/PlanTypes';
import type { PlanBlockKey } from '../Data/User';
import { getMasterBlockByKey } from '../Data/PhysicalExamData';
import type { AlgorithmNoteRouting, SeedClause } from './algorithmNoteRouting';
import { parseMedNoteEntry } from './medTag';

export interface NoteSeed extends AlgorithmNoteRouting {
    ddx: string[];
}

export interface SeedMark {
    id: string;
    start: number;
    end: number;
}

export interface MarkedNote {
    text: string;
    marks: SeedMark[];
}

export const EMPTY_SEED: NoteSeed = {
    hpiClauses: [], peItems: {}, peBlockKeys: [], planText: '', assessmentText: '', ddx: [],
};

function splice(doc: MarkedNote, start: number, end: number, insert: string, mark?: SeedMark): MarkedNote {
    const shift = insert.length - (end - start);
    const marks: SeedMark[] = [];
    for (const m of doc.marks) {
        if (m.end <= start) marks.push(m);
        else if (m.start >= end) marks.push({ ...m, start: m.start + shift, end: m.end + shift });
    }
    if (mark) marks.push(mark);
    marks.sort((a, b) => a.start - b.start);
    return { text: doc.text.slice(0, start) + insert + doc.text.slice(end), marks };
}

function insertItem(doc: MarkedNote, at: number, before: string, item: { id: string; text: string }, after: string): MarkedNote {
    const start = at + before.length;
    return splice(doc, at, at, before + item.text + after, { id: item.id, start, end: start + item.text.length });
}

function removeItem(doc: MarkedNote, mark: SeedMark, clause: SeedClause | undefined): MarkedNote {
    let { start, end } = mark;
    if (clause) {
        const before = doc.text.slice(0, start);
        const after = doc.text.slice(end);
        if (before.endsWith(clause.sep)) start -= clause.sep.length;
        else if (after.startsWith(clause.sep)) end += clause.sep.length;
        else if (before.endsWith(clause.intro) && /^(\.|\s*$)/.test(after)) {
            start -= clause.intro.length;
            if (after.startsWith('.')) end += 1;
            if (doc.text[start - 1] === ' ') start -= 1;
            else if (doc.text[end] === ' ') end += 1;
        }
    }
    return splice(doc, start, end, '');
}

function sentenceEnd(text: string, from: number): number {
    const rest = text.slice(from);
    const hit = rest.search(/\.(?=\s|$)|\n/);
    if (hit < 0) return text.length;
    return from + hit + (rest[hit] === '.' ? 1 : 0);
}

export function applyHpiSeed(doc: MarkedNote, prev: SeedClause[], next: SeedClause[]): MarkedNote {
    const values = new Map(next.flatMap(c => c.items.map(i => [i.id, i.text] as const)));
    const known = new Set(prev.flatMap(c => c.items.map(i => i.id)));
    let out = doc;
    const find = (id: string) => out.marks.find(m => m.id === id);

    for (const { id } of doc.marks) {
        const mark = find(id);
        if (!mark) continue;
        const value = values.get(id);
        if (value === undefined) {
            out = removeItem(out, mark, prev.find(c => c.items.some(i => i.id === id)));
        } else if (value !== out.text.slice(mark.start, mark.end)) {
            out = splice(out, mark.start, mark.end, value, { id, start: mark.start, end: mark.start + value.length });
        }
    }

    next.forEach((clause, ci) => {
        clause.items.forEach((item, ii) => {
            if (known.has(item.id) || find(item.id)) return;
            const left = clause.items.slice(0, ii).reverse().map(i => find(i.id)).find(Boolean);
            if (left) { out = insertItem(out, left.end, clause.sep, item, ''); return; }
            const right = clause.items.slice(ii + 1).map(i => find(i.id)).find(Boolean);
            if (right) { out = insertItem(out, right.start, '', item, clause.sep); return; }

            const earlier = next.slice(0, ci).reverse().flatMap(c => [...c.items].reverse()).map(i => find(i.id)).find(Boolean);
            if (earlier) { out = insertItem(out, sentenceEnd(out.text, earlier.end), ` ${clause.intro}`, item, '.'); return; }
            const laterClause = next.slice(ci + 1).find(c => c.items.some(i => find(i.id)));
            const later = laterClause?.items.map(i => find(i.id)).find(Boolean);
            if (laterClause && later && out.text.slice(0, later.start).endsWith(laterClause.intro)) {
                out = insertItem(out, later.start - laterClause.intro.length, clause.intro, item, '. ');
                return;
            }
            const gap = out.text && !out.text.endsWith('\n') ? '\n' : '';
            out = insertItem(out, out.text.length, gap + clause.intro, item, '.');
        });
    });
    return out;
}

export function remapMarks(before: string, after: string, marks: SeedMark[]): SeedMark[] {
    if (before === after || marks.length === 0) return marks;
    const max = Math.min(before.length, after.length);
    let head = 0;
    while (head < max && before[head] === after[head]) head++;
    let tail = 0;
    while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
    const mapped = splice({ text: before, marks }, head, before.length - tail, after.slice(head, after.length - tail)).marks;
    return mapped.filter(m => !/\w/.test(after[m.start - 1] ?? '') && !/\w/.test(after[m.end] ?? ''));
}

export function peItemStatus(normals: string[], abnormals: string[], findings: string): PEItemState['status'] {
    if (abnormals.length > 0 || findings.trim().length > 0) return 'abnormal';
    return normals.length > 0 ? 'normal' : 'not-examined';
}

interface FindingValue { normal: boolean; abnormals: string[] }

function findingValues(blockKey: string, item: PEItemState | undefined): Record<string, FindingValue> {
    const out: Record<string, FindingValue> = {};
    for (const f of getMasterBlockByKey(blockKey)?.findings ?? []) {
        const keys = [...new Set([f.key, ...f.abnormals.map(a => a.key)])];
        out[f.key] = {
            normal: !!item?.selectedNormals.includes(f.key),
            abnormals: keys.filter(k => item?.selectedAbnormals.includes(k)),
        };
    }
    return out;
}

function sameValue(a: FindingValue, b: FindingValue): boolean {
    return a.normal === b.normal && a.abnormals.join() === b.abnormals.join();
}

export function applyPeSeed(
    state: PEState, blockKeys: string[], prev: NoteSeed, next: NoteSeed, templateKeys: string[],
): { state: PEState; blockKeys: string[] } {
    const items = { ...state.items };
    let blocks = blockKeys;
    let changed = false;

    for (const key of new Set([...prev.peBlockKeys, ...next.peBlockKeys])) {
        if (!blocks.includes(key)) {
            if (prev.peBlockKeys.includes(key)) continue;
            blocks = [...blocks, key];
            changed = true;
        }
        const item: PEItemState = items[key]
            ?? { status: 'not-examined', selectedNormals: [], selectedAbnormals: [], specifyDetails: {}, findings: '' };
        const was = findingValues(key, prev.peItems[key]);
        const now = findingValues(key, next.peItems[key]);
        const current = findingValues(key, item);
        let { selectedNormals, selectedAbnormals } = item;
        let touched = false;
        for (const fk of Object.keys(now)) {
            if (sameValue(was[fk], now[fk]) || !sameValue(current[fk], was[fk])) continue;
            touched = true;
            selectedNormals = selectedNormals.filter(k => k !== fk);
            if (now[fk].normal) selectedNormals = [...selectedNormals, fk];
            selectedAbnormals = [...selectedAbnormals.filter(k => !was[fk].abnormals.includes(k)), ...now[fk].abnormals];
        }
        if (touched) {
            changed = true;
            items[key] = {
                ...item, selectedNormals, selectedAbnormals,
                status: peItemStatus(selectedNormals, selectedAbnormals, item.findings),
            };
        }
        const orphan = !next.peBlockKeys.includes(key) && !templateKeys.includes(key);
        if (orphan && (items[key] ?? item).status === 'not-examined') {
            delete items[key];
            blocks = blocks.filter(k => k !== key);
            changed = true;
        }
    }
    if (!changed) return { state, blockKeys };
    return { state: { ...state, items, blockKeys: blocks, blockOrder: blocks }, blockKeys: blocks };
}

export function linkedFindings(items: Record<string, PEItemState>, seed: NoteSeed): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const key of seed.peBlockKeys) {
        const current = findingValues(key, items[key]);
        out[key] = Object.entries(findingValues(key, seed.peItems[key]))
            .filter(([fk, v]) => (v.normal || v.abnormals.length > 0) && sameValue(v, current[fk]))
            .map(([fk]) => fk);
    }
    return out;
}

export function applyPlanSeed(state: PlanState, prev: PlanState, next: PlanState): PlanState {
    const out: PlanState = {
        ...state, states: { ...state.states }, customTags: { ...state.customTags }, blockOrder: [...state.blockOrder],
    };
    let changed = false;
    for (const key of Object.keys(next.states) as PlanBlockKey[]) {
        const was = prev.states[key].selectedTags;
        const now = next.states[key].selectedTags;
        const block = state.states[key];
        const removed = was.filter(t => !now.includes(t) && block.selectedTags.includes(t));
        const added = now.filter(t => !was.includes(t) && !block.selectedTags.includes(t));
        if (removed.length === 0 && added.length === 0) continue;
        changed = true;
        const selectedTags = [...block.selectedTags.filter(t => !removed.includes(t)), ...added];
        const active = selectedTags.length > 0 || block.freeText.trim().length > 0;
        out.states[key] = { ...block, selectedTags, status: active ? 'active' : 'inactive' };
        out.customTags[key] = [
            ...state.customTags[key].filter(t => !removed.includes(t)),
            ...added.filter(t => next.customTags[key].includes(t) && !state.customTags[key].includes(t)),
        ];
        if (!active) out.blockOrder = out.blockOrder.filter(k => k !== key);
        else if (!out.blockOrder.includes(key)) out.blockOrder.push(key);
    }
    return changed ? out : state;
}

interface PlanSegment { line: string; value: string; start: number; end: number }

function planSegments(text: string): PlanSegment[] {
    const out: PlanSegment[] = [];
    let offset = 0;
    for (const raw of text.split('\n')) {
        const colon = raw.indexOf(':');
        if (colon > 0) {
            const line = raw.slice(0, colon).trim().toUpperCase();
            let pos = colon + 1;
            for (const part of raw.slice(colon + 1).split(';')) {
                const value = part.trim();
                const start = offset + pos + part.indexOf(value);
                if (value) out.push({ line, value, start, end: start + value.length });
                pos += part.length + 1;
            }
        }
        offset += raw.length + 1;
    }
    return out;
}

export function planSeedMarks(planText: string, seedText: string): SeedMark[] {
    const idOf = (s: PlanSegment) => `${s.line}|${parseMedNoteEntry(s.value)}`;
    const seeded = new Set(planSegments(seedText).map(idOf));
    return planSegments(planText)
        .filter(s => seeded.has(idOf(s)))
        .map(s => ({ id: idOf(s), start: s.start, end: s.end }));
}

export function applyDdxSeed(selected: string[], prev: string[], next: string[]): string[] {
    if (prev.join('\n') === next.join('\n')) return selected;
    const kept = selected.filter(d => !prev.includes(d) || next.includes(d));
    if (kept.length === 0) return next;
    return kept.length === selected.length ? selected : kept;
}
