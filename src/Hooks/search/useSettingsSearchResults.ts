import { SlidersHorizontal } from 'lucide-react';
import { useMemo } from 'react';
import { useAuth } from '@/Hooks/useAuth';
import { useBetaFlag } from '@/lib/betaFeatures';
import { SETTINGS_DESTINATIONS } from '@/Components/Settings/SettingsTypes';
import type { SearchResultType } from '@/Types/CatTypes';

const MAX_RESULTS = 20;

export function useSettingsSearchResults(query: string): SearchResultType[] {
    const { isAuthenticated, isSupervisorRole, isDevRole, clinicId } = useAuth();
    const whisperNet = useBetaFlag('whisperNet');

    return useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];

        const hasCluster = !!clinicId && (isSupervisorRole || isDevRole);
        const results: SearchResultType[] = [];

        for (const dest of SETTINGS_DESTINATIONS) {
            if (dest.requiresAuth && !isAuthenticated) continue;
            if (dest.requiresCluster && !hasCluster) continue;
            if (dest.beta === 'whisperNet' && !whisperNet) continue;
            const hit = dest.label.toLowerCase().includes(q)
                || dest.subtitle.toLowerCase().includes(q)
                || (dest.keywords?.some(k => k.includes(q)) ?? false);
            if (!hit) continue;
            results.push({
                type: 'settings-item',
                id: `set:${dest.panel}`,
                icon: SlidersHorizontal,
                text: dest.label,
                data: { settingsPanel: dest.panel, subtitle: dest.subtitle },
            });
            if (results.length >= MAX_RESULTS) break;
        }
        return results;
    }, [query, isAuthenticated, isSupervisorRole, isDevRole, clinicId, whisperNet]);
}
