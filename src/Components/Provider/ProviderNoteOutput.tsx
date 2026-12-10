import { useMemo } from 'react';
import { useClusterLabel } from '../../Utilities/clusterLabel';
import { useSF600Export } from '../../Hooks/useSF600Export';
import { useDD689Export } from '../../Hooks/useDD689Export';
import { NoteOutputSections, noteExportOptions } from '../NoteOutputSections';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { BarcodeDisplay } from '../Barcode';
import { useUserProfile } from '../../Hooks/useUserProfile';
import { useIsMobile } from '../../Hooks/useIsMobile';
import { useNoteShare } from '../../Hooks/useNoteShare';
import { formatSignature } from '../../Utilities/NoteFormatter';
import { copyWithHtml } from '../../Utilities/clipboardUtils';
import { useAuthStore } from '../../stores/useAuthStore';
import { useNoteExportFlow, type NoteExportFlow } from '../NoteExportPane';
import { formatDob, type PatientIdentification, type SF600Stamp } from '../../Utilities/SF600Export';
import type { DD689Extras } from '../../Utilities/DD689Export';
import { formatHistory, type NoteHistory } from '../../Utilities/noteHistory';
import { NOTE_HEADERS } from '../../Utilities/noteHeaders';

import type { ImportedMedicNote } from '../ProviderDrawer'

export function providerNoteTitle(
    importedMedicNote: ImportedMedicNote | null | undefined,
    chiefComplaint: string,
): string {
    return importedMedicNote?.medicChiefComplaint || chiefComplaint.trim();
}

export interface ProviderNoteInputs {
    chiefComplaint: string;
    hpiNote: string;
    peNote: string;
    assessmentNote: string;
    planNote: string;
    history: NoteHistory;
    importedMedicNote?: ImportedMedicNote | null;
    encodedValue: string;
}

