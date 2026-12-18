
import type { AlgorithmOptions, ScreenerConfig, decisionMakingType } from '../Types/AlgorithmTypes';
import type { CardState } from '../Hooks/useAlgorithm';
import type { UserTypes } from '../Data/User';
import { screenerRegistry, getScreenerMaxScore, getScreenerScore, isQuestionScored, isScreenerGateOpen } from '../Data/SpecTesting';
import { bitmaskToIndices } from './textCodec';
import { formatHistory, type NoteHistory } from './noteHistory';
import { NOTE_HEADERS, algorithmHeader } from './noteHeaders';

export function formatAlgorithmContent(
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[],
): string {
    const sections: string[] = [];

    algorithmOptions.forEach((card, index) => {
        const state = cardStates[index];
        if (!state || !state.isVisible) return;

        const cardLines: string[] = [card.text];

        if (card.type === 'rf') {
            if (card.questionOptions && card.questionOptions.length > 0) {
                const flags: string[] = [];
                card.questionOptions.forEach((option, optionIndex) => {
                    const flagText = option.text?.trim();
                    if (flagText) {
                        const isSelected = state.selectedOptions.includes(optionIndex);
                        flags.push(`  • ${flagText} - [${isSelected ? 'YES' : 'NO'}]`);
                    }
                });
                if (flags.length > 0) {
                    sections.push(`Red Flags:\n${flags.join('\n')}`);
                }
                return;
            }
        }

        if (card.type === 'action' && card.screenerConfig && state.screenerResponses) {
            const completedId = state.completedScreenerId || card.screenerConfig.id;
            const activeScreener: ScreenerConfig = screenerRegistry[completedId] || card.screenerConfig;
            const responses = state.screenerResponses;
            const gate = activeScreener.gate;
            const gateClosed = gate && !isScreenerGateOpen(activeScreener, responses);

            const screenerLines: string[] = [];
            if (gateClosed) {
                screenerLines.push(`${activeScreener.title} — ${gate.negativeMessage}`);
            } else {
                const totalScore = getScreenerScore(activeScreener, responses);
                const maxScore = getScreenerMaxScore(activeScreener);
                const interp = activeScreener.interpretations.find(
                    i => totalScore >= i.minScore && totalScore <= i.maxScore,
                )?.label ?? '';
                screenerLines.push(`${activeScreener.title} (Score: ${totalScore}/${maxScore} - ${interp}):`);
            }

            activeScreener.questions.forEach((q, i) => {
                if (gateClosed && gate && i >= gate.gatedFromIndex) return;

                const val = responses[i] ?? 0;

                if (q.type === 'info') return;

                if (q.type === 'check' && q.options) {
                    const checkedIndices = bitmaskToIndices(val);
                    const checked = q.options.filter((_, optIdx) => checkedIndices.includes(optIdx));
                    if (checked.length > 0) {
                        screenerLines.push(`  ${q.text}`);
                        checked.forEach(item => screenerLines.push(`    • ${item}`));
                    } else {
                        screenerLines.push(`  ${q.text} None`);
                    }
                    return;
                }

                const qScale = activeScreener.questions[i]?.scaleOptions ?? activeScreener.scaleOptions;
                const label = qScale.find(o => o.value === val)?.label ?? String(val);
                const scoredTag = isQuestionScored(q) ? '' : ' (not scored)';
                screenerLines.push(`  ${i + 1}. ${q.text} - [${label} (${val})]${scoredTag}`);
            });

            if (card.screenerConfig.followUp && state.followUpResponse !== undefined && state.followUpResponse !== null) {
                const fuLabel = card.screenerConfig.followUp.options[state.followUpResponse] ?? '';
                screenerLines.push(`  Functional Difficulty: ${fuLabel}`);
            }

            sections.push(screenerLines.join('\n'));
            return;
        }

        if (card.type === 'action' && state.actionStatus && state.actionStatus !== 'deferred-pending') {
            const statusText = state.actionStatus === 'performed'
                ? '[PERFORMED]'
                : state.actionStatus === 'deferred-stop'
                    ? '[DEFERRED/NOT INDICATED — ALGORITHM STOPPED, REFER TO CLINIC]'
                    : '[DEFERRED/NOT INDICATED]';
            const actionLines: string[] = [`${card.text} ${statusText}`];
            if (card.questionOptions && card.questionOptions.length > 0) {
                card.questionOptions.forEach((option) => {
                    const optionText = option.text?.trim();
                    if (optionText) {
                        actionLines.push(`  • ${optionText}`);
                    }
                });
            }
            sections.push(actionLines.join('\n'));
            return;
        }

        if (card.questionOptions && card.questionOptions.length > 0) {
            card.questionOptions.forEach((option, optionIndex) => {
                const optionText = option.text?.trim();
                if (optionText) {
                    const isSelected = state.selectedOptions.includes(optionIndex);
                    cardLines.push(`  • ${optionText} - [${isSelected ? 'YES' : 'NO'}]`);
                }
            });
        }

        if (state.answer) {
            cardLines.push(`Answer: ${state.answer.text}`);
            if (state.answer.disposition && state.answer.disposition.length > 0) {
                const dispositionText = state.answer.disposition
                    .map(d => {
                        const base = `${d.type}: ${d.text}`;
                        return d.modifier ? `${base} (${d.modifier})` : base;
                    })
                    .join('; ');
                cardLines.push(`Disposition: ${dispositionText}`);
            }
        }

        if (cardLines.length > 1) {
            sections.push(cardLines.join('\n'));
        }
    });

    return sections.join('\n');
}

