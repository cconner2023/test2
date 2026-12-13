import { Library } from 'lucide-react';
import { useMemo } from 'react';
import { buildKbIndex, dedupeKbEntries, matchKbEntry, type KbIndexEntry } from '@/lib/kbIndex';
import { KB_TC3_MODE } from '@/lib/featureFlags';
import type { SearchResultType } from '@/Types/CatTypes';

const MAX_RESULTS = 20;

const GLOBALLY_INDEXED_GROUPS = new Set(['screening', 'calculators']);

function isGlobal(e: KbIndexEntry): boolean {
    if (!e.view) return false;
    switch (e.kind) {
        case 'category':
            return !GLOBALLY_INDEXED_GROUPS.has(e.group!);
        case 'stp':
            return false;
        case 'medication':
            return KB_TC3_MODE;
        default:
            return true;
    }
}

export function useKbSearchResults(query: string): SearchResultType[] {
    const index = useMemo(() => dedupeKbEntries(buildKbIndex().filter(isGlobal)), []);

    return useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        const results: SearchResultType[] = [];
        for (const e of index) {
            if (!matchKbEntry(e, q)) continue;
            results.push({
                type: 'kb-entry',
                id: `kb:${e.view}:${e.targetId ?? 'view'}`,
                icon: Library,
                text: e.label,
                data: { kbView: e.view!, kbTargetId: e.targetId ?? undefined, subtitle: e.subtitle },
            });
            if (results.length >= MAX_RESULTS) break;
        }
        return results;
    }, [query, index]);
}