export function useProviderNoteOutput({
    chiefComplaint,
    hpiNote,
    peNote,
    assessmentNote,
    planNote,
    history,
    importedMedicNote,
    encodedValue,
}: ProviderNoteInputs): { previewNote: string; exportOptions: ContextMenuItem[]; exportFlow: NoteExportFlow } {
    const { profile } = useUserProfile();
    const isMobile = useIsMobile();
    const { shareNote } = useNoteShare();
    const { exportSF600, sf600ExportStatus, sf600Preview, downloadSF600, clearSF600Preview } = useSF600Export();
    const { exportDD689, exportStatus, dd689Preview, downloadDD689, clearDD689Preview, buildRedactedDD689 } = useDD689Export();

    const signature = useMemo(
        () => (profile ? formatSignature(profile) : ''),
        [profile]
    );

    const formClinicName = useClusterLabel(useAuthStore(s => s.clinicId), profile.clinicName);

    const medicSignature = importedMedicNote?.medicSignature || '';
    const noteTitle = providerNoteTitle(importedMedicNote, chiefComplaint) || 'Provider Note';

    const previewNote = useMemo(() => {
        const sections: string[] = [];
        const medic = importedMedicNote;
        const sameAuthor = !!medic && !!medicSignature && medicSignature === signature;
        const providerSubjective = [hpiNote, formatHistory(history)].filter(Boolean).join('\n');

        const complaint = medic?.medicChiefComplaint || chiefComplaint.trim();
        if (complaint) {
            sections.push(NOTE_HEADERS.chiefComplaint);
            sections.push(complaint);
        }

        if (medic && !sameAuthor) {
            const layout: [string, string?, string?][] = [
                [NOTE_HEADERS.subjective, medic.medicHpi || undefined, providerSubjective || undefined],
                [NOTE_HEADERS.objective, medic.medicPe || undefined, peNote || undefined],
                [NOTE_HEADERS.assessment, medic.medicAssessment || undefined, assessmentNote || undefined],
                [NOTE_HEADERS.plan, medic.medicPlan || undefined, planNote || undefined],
            ];

            const providerSig = signature || 'Unknown Provider';
            const amender = medic.medicAmendedBy || providerSig;
            const medicLine = medic.amended ? `${medicSignature} (amended by ${amender})` : medicSignature;
            layout.forEach(([header, medicText, providerText]) => {
                if (!medicText && !providerText) return;
                sections.push(header);
                if (medicText) {
                    sections.push(medicText);
                    sections.push(medicLine);
                }
                if (providerText) {
                    sections.push(providerText);
                    sections.push(providerSig);
                }
            });
        } else {
            const addSection = (header: string, medicText?: string, providerText?: string) => {
                const combined = [medicText, providerText].filter(Boolean).join('\n');
                if (!combined) return;
                sections.push(header);
                sections.push(combined);
            };
            if (medic) {
                addSection(NOTE_HEADERS.subjective, medic.medicHpi, providerSubjective);
                addSection(NOTE_HEADERS.objective, medic.medicPe, peNote);
                addSection(NOTE_HEADERS.assessment, medic.medicAssessment, assessmentNote);
                addSection(NOTE_HEADERS.plan, medic.medicPlan, planNote);
            } else {
                addSection(NOTE_HEADERS.subjective, undefined, providerSubjective);
                addSection(NOTE_HEADERS.objective, undefined, peNote);
                addSection(NOTE_HEADERS.assessment, undefined, assessmentNote);
                addSection(NOTE_HEADERS.plan, undefined, planNote);
            }
            if (signature) { sections.push(signature); }
        }

        return sections.join('\n');
    }, [chiefComplaint, hpiNote, peNote, assessmentNote, planNote, history, importedMedicNote, signature, medicSignature]);

    function handleShare() {
        shareNote({ encodedText: encodedValue, symptomText: noteTitle }, isMobile);
    }

    function doExportSF600(patient: PatientIdentification, stamp: SF600Stamp) {
        if (!previewNote) return;
        const nameParts = [profile.lastName, profile.firstName, profile.middleInitial].filter(Boolean).join(' ');
        const suffix = [profile.credential, profile.rank, profile.component].filter(Boolean).join(', ');
        const sigName = suffix ? `${nameParts} ${suffix}` : nameParts;
        exportSF600({
            noteText: previewNote,
            date: formatDob(stamp.date),
            time: stamp.time,
            signatureName: sigName || undefined,
            patient,
            facility: formClinicName || undefined,
            history,
        });
    }

    function handleExportDD689(patient: PatientIdentification, extras: DD689Extras) {
        exportDD689({
            encodedValue,
            dispositionType: '',
            dispositionText: '',
            symptomText: noteTitle,
            clinicName: formClinicName || '',
            authorLine: signature || undefined,
            patient,
            ...extras,
        });
    }

    const exportFlow = useNoteExportFlow({
        onSF600: doExportSF600,
        onDD689: handleExportDD689,
        sf600Preview,
        dd689Preview,
        generating: sf600ExportStatus === 'generating' || exportStatus === 'generating',
        downloadSF600,
        downloadDD689,
        clearSF600Preview,
        clearDD689Preview,
        buildRedactedDD689,
    });

    const exportOptions = noteExportOptions({
        onExportSF600: () => { if (previewNote) exportFlow.start('sf600'); },
        onExportDD689: () => { if (encodedValue) exportFlow.start('dd689'); },
        onShare: handleShare,
    });

    return { previewNote, exportOptions, exportFlow };
}

export function ProviderNoteOutput({ previewNote, encodedValue }: { previewNote: string; encodedValue: string }) {
    return (
        <div className="space-y-4">
            <NoteOutputSections
                previewNote={previewNote}
                onCopyNote={() => copyWithHtml(previewNote)}
                onCopyEncoded={() => copyWithHtml(encodedValue)}
                barcode={<BarcodeDisplay encodedText={encodedValue} layout={encodedValue.length > 300 ? 'col' : 'row'} />}
            />
        </div>
    );
}
