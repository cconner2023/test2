import { useMemo } from 'react';
import { kbCategories, kbGroupLabels } from '@/Data/KnowledgeBaseCategories';
import { getIctlTaskData } from '@/Data/ICTLContent';
import { tcccModules } from '@/Data/TcccModules';
import { tc3MedList } from '@/Data/TC3MedData';
import { ictl68wSL1 } from '@/Data/ICTL';
import { BURN_CALCULATOR_ENABLED, KB_TC3_MODE } from '@/lib/featureFlags';
import type { SearchResultType } from '@/Types/CatTypes';

const MAX_RESULTS = 20;

const GLOBALLY_INDEXED_GROUPS = new Set(['screening', 'calculators']);

const CATEGORY_VIEW: Record<string, string> = {
    medications: 'medications',
    stp: 'training',
    ictl: 'ictl',
    tccc: 'tccc',
    '9-line': 'report-9line',
};

const GATED_KB_IDS: Record<string, boolean> = {
    burn: BURN_CALCULATOR_ENABLED,
};

type KbEntry = { view: string; targetId: string | null; text: string; subtitle: string };

function buildKbIndex(): KbEntry[] {
    const entries: KbEntry[] = [];

    for (const cat of kbCategories) {
        if (cat.comingSoon || GATED_KB_IDS[cat.id] === false) continue;
        if (GLOBALLY_INDEXED_GROUPS.has(cat.group)) continue;
        const view = CATEGORY_VIEW[cat.id];
        if (!view) continue;
        entries.push({ view, targetId: null, text: cat.label, subtitle: `${kbGroupLabels[cat.group]} · ${cat.description}` });
    }

    const seenIctl = new Set<string>();
    for (const level of ictl68wSL1) {
        for (const area of level.subjectArea) {
            for (const task of area.tasks) {
                if (seenIctl.has(task.id) || !getIctlTaskData(task.id)) continue;
                seenIctl.add(task.id);
                entries.push({ view: 'ictl-detail', targetId: task.id, text: task.title, subtitle: task.id });
            }
        }
    }

    for (const m of tcccModules) {
        if (m.pending) continue;
        entries.push({ view: 'tccc-detail', targetId: m.key, text: m.name, subtitle: m.module ?? 'TCCC' });
    }

    if (KB_TC3_MODE) {
        for (const med of tc3MedList) {
            entries.push({ view: 'medication-detail', targetId: med.icon, text: med.icon, subtitle: med.text });
        }
    }

    return entries;
}

export function useKbSearchResults(query: string): SearchResultType[] {
    const index = useMemo(buildKbIndex, []);

    return useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        const results: SearchResultType[] = [];
        for (const e of index) {
            if (!e.text.toLowerCase().includes(q) && !e.subtitle.toLowerCase().includes(q)) continue;
            results.push({
                type: 'kb-entry',
                id: `kb:${e.view}:${e.targetId ?? 'view'}`,
                icon: '📚',
                text: e.text,
                data: { kbView: e.view, kbTargetId: e.targetId ?? undefined, subtitle: e.subtitle },
            });
            if (results.length >= MAX_RESULTS) break;
        }
        return results;
    }, [query, index]);
}
