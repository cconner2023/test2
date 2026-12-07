// hooks/useNoteImport.ts
// Reconstructs a full readable note from a barcode string.
// Uses shared codec (parsing/reconstruction) and formatter (text generation).
// Supports both ADTMC notes and TC3 cards via prefix detection.

import { useCallback } from 'react';
import { parseNoteEncoding, findAlgorithmByCode, findSymptomByCode, reconstructCardStates } from '../Utilities/NoteCodec';
import { isTC3Encoding, parseTC3Encoding } from '../Utilities/tc3Codec';
import { formatTC3Note } from '../Utilities/TC3Formatter';
import type { ParsedNote } from '../Utilities/NoteCodec';
import type { TC3Card } from '../Types/TC3Types';
import { assembleNote, formatSignature } from '../Utilities/NoteFormatter';
import { formatHistory } from '../Utilities/noteHistory';
import { NOTE_HEADERS, algorithmHeader } from '../Utilities/noteHeaders';
import { medevacFromCompact, medevacToText } from '../lib/reportExport';
import type { MedevacRequest } from '../Types/MedevacTypes';

export interface ImportPreview {
    fullNote: string;
    parsed: ParsedNote | null;
    symptomText: string;
    symptomIcon: string;
    dispositionType: string;
    dispositionText: string;
    authorLabel: string;
    userId: string | null;
    encodedText: string;
    isTC3?: boolean;
    tc3Card?: TC3Card;
    isMedevac?: boolean;
    medevacReq?: MedevacRequest;
}

