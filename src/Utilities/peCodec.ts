// Utilities/peCodec.ts
// Physical Exam compact encoding/decoding — v9 (index-based condensed format).
// v9 records every EXAMINED block explicitly (examined-normal blocks emit a bare
// "{idx}:" marker); blocks that were never examined are simply absent and are NOT
// reconstructed on decode. This keeps the decoded note in lockstep with the live
// note text, which likewise omits not-examined systems.

import { compressText, decompressText } from './textCodec';
import {
    VITAL_SIGNS,
    MASTER_BLOCK_CODEC_LIBRARY,
    getBlocksForFocusedExam,
    applySpecify,
    lateralLabel,
} from '../Data/PhysicalExamData';
import type {
    CategoryLetter,
    AbnormalOption,
    MasterPEFinding,
} from '../Data/PhysicalExamData';
import type { PEState, PEItemState } from '../Types/PETypes';

// ---------------------------------------------------------------------------
// Index encoding helpers (single base-36 char: 0-9 = 0-9, a-z = 10-35)
// ---------------------------------------------------------------------------

function idxToChar(i: number): string {
    return i < 10 ? String(i) : String.fromCharCode(87 + i); // 87 + 10 = 'a'
}

function charToIdx(c: string): number {
    const code = c.charCodeAt(0);
    return code >= 97 ? code - 87 : code - 48; // 'a'→10, '0'→0
}

// ---------------------------------------------------------------------------
// Flatten master abnormals (shared between encode and decode)
// ---------------------------------------------------------------------------

function flattenMasterAbnormals(findings: MasterPEFinding[]): AbnormalOption[] {
    const result: AbnormalOption[] = [];
    for (const f of findings) {
        for (const a of f.abnormals) result.push(a);
    }
    return result;
}

// ---------------------------------------------------------------------------
// Canonical block list resolution
// ---------------------------------------------------------------------------

interface CanonicalBlock { key: string; findings: MasterPEFinding[] }

function getCanonicalBlocks(state: Pick<PEState, 'mode' | 'blockKeys' | 'categoryLetter'>, symptomCode?: string): CanonicalBlock[] {
    if (state.mode === 'template' && state.blockKeys?.length) {
        return state.blockKeys
            .map(key => {
                const block = MASTER_BLOCK_CODEC_LIBRARY[key];
                return block ? { key: block.key, findings: block.findings } : null;
            })
            .filter((b): b is CanonicalBlock => b !== null);
    }
    const code = symptomCode || `${state.categoryLetter}-1`;
    const { blocks } = getBlocksForFocusedExam(state.categoryLetter, code);
    return blocks.map(b => ({ key: b.key, findings: b.findings }));
}

// ---------------------------------------------------------------------------
// V9 encoder
// ---------------------------------------------------------------------------
// Format: 9:{cat},{lat}[/{spine}],{mode},{vitalsCsv}~{peBody}~{compressedAdditional}
// Every examined block appears in peBody: examined-normal blocks emit a bare
// "{idx}:" (or "{idx}[assessed]:" when partial); not-examined blocks are absent.

/**
 * True when a PE state holds an actual exam: an examined block, a vital, or
 * additional findings. A block selection alone is a template, not an exam.
 */
export function peStateHasContent(state: PEState | null | undefined): boolean {
    if (!state) return false;
    if (state.additional.trim()) return true;
    if (Object.values(state.vitals).some(v => v?.trim())) return true;
    return Object.values(state.items).some(item => item.status !== 'not-examined');
}

