import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes';
import type { CardState } from '../Hooks/useAlgorithm';

export function availableDdxFor(
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[],
    disposition: dispositionType | null,
): string[] {
    if (!disposition) return [];
    const ddxSet = new Set<string>();
    for (let i = cardStates.length - 1; i >= 0; i--) {
        const card = cardStates[i];
        const algoCard = algorithmOptions[i];
        if (!card || !algoCard || !card.isVisible) continue;
        const selectedAnswer = algoCard.answerOptions.find(a => a.text === card.answer?.text);
        const selectAllAnswer = card.selectedOptions?.length > 0
            ? algoCard.answerOptions.find(a => a.selectAll)
            : null;
        const answerToCheck = selectedAnswer || selectAllAnswer;
        if (answerToCheck?.disposition?.some(d => d.type === disposition.type && d.text === disposition.text)) {
            for (const dm of answerToCheck.decisionMaking || []) {
                if (dm.ddx) dm.ddx.forEach(d => ddxSet.add(d));
            }
        }
    }
    return Array.from(ddxSet);
}