/** Provides importFromBarcode: decodes a barcode string, reconstructs algorithm state, and returns an ImportPreview. */
export const useNoteImport = () => {
    const importFromBarcode = useCallback((barcodeString: string): ImportPreview => {
        // ── 9-Line MEDEVAC path ───────────────────────────────
        if (barcodeString.startsWith('9L:')) {
            const req = medevacFromCompact(barcodeString)
            if (!req) throw new Error('Could not parse 9-line barcode')
            return {
                fullNote: medevacToText(req),
                parsed: null,
                symptomText: '9-Line MEDEVAC',
                symptomIcon: 'MEDEVAC',
                dispositionType: '',
                dispositionText: '',
                authorLabel: '',
                userId: null,
                encodedText: barcodeString,
                isMedevac: true,
                medevacReq: req,
            }
        }

        // ── TC3 path ──────────────────────────────────────────
        if (isTC3Encoding(barcodeString)) {
            const result = parseTC3Encoding(barcodeString);
            if (!result) throw new Error('Could not parse TC3 barcode string');

            const noteText = formatTC3Note(result.card);
            const name = [result.card.casualty.lastName, result.card.casualty.firstName].filter(Boolean).join(', ');

            return {
                fullNote: noteText,
                parsed: null,
                symptomText: 'TC3 Casualty Card',
                symptomIcon: 'TC3',
                dispositionType: result.card.evacuation.priority || '',
                dispositionText: 'Battle Injury',
                authorLabel: name || 'Unknown',
                userId: result.userId,
                encodedText: barcodeString,
                isTC3: true,
                tc3Card: result.card,
            };
        }

        // ── ADTMC path ───────────────────────────────────────
        // 1. Parse barcode
        const parsed = parseNoteEncoding(barcodeString);
        if (!parsed) throw new Error('Could not parse barcode string');

        // 1b. Provider-only note (PRV prefix) — no algorithm to reconstruct
        if (parsed.symptomCode === 'PRV') {
            const parts: string[] = [];
            const prvComplaint = parsed.providerChiefComplaint?.trim() || '';
            if (prvComplaint) {
                parts.push(NOTE_HEADERS.chiefComplaint);
                parts.push(prvComplaint);
                parts.push('');
            }
            const prvHistory = formatHistory(parsed.providerHistory);
            if (parsed.providerHpi || prvHistory) {
                parts.push(NOTE_HEADERS.subjective);
                if (parsed.providerHpi) parts.push(parsed.providerHpi);
                if (prvHistory) parts.push(prvHistory);
            }
            if (parsed.providerPe) { parts.push(''); parts.push(NOTE_HEADERS.objective); parts.push(parsed.providerPe); }
            if (parsed.providerAssessment) { parts.push(''); parts.push(NOTE_HEADERS.assessment); parts.push(parsed.providerAssessment); }
            if (parsed.providerPlan) { parts.push(''); parts.push(NOTE_HEADERS.plan); parts.push(parsed.providerPlan); }
            const providerAuthor = parsed.providerUser
                ? formatSignature(parsed.providerUser) || 'Unknown Provider'
                : 'Unknown Provider';
            if (providerAuthor) { parts.push(''); parts.push(providerAuthor); }

            return {
                fullNote: parts.join('\n'),
                parsed,
                symptomText: prvComplaint || 'Provider Note',
                symptomIcon: '',
                dispositionType: '',
                dispositionText: '',
                authorLabel: providerAuthor,
                userId: parsed.providerUserId ?? null,
                encodedText: barcodeString,
            };
        }

        // 2. Find algorithm options
        if (!parsed.symptomCode) throw new Error('Note has no symptom code');
        const algorithmOptions = findAlgorithmByCode(parsed.symptomCode);
        if (!algorithmOptions?.length) {
            throw new Error(`Algorithm ${parsed.symptomCode} not found`);
        }

        // 3. Reconstruct card states from encoded data
        const { cardStates, disposition } = reconstructCardStates(algorithmOptions, parsed);

        // 4. Resolve symptom info for the note title
        const found = findSymptomByCode(parsed.symptomCode);
        const selectedSymptom = found
            ? { icon: found.symptom.icon || '', text: found.symptom.text || '' }
            : undefined;

        // 5. Build author label from parsed user
        const authorLabel = parsed.user
            ? formatSignature(parsed.user) || 'Unknown'
            : 'Unknown';

        // 6. Assemble the note using shared formatter
        const result = assembleNote(
            {
                includeAlgorithm: parsed.flags.includeAlgorithm,
                includeDecisionMaking: parsed.flags.includeDecisionMaking,
                customNote: parsed.flags.includeHPI ? parsed.hpiText : '',
                assessmentNote: parsed.flags.includeAssessment ? parsed.assessmentText : '',
                selectedDdx: parsed.ddx.selected,
                customDdx: parsed.ddx.custom,
                physicalExamNote: parsed.flags.includePhysicalExam ? parsed.peText : '',
                planNote: parsed.flags.includePlan ? parsed.planText : '',
                history: parsed.history,
                signature: parsed.user ? formatSignature(parsed.user) : undefined,
            },
            algorithmOptions ?? [],
            cardStates,
            disposition?.type ?? '',
            disposition?.text ?? '',
            selectedSymptom,
        );

        // 7. If provider fields exist, rebuild with alternating signatures
        const hasProviderFields = !!(parsed.providerHpi || parsed.providerPe || parsed.providerAssessment || parsed.providerPlan || parsed.providerHistory);
        const providerSig = parsed.providerUser ? formatSignature(parsed.providerUser) : '';
        const medicSig = parsed.user ? formatSignature(parsed.user) : '';
        const sameAuthor = !!(medicSig && providerSig && medicSig === providerSig);
        const hasMixed = hasProviderFields && !sameAuthor;

        // Histories carry no header of their own; they ride the HPI block of whoever
        // last confirmed them — the provider's copy (m) supersedes the medic's (M).
        const medicSubjective = [result.sections.customNote, parsed.providerHistory ? '' : result.sections.history].filter(Boolean).join('\n');
        const providerSubjective = [parsed.providerHpi, formatHistory(parsed.providerHistory)].filter(Boolean).join('\n');
        let fullNote = result.fullNote;
        if (hasProviderFields && sameAuthor) {
            // Same person — merge content, single signature at bottom
            const parts: string[] = [];
            const addMerged = (header: string, medicText?: string, providerText?: string) => {
                const combined = [medicText, providerText].filter(Boolean).join('\n');
                if (!combined) return;
                if (parts.length > 0) parts.push('');
                parts.push(header);
                parts.push(combined);
            };
            if (result.sections.chiefComplaint) {
                parts.push(NOTE_HEADERS.chiefComplaint);
                parts.push(result.sections.chiefComplaint);
            }
            addMerged(NOTE_HEADERS.subjective, medicSubjective || undefined, providerSubjective || undefined);
            addMerged(NOTE_HEADERS.objective, result.sections.physicalExam, parsed.providerPe);
            if (result.sections.algorithm) { parts.push(''); parts.push(algorithmHeader(selectedSymptom)); parts.push(result.sections.algorithm); }
            if (result.sections.differentials) { parts.push(''); parts.push(NOTE_HEADERS.differentials); parts.push(result.sections.differentials); }
            if (result.sections.decisionMaking) { parts.push(''); parts.push(NOTE_HEADERS.decisionMaking); parts.push(result.sections.decisionMaking); }
            addMerged(NOTE_HEADERS.assessment, result.sections.assessment, parsed.providerAssessment);
            addMerged(NOTE_HEADERS.plan, result.sections.plan, parsed.providerPlan);
            if (medicSig) { parts.push(''); parts.push(medicSig); }
            fullNote = parts.join('\n').trim();
        } else if (hasMixed) {
            // Layout: [header, medicText, providerText, isMedicOnly]
            const layout: [string, string | undefined, string | undefined, boolean][] = [];
            if (result.sections.chiefComplaint) {
                layout.push([NOTE_HEADERS.chiefComplaint, result.sections.chiefComplaint, undefined, true]);
            }
            layout.push([NOTE_HEADERS.subjective, medicSubjective || undefined, providerSubjective || undefined, false]);
            layout.push([NOTE_HEADERS.objective, result.sections.physicalExam, parsed.providerPe, false]);
            // Algorithm, DDx + Decision Making are medic-only sections
            if (result.sections.algorithm) {
                layout.push([algorithmHeader(selectedSymptom), result.sections.algorithm, undefined, true]);
            }
            if (result.sections.differentials) {
                layout.push([NOTE_HEADERS.differentials, result.sections.differentials, undefined, true]);
            }
            if (result.sections.decisionMaking) {
                layout.push([NOTE_HEADERS.decisionMaking, result.sections.decisionMaking, undefined, true]);
            }
            layout.push([NOTE_HEADERS.assessment, result.sections.assessment, parsed.providerAssessment, false]);
            layout.push([NOTE_HEADERS.plan, result.sections.plan, parsed.providerPlan, false]);

            // Every block is signed by its author; provider amendments are disclosed
            const providerLine = providerSig || 'Unknown Provider';
            const medicLine = parsed.flags.amended
                ? `${medicSig || 'Unknown Medic'} (amended by ${providerLine})`
                : medicSig || 'Unknown Medic';
            const parts: string[] = [];
            layout.forEach(([header, medicText, providerText, isMedicOnly]) => {
                if (!medicText && !providerText) return;
                if (parts.length > 0) parts.push('');
                parts.push(header);
                if (medicText) {
                    parts.push(medicText);
                    parts.push(medicLine);
                }
                if (providerText && !isMedicOnly) {
                    parts.push(providerText);
                    parts.push(providerLine);
                }
            });

            fullNote = parts.join('\n').trim();
        }

        return {
            fullNote,
            parsed,
            symptomText: selectedSymptom?.text || parsed.symptomCode,
            symptomIcon: selectedSymptom?.icon || parsed.symptomCode,
            dispositionType: disposition?.type ?? '',
            dispositionText: disposition?.text ?? '',
            authorLabel: hasMixed ? `${authorLabel} / ${providerSig || 'Unknown Provider'}` : authorLabel,
            userId: parsed.userId,
            encodedText: barcodeString,
        };
    }, []);

    return { importFromBarcode };
};