/** Encode PE state into compact v9 string. symptomCode needed for focused mode canonical resolution. */
export function encodePEState(state: PEState, symptomCode?: string): string {
    const mode: 'focused' | 'template' = state.mode ?? 'focused';
    const { categoryLetter, laterality, spineRegion, vitals, items, additional } = state;

    const vitalsCsv = VITAL_SIGNS.map(v => vitals[v.key] || '').join(',');

    const latChar = laterality ? laterality[0].toUpperCase() : 'R';
    const latField = (categoryLetter === 'B' && spineRegion) ? `${latChar}/${spineRegion}` : latChar;

    const modeField = mode === 'template'
        ? `T:${(state.blockKeys || []).join(',')}`
        : 'F';

    // Resolve canonical block list and build index lookup
    const canonical = getCanonicalBlocks(state, symptomCode);
    const canonicalKeyIndex = new Map<string, number>();
    canonical.forEach((b, i) => canonicalKeyIndex.set(b.key, i));

    // Build reorder prefix from blockOrder (array of block keys in display order)
    let reorderPrefix = '';
    if (state.blockOrder?.length) {
        const indices = state.blockOrder
            .map(key => canonicalKeyIndex.get(key))
            .filter((i): i is number => i !== undefined);
        if (indices.length > 0) {
            reorderPrefix = `!{${indices.map(idxToChar).join('')}}`;
        }
    }

    // Build block entries — only blocks that deviate from the "all normal" default
    const entries: string[] = [];

    for (const [blockKey, itemState] of Object.entries(items)) {
        if (!itemState || itemState.status === 'not-examined') continue;

        const blockIdx = canonicalKeyIndex.get(blockKey);
        if (blockIdx === undefined) continue;

        const masterBlock = MASTER_BLOCK_CODEC_LIBRARY[blockKey];
        if (!masterBlock) continue;

        const allFindings = masterBlock.findings;
        const allAbnormals = flattenMasterAbnormals(allFindings);

        // Determine which findings are assessed (normal selected or has abnormals)
        const assessedIndices: number[] = [];
        for (let fi = 0; fi < allFindings.length; fi++) {
            const f = allFindings[fi];
            if (itemState.selectedNormals.includes(f.key)) {
                assessedIndices.push(fi);
            } else if (f.abnormals.some(a => itemState.selectedAbnormals.includes(a.key))) {
                assessedIndices.push(fi);
            }
        }

        // Determine abnormal indices in the flattened list
        const abnormalIndices: number[] = [];
        for (let ai = 0; ai < allAbnormals.length; ai++) {
            if (itemState.selectedAbnormals.includes(allAbnormals[ai].key)) {
                abnormalIndices.push(ai);
            }
        }

        const hasFreeText = itemState.findings.trim().length > 0;
        const isPartial = assessedIndices.length < allFindings.length;

        // v9: examined-normal blocks are NOT skipped — they emit a bare "{idx}:"
        // marker so decode can tell "examined, normal" from "never examined".
        // (itemState was already filtered to status !== 'not-examined' above.)

        let entry = idxToChar(blockIdx);

        // Partial exam — only some findings assessed
        if (isPartial) {
            entry += `[${assessedIndices.map(idxToChar).join('')}]`;
        }

        // Abnormal chars + optional free text
        entry += ':' + abnormalIndices.map(idxToChar).join('');
        if (hasFreeText) {
            entry += '.' + compressText(itemState.findings.trim());
        }

        // Specify details for "(specify…)" abnormals, keyed by flattened abnormal index.
        // Appended last as *{compressed JSON} — '*' never appears in base64 free text.
        let specifySeg = '';
        if (itemState.specifyDetails) {
            const specifyObj: Record<string, string> = {};
            for (const ai of abnormalIndices) {
                const detail = itemState.specifyDetails[allAbnormals[ai].key]?.trim();
                if (detail) specifyObj[ai] = detail;
            }
            if (Object.keys(specifyObj).length > 0) {
                specifySeg = compressText(JSON.stringify(specifyObj));
            }
        }

        // Per-block laterality rides inside the specify segment as a trailing ^{L|R|B}.
        // Older decoders fail to parse that segment and drop it silently (only the
        // tag and any specify text are lost), so no version bump is needed.
        const latSeg = masterBlock.lateral && itemState.laterality
            ? '^' + itemState.laterality[0].toUpperCase()
            : '';
        if (specifySeg || latSeg) entry += '*' + specifySeg + latSeg;

        entries.push(entry);
    }

    const peBody = reorderPrefix + entries.join('-');
    const add64 = additional.trim() ? compressText(additional.trim()) : '';

    return `9:${categoryLetter},${latField},${modeField},${vitalsCsv}~${peBody}~${add64}`;
}

// ---------------------------------------------------------------------------
// V9 decoder
// ---------------------------------------------------------------------------
// Only explicitly-encoded (examined) blocks are materialized.

