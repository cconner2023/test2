import { useMemo } from 'react';
import { useAuth } from '@/Hooks/useAuth';
import { UserGuide, type GuideSection } from '@/Data/UserGuide';
import { blocksMatch } from '@/Components/UserGuide/useUserGuideNav';
import type { SearchResultType } from '@/Types/CatTypes';

const MAX_RESULTS = 20;

export function useGuideSearchResults(query: string): SearchResultType[] {
    const { isAuthenticated, isSupervisorRole, isProviderRole } = useAuth();

    return useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q || !isAuthenticated) return [];

        const gate = (s: GuideSection) => {
            if (s.tier === 'supervisor') return isSupervisorRole;
            if (s.tier === 'provider') return isProviderRole;
            return true;
        };

        const results: SearchResultType[] = [];
        const push = (sectionId: string, text: string, subtitle: string) => {
            results.push({
                type: 'guide-section',
                id: `guide:${sectionId}`,
                icon: '📘',
                text,
                data: { guideSectionId: sectionId, subtitle },
            });
        };

        for (const chapter of UserGuide) {
            for (const section of chapter.sections) {
                if (!gate(section)) continue;
                if (
                    section.title.toLowerCase().includes(q) ||
                    section.summary.toLowerCase().includes(q) ||
                    blocksMatch(section.blocks, q)
                ) {
                    push(section.id, section.title, chapter.label);
                    if (results.length >= MAX_RESULTS) return results;
                }
                for (const sub of section.subsections ?? []) {
                    if (sub.title.toLowerCase().includes(q) || blocksMatch(sub.blocks, q)) {
                        push(sub.id, sub.title, section.title);
                        if (results.length >= MAX_RESULTS) return results;
                    }
                }
            }
        }
        return results;
    }, [query, isAuthenticated, isSupervisorRole, isProviderRole]);
}