export function findTriggeringDecisionMaking(
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[],
    dispositionType: string,
    dispositionText: string,
): decisionMakingType[] {
    if (dispositionType === 'OTHER' && dispositionText === 'Refer to clinic') {
        for (let i = cardStates.length - 1; i >= 0; i--) {
            if (cardStates[i]?.actionStatus !== 'deferred-stop') continue;
            const nextAnswer = algorithmOptions[i + 1]?.answerOptions?.[0];
            return nextAnswer?.decisionMaking || [];
        }
        return [];
    }

    for (let i = cardStates.length - 1; i >= 0; i--) {
        const card = cardStates[i];
        const algorithmCard = algorithmOptions[i];

        if (!card || !algorithmCard || !card.isVisible) continue;

        const selectedAnswer = algorithmCard.answerOptions.find(
            answer => answer.text === card.answer?.text
        );

        const selectAllAnswer = (card.selectedOptions && card.selectedOptions.length > 0)
            ? algorithmCard.answerOptions.find(answer => answer.selectAll)
            : null;

        const answerToCheck = selectedAnswer || selectAllAnswer;

        if (answerToCheck?.disposition?.some(d =>
            d.type === dispositionType && d.text === dispositionText
        )) {
            return answerToCheck.decisionMaking || [];
        }
    }

    return [];
}

function formatDecisionMakingItems(items: decisionMakingType[]): string {
    const sections: string[] = [];

    items.forEach(item => {
        const itemLines: string[] = [];

        if (item.text) {
            itemLines.push(item.text);
        }
        if (item.ancillaryFind && item.ancillaryFind.length > 0) {
            const ancillaryLabels: Record<string, string> = {
                'lab': 'Lab',
                'refer': 'Referral',
                'med': 'Other Medication',
                'rad': 'Imaging',
                'protocol': 'Other Protocol',
            };
            const grouped = item.ancillaryFind.reduce((acc, anc) => {
                const type = anc.type || 'other';
                if (!acc[type]) acc[type] = [];
                acc[type].push(anc);
                return acc;
            }, {} as Record<string, typeof item.ancillaryFind>);
            Object.entries(grouped).forEach(([type, items]) => {
                const label = ancillaryLabels[type] || type || 'Ancillary';
                const texts = items.map(anc => anc.modifier).filter(Boolean);
                if (texts.length > 0) {
                    itemLines.push(`${label}: ${texts.join(', ')}`);
                }
            });
        }
        if (item.specLim && item.specLim.length > 0) {
            itemLines.push('Limitations if clinically indicated:');
            item.specLim.forEach(lim => itemLines.push(`  • ${lim}`));
        }
        if (item.assocMcp) {
            const mcpLines: string[] = [];
            if (item.assocMcp.text) mcpLines.push(item.assocMcp.text);
            if (item.assocMcp.specLim && item.assocMcp.specLim.length > 0) {
                mcpLines.push('Limitations if clinically indicated:');
                item.assocMcp.specLim.forEach(lim => mcpLines.push(`  • ${lim}`));
            }
            if (mcpLines.length > 0) {
                itemLines.push('Associated MCP:');
                mcpLines.forEach(line => itemLines.push(`  ${line}`));
            }
        }

        if (itemLines.length > 0) {
            sections.push(itemLines.join('\n'));
        }
    });

    return sections.join('\n\n');
}

export function formatDecisionMakingContent(
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[],
    dispositionType: string,
    dispositionText: string,
): string {
    const items = findTriggeringDecisionMaking(algorithmOptions, cardStates, dispositionType, dispositionText);
    if (items.length === 0) return '';
    return formatDecisionMakingItems(items);
}