function decodePEStateBody(data: string, symptomCode: string): PEState | null {
    const sections = data.split('~');
    if (sections.length < 3) return null;

    const headerParts = sections[0].split(',');
    if (headerParts.length < 3) return null;

    const categoryLetter = headerParts[0] as CategoryLetter;
    const latField = headerParts[1] || 'R';
    const rawModeField = headerParts[2] || 'F';

    // Parse mode and block keys
    let mode: 'focused' | 'template' = 'focused';
    let blockKeys: string[] | undefined;
    let vitalCsvValues: string[];

    if (rawModeField.startsWith('T')) {
        mode = 'template';
        const vitalsCount = VITAL_SIGNS.length;
        const vitalsStart = headerParts.length - vitalsCount;
        const modeAndKeys = headerParts.slice(2, vitalsStart).join(',');
        const afterT = modeAndKeys.startsWith('T:') ? modeAndKeys.substring(2) : modeAndKeys.substring(1);
        blockKeys = afterT ? afterT.split(',').filter(Boolean) : [];
        vitalCsvValues = headerParts.slice(vitalsStart);
    } else {
        vitalCsvValues = headerParts.slice(3);
    }

    // Parse laterality and optional spineRegion
    let lateralityRaw = latField;
    let spineRegion: PEState['spineRegion'] = 'lumbar';
    if (latField.includes('/')) {
        const [latPart, regionPart] = latField.split('/');
        lateralityRaw = latPart;
        spineRegion = (regionPart as PEState['spineRegion']) || 'lumbar';
    }
    const laterality = charToLaterality(lateralityRaw);

    // Vitals
    const vitals: Record<string, string> = {};
    VITAL_SIGNS.forEach((v, i) => { vitals[v.key] = vitalCsvValues[i] || ''; });

    // Resolve canonical block list
    const canonical = getCanonicalBlocks({ categoryLetter, mode, blockKeys }, symptomCode);

    // Parse PE body
    const peBody = sections[1] || '';
    const items: Record<string, PEItemState> = {};

    // Parse reorder prefix
    let blockOrder: string[] | undefined;
    let bodyRest = peBody;

    if (bodyRest.startsWith('!{')) {
        const closeIdx = bodyRest.indexOf('}');
        if (closeIdx > 0) {
            const reorderChars = bodyRest.substring(2, closeIdx);
            blockOrder = [];
            for (const ch of reorderChars) {
                const idx = charToIdx(ch);
                if (idx >= 0 && idx < canonical.length) {
                    blockOrder.push(canonical[idx].key);
                }
            }
            bodyRest = bodyRest.substring(closeIdx + 1);
        }
    }

    if (bodyRest) {
        for (const rawEntry of bodyRest.split('-').filter(Boolean)) {
            // Split off the trailing *{compressed specify JSON} segment, if present.
            const starIdx = rawEntry.indexOf('*');
            const entry = starIdx >= 0 ? rawEntry.substring(0, starIdx) : rawEntry;
            const tailStr = starIdx >= 0 ? rawEntry.substring(starIdx + 1) : '';
            const caretIdx = tailStr.indexOf('^');
            const specifyStr = caretIdx >= 0 ? tailStr.substring(0, caretIdx) : tailStr;
            const blockLaterality = caretIdx >= 0 ? charToLaterality(tailStr.substring(caretIdx + 1)) : undefined;

            let pos = 0;
            const blockIdx = charToIdx(entry[pos]);
            pos++;

            if (blockIdx < 0 || blockIdx >= canonical.length) continue;
            const canonBlock = canonical[blockIdx];
            const masterBlock = MASTER_BLOCK_CODEC_LIBRARY[canonBlock.key];
            if (!masterBlock) continue;

            // Parse optional partial exam indices [findingIndices]
            let assessedFindingIndices: number[] | null = null;
            if (pos < entry.length && entry[pos] === '[') {
                pos++;
                const closeBracket = entry.indexOf(']', pos);
                if (closeBracket > pos) {
                    assessedFindingIndices = [];
                    for (let i = pos; i < closeBracket; i++) {
                        assessedFindingIndices.push(charToIdx(entry[i]));
                    }
                    pos = closeBracket + 1;
                }
            }

            // Parse :abnormalChars[.compressedText]
            let abnormalIndices: number[] = [];
            let freeText = '';
            if (pos < entry.length && entry[pos] === ':') {
                pos++;
                const dotIdx = entry.indexOf('.', pos);
                const abnormalStr = dotIdx >= 0 ? entry.substring(pos, dotIdx) : entry.substring(pos);
                abnormalIndices = [...abnormalStr].map(charToIdx);
                if (dotIdx >= 0) {
                    freeText = decompressText(entry.substring(dotIdx + 1));
                }
            }

            // Reconstruct PEItemState
            const allFindings = masterBlock.findings;
            const allAbnormals = flattenMasterAbnormals(allFindings);

            const assessedSet = new Set(assessedFindingIndices ?? allFindings.map((_, i) => i));

            // Resolve selected abnormals from indices
            const selectedAbnormals: string[] = [];
            const abnormalKeySet = new Set<string>();
            for (const ai of abnormalIndices) {
                if (ai >= 0 && ai < allAbnormals.length) {
                    selectedAbnormals.push(allAbnormals[ai].key);
                    abnormalKeySet.add(allAbnormals[ai].key);
                }
            }

            // Resolve selected normals: assessed findings whose abnormals aren't selected
            const selectedNormals: string[] = [];
            for (const fi of assessedSet) {
                if (fi < 0 || fi >= allFindings.length) continue;
                const f = allFindings[fi];
                const hasAbnormal = f.abnormals.some(a => abnormalKeySet.has(a.key));
                if (!hasAbnormal) {
                    selectedNormals.push(f.key);
                }
            }

            // Decode specify details ({ abnormalIndex: detail }) back to abnormal keys.
            const specifyDetails: Record<string, string> = {};
            if (specifyStr) {
                try {
                    const obj = JSON.parse(decompressText(specifyStr)) as Record<string, string>;
                    for (const [idxStr, detail] of Object.entries(obj)) {
                        const ai = parseInt(idxStr, 10);
                        if (ai >= 0 && ai < allAbnormals.length) {
                            specifyDetails[allAbnormals[ai].key] = String(detail);
                        }
                    }
                } catch { /* ignore malformed specify blob */ }
            }

            // Free text = custom findings, which are always abnormal.
            const status = selectedAbnormals.length > 0 || freeText.trim() ? 'abnormal' : 'normal';
            items[canonBlock.key] = { status, selectedNormals, selectedAbnormals, specifyDetails, findings: freeText };
            if (masterBlock.lateral && blockLaterality) items[canonBlock.key].laterality = blockLaterality;
        }
    }

    const additional = sections[2] ? decompressText(sections[2]) : '';

    return {
        categoryLetter,
        laterality,
        spineRegion,
        vitals,
        items,
        additional,
        mode,
        blockKeys,
        blockOrder,
    };
}

