import { useState, useMemo, useEffect } from 'react';
import { useUserProfile } from './useUserProfile';
import { encodeProviderNote, encodeProviderBundle } from '../Utilities/noteParser';
import { encryptBarcode } from '../Utilities/barcodeCodec';
import { selectIsAuthenticated, useAuthStore } from '../stores/useAuthStore';
import type { ImportedMedicNote } from '../Components/ProviderDrawer';
import type { PEState } from '../Types/PETypes';
import type { AlgorithmOptions } from '../Types/AlgorithmTypes';
import type { CardState } from './useAlgorithm';
import type { NoteHistory } from '../Utilities/noteHistory';

interface ProviderEncodedInput {
    chiefComplaint?: string;
    hpiNote: string;
    peNote: string;
    peState?: PEState | null;
    assessmentNote: string;
    planNote: string;
    history?: NoteHistory;
    importedMedicNote?: ImportedMedicNote | null;
    medicBarcode?: string;
    providerAlgorithm?: { symptomCode: string; algorithmOptions: AlgorithmOptions[]; cardStates: CardState[] } | null;
}

export function useProviderEncoded({
    chiefComplaint, hpiNote, peNote, peState, assessmentNote, planNote, history, importedMedicNote, medicBarcode, providerAlgorithm,
}: ProviderEncodedInput): string {
    const { profile } = useUserProfile();
    const isAuthenticated = useAuthStore(selectIsAuthenticated);
    const userId = useAuthStore(s => s.user?.id);

    const compactString = useMemo(() => {
        const providerOptions = {
            hpiNote,
            peNote,
            peState: peState ?? undefined,
            assessmentNote,
            planNote,
            history,
            user: profile ?? undefined,
            userId: userId ?? undefined,
            algorithm: providerAlgorithm ?? undefined,
        };

        if (importedMedicNote && medicBarcode) {
            return encodeProviderBundle(medicBarcode, providerOptions);
        }
        return encodeProviderNote({ ...providerOptions, chiefComplaint });
    }, [chiefComplaint, hpiNote, peNote, peState, assessmentNote, planNote, history, profile, userId, importedMedicNote, medicBarcode, providerAlgorithm]);

    const [encodedValue, setEncodedValue] = useState(compactString);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!isAuthenticated) {
                if (!cancelled) { setEncodedValue(compactString); }
                return;
            }
            try {
                const encrypted = await encryptBarcode(compactString);
                if (!cancelled) {
                    setEncodedValue(encrypted ?? compactString);
                }
            } catch {
                if (!cancelled) { setEncodedValue(compactString); }
            }
        })();
        return () => { cancelled = true; };
    }, [compactString, isAuthenticated]);

    return encodedValue;
}