export function formatSignature(profile: UserTypes): string {
    if (!profile.lastName) return '';
    const parts = [
        profile.lastName,
        profile.firstName ?? '',
        profile.middleInitial ?? '',
    ].filter(Boolean).join(' ');
    const suffix = [
        profile.credential,
        profile.rank,
        profile.component,
    ].filter(Boolean).join(', ');
    return suffix ? `Signed: ${parts} ${suffix}` : `Signed: ${parts}`;
}

export interface NoteAssemblyOptions {
    includeAlgorithm: boolean;
    includeDecisionMaking?: boolean;
    assessmentNote?: string;
    algorithmAmendedBy?: string;
    selectedDdx?: string[];
    customDdx?: string[];
    customNote: string;
    chiefComplaint?: string;
    physicalExamNote?: string;
    planNote?: string;
    history?: NoteHistory;
    signature?: string;
}

export interface AssembledNote {
    sections: {
        chiefComplaint?: string;
        algorithm?: string;
        assessment?: string;
        differentials?: string;
        decisionMaking?: string;
        assessmentSection?: string;
        physicalExam?: string;
        plan?: string;
        history?: string;
        customNote: string;
    };
    fullNote: string;
}

export function assembleNote(
    options: NoteAssemblyOptions,
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[],
    dispositionType: string,
    dispositionText: string,
    selectedSymptom?: { icon: string; text: string },
): AssembledNote {
    const fullNoteParts: string[] = [];
    const customNote = options.customNote.trim();

    const chiefComplaint = options.chiefComplaint?.trim() || selectedSymptom?.text?.trim();
    if (chiefComplaint) {
        fullNoteParts.push(NOTE_HEADERS.chiefComplaint);
        fullNoteParts.push(chiefComplaint);
    }

    const history = formatHistory(options.history);
    if (customNote || history) {
        fullNoteParts.push(NOTE_HEADERS.subjective);
        if (customNote) fullNoteParts.push(customNote);
        if (history) fullNoteParts.push(history);
    }

    const physicalExamNote = options.physicalExamNote?.trim();
    if (physicalExamNote) {
        fullNoteParts.push(NOTE_HEADERS.objective);
        fullNoteParts.push(physicalExamNote);
    }

    let algorithmContent: string | undefined;
    const assessmentParts: string[] = [];

    const assessmentNote = options.assessmentNote?.trim();

    if (algorithmOptions.length > 0) {
        assessmentParts.push('SCREENED IAW MEDCOM PAM 40-7-21 ADTMC');
    }

    if (options.includeAlgorithm) {
        algorithmContent = formatAlgorithmContent(algorithmOptions, cardStates);
        if (algorithmContent.trim()) {
            const amendedBy = options.algorithmAmendedBy?.trim();
            if (amendedBy) algorithmContent = `Amended by: ${amendedBy}\n${algorithmContent}`;
            assessmentParts.push(algorithmHeader(selectedSymptom));
            assessmentParts.push(algorithmContent);
        }
    }

    if (assessmentNote) {
        assessmentParts.push(assessmentNote);
    }

    const allDdx = [
        ...(options.selectedDdx ?? []),
        ...(options.customDdx ?? []),
    ];
    let differentialsContent: string | undefined;

    if (allDdx.length > 0) {
        const numberedList = allDdx
            .map((dx, i) => `  ${i + 1}. ${dx}`)
            .join('\n');
        differentialsContent = numberedList;
        assessmentParts.push(NOTE_HEADERS.differentials);
        assessmentParts.push(numberedList);
    }

    let decisionMakingContent: string | undefined;
    if (options.includeDecisionMaking ?? true) {
        const dmContent = formatDecisionMakingContent(
            algorithmOptions, cardStates, dispositionType, dispositionText,
        );
        if (dmContent.trim()) {
            decisionMakingContent = dmContent;
            assessmentParts.push(NOTE_HEADERS.decisionMaking);
            assessmentParts.push(dmContent);
        }
    }

    if (assessmentParts.length > 0) {
        fullNoteParts.push(NOTE_HEADERS.assessment);
        fullNoteParts.push(...assessmentParts);
    }

    const planNote = options.planNote?.trim();
    if (planNote) {
        fullNoteParts.push(NOTE_HEADERS.plan);
        fullNoteParts.push(planNote);
    }

    if (options.signature) {
        fullNoteParts.push(options.signature);
    }

    return {
        sections: {
            chiefComplaint: chiefComplaint || undefined,
            algorithm: algorithmContent,
            assessment: assessmentNote || undefined,
            differentials: differentialsContent,
            decisionMaking: decisionMakingContent,
            assessmentSection: assessmentParts.length > 0 ? assessmentParts.join('\n') : undefined,
            physicalExam: physicalExamNote || undefined,
            plan: planNote || undefined,
            history: history || undefined,
            customNote,
        },
        fullNote: fullNoteParts.join('\n').trim(),
    };
}
