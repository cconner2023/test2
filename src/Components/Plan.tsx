import type { PlanOrderTags, PlanBlockKey } from '../Data/User';
import { PLAN_ORDER_CATEGORIES, PLAN_ORDER_LABELS } from '../Data/User';
import type { PlanBlockState, PlanState } from '../Types/PlanTypes';
import { formatMedNoteEntry, parseMedNoteEntry } from '@/Utilities/medTag';


type BlockState = PlanBlockState;

const ALL_BLOCK_KEYS: PlanBlockKey[] = [
    ...PLAN_ORDER_CATEGORIES.filter(k => k !== 'followUp'),
    'instructions',
    'followUp',
];

const BLOCK_LABELS: Record<PlanBlockKey, string> = {
    ...PLAN_ORDER_LABELS,
    instructions: 'Instructions',
};


function defaultBlockState(): BlockState {
    return { status: 'inactive', selectedTags: [], freeText: '' };
}

function emptyCustomTags(): Record<PlanBlockKey, string[]> {
    return { referral: [], meds: [], radiology: [], lab: [], followUp: [], instructions: [] };
}

function parseInitialText(
    text: string,
    orderTags: PlanOrderTags,
    instructionTags: string[],
): { states: Record<PlanBlockKey, BlockState>; customTags: Record<PlanBlockKey, string[]> } {
    const states: Record<PlanBlockKey, BlockState> = {
        referral: defaultBlockState(),
        meds: defaultBlockState(),
        radiology: defaultBlockState(),
        lab: defaultBlockState(),
        followUp: defaultBlockState(),
        instructions: defaultBlockState(),
    };
    const customTags = emptyCustomTags();
    if (!text.trim()) return { states, customTags };

    const configuredTags: Record<PlanBlockKey, string[]> = {
        ...orderTags,
        instructions: instructionTags,
    };

    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        for (const key of ALL_BLOCK_KEYS) {
            const label = BLOCK_LABELS[key];
            if (trimmed.toUpperCase().startsWith(`${label.toUpperCase()}:`)) {
                const rest = trimmed.slice(label.length + 1).trim();
                const segments = rest.split(';').map(s => s.trim()).filter(Boolean);
                const normalized = key === 'meds' ? segments.map(parseMedNoteEntry) : segments;
                const selected = [...new Set(normalized)];
                for (const seg of selected) {
                    if (!configuredTags[key].includes(seg) && !customTags[key].includes(seg)) {
                        customTags[key].push(seg);
                    }
                }
                states[key] = {
                    status: 'active',
                    selectedTags: selected,
                    freeText: '',
                };
                break;
            }
        }
    }
    return { states, customTags };
}


function generateText(
    states: Record<PlanBlockKey, BlockState>,
    orderedKeys?: PlanBlockKey[],
    medQty?: Record<string, number>,
): string {
    const keys = orderedKeys ?? ALL_BLOCK_KEYS;
    const lines: string[] = [];
    for (const key of keys) {
        const s = states[key];
        if (s.status !== 'active') continue;
        const parts: string[] = key === 'meds'
            ? s.selectedTags.map(t => formatMedNoteEntry(t, medQty?.[t]))
            : [...s.selectedTags];
        if (s.freeText.trim()) parts.push(s.freeText.trim());
        if (parts.length === 0) continue;
        lines.push(`${BLOCK_LABELS[key]}: ${parts.join('; ')}`);
    }
    return lines.join('\n');
}

export function generatePlanText(planState: PlanState): string {
    const body = generateText(
        planState.states,
        planState.blockOrder.length ? planState.blockOrder : undefined,
        planState.medQty,
    );
    const extra = (planState.additional ?? '').trim();
    return [body, extra].filter(Boolean).join('\n');
}

export function parsePlanState(
    text: string,
    orderTags: PlanOrderTags,
    instructionTags: string[],
): PlanState {
    const { states, customTags } = parseInitialText(text, orderTags, instructionTags);
    const blockOrder = ALL_BLOCK_KEYS.filter(k => states[k].status === 'active');
    return { states, customTags, activeSetIds: [], blockOrder };
}
