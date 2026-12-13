import { useState, useEffect } from 'react';
import { useClusterLabel } from '../Utilities/clusterLabel';
import { supabase } from '../lib/supabase';

const clinicNameCache = new Map<string, string>();

export function useClinicName(clinicId: string | null): string | null {
    const [name, setName] = useState<string | null>(() => {
        if (!clinicId) return null;
        return clinicNameCache.get(clinicId) ?? null;
    });

    useEffect(() => {
        if (!clinicId) {
            setName(null);
            return;
        }

        if (clinicNameCache.has(clinicId)) {
            setName(clinicNameCache.get(clinicId)!);
            return;
        }

        let cancelled = false;

        supabase
            .from('clinics')
            .select('name')
            .eq('id', clinicId)
            .single()
            .then(({ data }) => {
                if (cancelled) return;
                const resolved = data?.name ?? null;
                if (resolved) {
                    clinicNameCache.set(clinicId, resolved);
                }
                setName(resolved);
            });

        return () => { cancelled = true; };
    }, [clinicId]);

    return useClusterLabel(clinicId, name) || null;
}