// ---------------------------------------------------------------------------
// Public decode dispatcher
// ---------------------------------------------------------------------------

/** Decode a compact v9 PE string back into PEState. Returns null on parse failure. */
export function decodePEState(encoded: string, symptomCode: string): PEState | null {
    if (encoded.startsWith('9:')) return decodePEStateBody(encoded.substring(2), symptomCode);
    return null;
}

// ---------------------------------------------------------------------------
// Text renderer
// ---------------------------------------------------------------------------

/** Render PEState into human-readable text (for display/preview). */
export function renderPEStateToText(state: PEState): string {
    const dashCode = `${state.categoryLetter}-1`;
    return renderPEStateToTextWithCode(state, dashCode);
}

/** Render PEState with the real symptom code for accurate focused block resolution. */
export function renderPEStateToTextWithCode(state: PEState, symptomCode: string): string {
    const { categoryLetter, vitals, items, additional } = state;

    const parts: string[] = [...formatVitalsText(vitals)];
    const examLines: string[] = [];

    const isTemplate = state.mode === 'template';
    let orderedKeys: string[];

    if (isTemplate && state.blockKeys?.length) {
        orderedKeys = state.blockKeys;
    } else {
        const { blocks } = getBlocksForFocusedExam(categoryLetter, symptomCode);
        orderedKeys = blocks.map(b => b.key);
    }

    // Include any item keys not in the ordered list
    const orderedSet = new Set(orderedKeys);
    for (const key of Object.keys(items)) {
        if (!orderedSet.has(key)) orderedKeys.push(key);
    }

    for (const blockKey of orderedKeys) {
        const itemState = items[blockKey];
        if (!itemState || itemState.status === 'not-examined') continue;

        const block = MASTER_BLOCK_CODEC_LIBRARY[blockKey];
        if (!block) continue;

        examLines.push(formatItemLineMaster(block, itemState));
    }

    if (examLines.length > 0) {
        if (parts.length > 0) parts.push('');
        parts.push(...examLines);
    }

    if (additional.trim()) {
        if (parts.length > 0) parts.push('');
        parts.push(`Additional Findings: ${additional.trim()}`);
    }

    return parts.join('\n');
}

// ---------------------------------------------------------------------------
// Public compat wrapper
// ---------------------------------------------------------------------------

/** Decode a compact PE string back into human-readable text. */
export function decodePECompact(encoded: string, symptomCode: string): string {
    const state = decodePEState(encoded, symptomCode);
    return state ? renderPEStateToTextWithCode(state, symptomCode) : '';
}

// ---------------------------------------------------------------------------
// Internal helpers — text formatting
// ---------------------------------------------------------------------------

function charToLaterality(char: string): PEState['laterality'] {
    const c = char.toUpperCase();
    if (c === 'L') return 'left';
    if (c === 'B') return 'bilateral';
    return 'right';
}

function formatItemLineMaster(block: { label: string; findings: MasterPEFinding[]; lateral?: true }, itemState: PEItemState): string {
    const uLabel = lateralLabel(block.label.toUpperCase(), block.lateral ? itemState.laterality : undefined);

    const normalLabels: string[] = [];
    if (itemState.selectedNormals.length > 0) {
        for (const f of block.findings) {
            if (itemState.selectedNormals.includes(f.key)) {
                normalLabels.push(f.normal);
            }
        }
    }

    const abnormalLabels: string[] = [];
    if (itemState.selectedAbnormals.length > 0) {
        const allAbnormals = flattenMasterAbnormals(block.findings);
        for (const opt of allAbnormals) {
            if (itemState.selectedAbnormals.includes(opt.key)) {
                abnormalLabels.push(applySpecify(opt.label, itemState.specifyDetails?.[opt.key]));
            }
        }
    }

    const freeText = itemState.findings.trim();

    if (normalLabels.length > 0 && abnormalLabels.length > 0) {
        let line = `${uLabel}: ${normalLabels.join(', ')}. ${abnormalLabels.join('; ')}`;
        if (freeText) line += `; ${freeText}`;
        return line;
    }
    if (normalLabels.length > 0) {
        let line = `${uLabel}: ${normalLabels.join(', ')}`;
        if (freeText) line += `; ${freeText}`;
        return line;
    }
    if (abnormalLabels.length > 0) {
        let line = `${uLabel}: ${abnormalLabels.join('; ')}`;
        if (freeText) line += `; ${freeText}`;
        return line;
    }
    if (freeText) return `${uLabel}: ${freeText}`;
    return `${uLabel}: Normal`;
}

/** Vitals as one continuous line: "Vital Signs: HR: 72 bpm | BP: 120/80 mmHg | Temp: 98.6 °F (37.0 °C) | …" */
export function formatVitalsText(vitals: Record<string, string>): string[] {
    const hasVitals = VITAL_SIGNS.some(v => vitals[v.key]?.trim());
    if (!hasVitals) return [];
    const segs: string[] = [];
    for (const v of VITAL_SIGNS) {
        if (v.key === 'bpSys') {
            const sys = vitals['bpSys']?.trim();
            const dia = vitals['bpDia']?.trim();
            if (sys || dia) segs.push(`BP: ${sys || '--'}/${dia || '--'} mmHg`);
            continue;
        }
        if (v.key === 'bpDia') continue;
        const val = vitals[v.key]?.trim();
        if (!val) continue;
        const num = parseFloat(val);
        const base = `${v.shortLabel}: ${val}${v.unit ? ` ${v.unit}` : ''}`;
        if (v.key === 'temp' && !isNaN(num)) {
            segs.push(`${base} (${((num - 32) * 5 / 9).toFixed(1)} °C)`);
        } else if (v.key === 'ht' && !isNaN(num)) {
            segs.push(`${base} (${(num * 2.54).toFixed(1)} cm)`);
        } else if (v.key === 'wt' && !isNaN(num)) {
            segs.push(`${base} (${(num * 0.453592).toFixed(1)} kg)`);
        } else {
            segs.push(base);
        }
    }
    const htNum = parseFloat(vitals['ht']?.trim() || '');
    const wtNum = parseFloat(vitals['wt']?.trim() || '');
    if (!isNaN(htNum) && htNum > 0 && !isNaN(wtNum) && wtNum > 0) {
        const htM = (htNum * 2.54) / 100;
        segs.push(`BMI: ${((wtNum * 0.453592) / (htM * htM)).toFixed(1)}`);
    }
    return [`Vital Signs: ${segs.join(' | ')}`];
}
