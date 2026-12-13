import { useState, useCallback, useMemo, useRef } from 'react';
import type { AlgorithmOptions, answerOptions, dispositionType } from '../Types/AlgorithmTypes';
import { applyRedFlagFloor } from '../Utilities/dispositionSeverity';

export interface CardState {
    index: number;
    isVisible: boolean;
    answer: answerOptions | null;
    selectedOptions: number[];
    count: number;
    screenerResponses?: number[];
    followUpResponse?: number;
    completedScreenerId?: string;
    actionStatus?: 'performed' | 'deferred-pending' | 'deferred-continue' | 'deferred-stop';
    pendingAfter?: number[];
}

const REFER_DISPOSITION: dispositionType = { type: 'OTHER', text: 'Refer to clinic' };

const resetCard = (card: CardState): CardState => ({
    ...card,
    isVisible: false,
    answer: null,
    selectedOptions: [],
    count: 0,
    screenerResponses: undefined,
    followUpResponse: undefined,
    completedScreenerId: undefined,
    actionStatus: undefined,
    pendingAfter: undefined,
});

const resetCardsAfter = (
    states: CardState[],
    afterIndex: number,
    algorithmOptions: AlgorithmOptions[],
): CardState[] =>
    states.map((c, idx) => {
        if (idx <= afterIndex || algorithmOptions[idx]?.type === 'rf') return c;
        return resetCard(c);
    });

const revealWithPause = (
    states: CardState[],
    next: number | number[] | null,
    algorithmOpts: AlgorithmOptions[],
): number[] => {
    if (next === null) return [];
    const indices = Array.isArray(next) ? [...next].sort((a, b) => a - b) : [next];

    for (let i = 0; i < indices.length; i++) {
        const idx = indices[i];
        if (idx >= 0 && idx < states.length) {
            const isAction = algorithmOpts[idx]?.type === 'action';
            const remaining = isAction ? indices.slice(i + 1) : undefined;
            states[idx] = {
                ...states[idx],
                isVisible: true,
                ...(isAction ? { pendingAfter: remaining } : {}),
            };
            if (isAction) return remaining!;
        }
    }

    return [];
};

export const useAlgorithm = (algorithmOptions: AlgorithmOptions[], initialCardStates?: CardState[], initialDisposition?: dispositionType | null) => {
    const initialCardIndex = useMemo(
        () => algorithmOptions.findIndex(card => card.type === 'initial'),
        [algorithmOptions],
    );

    const rfCardIndices = useMemo(
        () => algorithmOptions.reduce<number[]>((acc, card, i) => {
            if (card.type === 'rf') acc.push(i);
            return acc;
        }, []),
        [algorithmOptions],
    );

    const initializeCardStates = useCallback((): CardState[] => {
        return algorithmOptions.map((_, index) => ({
            index,
            isVisible: index <= initialCardIndex,
            answer: null,
            selectedOptions: [],
            count: 0
        }));
    }, [algorithmOptions, initialCardIndex]);

    const [cardStates, setCardStates] = useState<CardState[]>(() =>
        initialCardStates && initialCardStates.length > 0 ? initialCardStates : initializeCardStates()
    );
    const [currentDisposition, setCurrentDisposition] = useState<dispositionType | null>(
        initialDisposition !== undefined ? initialDisposition : null
    );
    const pendingRevealsRef = useRef<number[]>([]);

    const countTotalRFSelections = useCallback((
        states: CardState[],
        overrideIndex?: number,
        overrideCount?: number,
    ): number =>
        rfCardIndices.reduce((total, rfIdx) => {
            if (rfIdx === overrideIndex) return total + (overrideCount ?? 0);
            return total + (states[rfIdx]?.selectedOptions.length || 0);
        }, 0),
        [rfCardIndices]);

    const applyInitialCardSelection = useCallback((
        states: CardState[],
        targetIndex: number,
        hasAnySelection: boolean,
        prevAnswer: answerOptions | null,
    ): CardState[] => {
        const question = algorithmOptions[targetIndex];
        if (!question?.answerOptions?.[0]) return states;

        let newStates = states;

        if (hasAnySelection) {
            const yesAnswer = question.answerOptions[0];
            const answerChanged = prevAnswer?.text !== yesAnswer.text;
            newStates[targetIndex] = { ...newStates[targetIndex], answer: yesAnswer };
            setCurrentDisposition(yesAnswer.disposition?.[0] || null);

            if (answerChanged) {
                newStates = resetCardsAfter(newStates, targetIndex, algorithmOptions);
                pendingRevealsRef.current = revealWithPause(newStates, yesAnswer.next, algorithmOptions);
            }
        } else if (prevAnswer?.text === question.answerOptions[0]?.text) {
            newStates[targetIndex] = { ...newStates[targetIndex], answer: null };
            setCurrentDisposition(null);
            newStates = resetCardsAfter(newStates, targetIndex, algorithmOptions);
            pendingRevealsRef.current = [];
        }

        return newStates;
    }, [algorithmOptions]);

    const updateCardState = useCallback((
        currentStates: CardState[],
        cardIndex: number,
        newSelectedOptions: number[]
    ): CardState[] => {
        const question = algorithmOptions[cardIndex];
        const card = currentStates[cardIndex];
        if (!card || !question) return currentStates;

        const newCount = newSelectedOptions.length;
        let newCardStates = [...currentStates];

        newCardStates[cardIndex] = {
            ...card,
            selectedOptions: newSelectedOptions,
            count: newCount
        };

        if (question.type === 'rf') {
            const totalRFSelected = countTotalRFSelections(newCardStates, cardIndex, newCount);
            const hasAnyRFSelected = totalRFSelected > 0;
            const initialCard = newCardStates[initialCardIndex];
            const initialQuestion = algorithmOptions[initialCardIndex];

            if (initialCard && initialQuestion?.answerOptions?.[0]) {
                const prevAnswer = initialCard.answer;

                let newInitialSelected = [...newCardStates[initialCardIndex].selectedOptions];
                if (initialQuestion.questionOptions && initialQuestion.questionOptions.length > 0) {
                    const rfOptionIndex = initialQuestion.questionOptions.findIndex(
                        opt => opt.text.toLowerCase().includes('red flag')
                    );
                    if (rfOptionIndex !== -1) {
                        if (hasAnyRFSelected && !newInitialSelected.includes(rfOptionIndex)) {
                            newInitialSelected.push(rfOptionIndex);
                        } else if (!hasAnyRFSelected && newInitialSelected.includes(rfOptionIndex)) {
                            newInitialSelected = newInitialSelected.filter(i => i !== rfOptionIndex);
                        }
                    }
                }

                newCardStates[initialCardIndex] = {
                    ...newCardStates[initialCardIndex],
                    selectedOptions: newInitialSelected,
                    count: newInitialSelected.length
                };

                const hasAnySelection = hasAnyRFSelected || newInitialSelected.length > 0;
                newCardStates = applyInitialCardSelection(
                    newCardStates, initialCardIndex, hasAnySelection, prevAnswer,
                );
            }
        }
        else if (question.type === 'initial' && question.questionOptions && question.questionOptions.length > 0) {
            const totalRFSelected = countTotalRFSelections(newCardStates);
            const hasAnySelection = newCount + totalRFSelected > 0;

            newCardStates = applyInitialCardSelection(
                newCardStates, cardIndex, hasAnySelection, card.answer,
            );
        }
        else if ((question.type === 'choice' || question.type === 'count') && question.answerOptions) {
            const answerIndex = question.type === 'choice'
                ? (newCount > 0 ? 0 : 1)
                : (newCount >= 3 ? 0 : 1);

            const answer = question.answerOptions[answerIndex];
            newCardStates[cardIndex] = { ...newCardStates[cardIndex], answer };

            if (card.answer?.text !== answer.text) {
                newCardStates = resetCardsAfter(newCardStates, cardIndex, algorithmOptions);
                pendingRevealsRef.current = revealWithPause(newCardStates, answer.next, algorithmOptions);
            }

            setCurrentDisposition(answer.disposition?.[0] || null);
        }

        return newCardStates;
    }, [algorithmOptions, initialCardIndex, countTotalRFSelections, applyInitialCardSelection]);

    const handleQuestionOption = useCallback((cardIndex: number, optionIndex: number) => {
        setCardStates(prev => {
            const question = algorithmOptions[cardIndex];
            const card = prev[cardIndex];
            if (!card || !question) return prev;

            const newSelectedOptions = card.selectedOptions.includes(optionIndex)
                ? card.selectedOptions.filter(i => i !== optionIndex)
                : [...card.selectedOptions, optionIndex];

            return updateCardState(prev, cardIndex, newSelectedOptions);
        });
    }, [algorithmOptions, updateCardState]);

    const selectAllOrNone = (question: AlgorithmOptions, selectAll: boolean): [number[], number] => {
        if (!question.questionOptions?.length) return [[], 0];
        if (selectAll) {
            const all = question.questionOptions.map((_, i) => i);
            return [all, all.length];
        }
        return [[], 0];
    };

    const handleAnswerButtonClick = useCallback((
        currentStates: CardState[],
        cardIndex: number,
        answerIndex: number
    ): CardState[] => {
        const question = algorithmOptions[cardIndex];
        const card = currentStates[cardIndex];
        if (!card || !question || !question.answerOptions?.[answerIndex]) return currentStates;

        const answer = question.answerOptions[answerIndex];

        let newCardStates = [...currentStates];

        if (question.type === 'initial') {
            const isYesAnswer = answer.text === question.answerOptions[0].text;
            const [selectedOpts, count] = selectAllOrNone(question, isYesAnswer);
            newCardStates[cardIndex] = { ...card, answer, selectedOptions: selectedOpts, count };

            rfCardIndices.forEach(rfIndex => {
                const rfQuestion = algorithmOptions[rfIndex];
                if (rfQuestion) {
                    const [rfOpts, rfCount] = selectAllOrNone(rfQuestion, isYesAnswer);
                    newCardStates[rfIndex] = { ...newCardStates[rfIndex], selectedOptions: rfOpts, count: rfCount };
                }
            });
        } else {
            const [newSelectedOptions, newCount] = (question.questionOptions?.length)
                ? selectAllOrNone(question, answer.selectAll)
                : [card.selectedOptions, card.selectedOptions.length];

            newCardStates[cardIndex] = { ...card, answer, selectedOptions: newSelectedOptions, count: newCount };
        }

        newCardStates = resetCardsAfter(newCardStates, cardIndex, algorithmOptions);
        pendingRevealsRef.current = revealWithPause(newCardStates, answer.next, algorithmOptions);
        setCurrentDisposition(answer.disposition?.[0] || null);

        return newCardStates;
    }, [algorithmOptions, rfCardIndices]);

    const handleAnswer = useCallback((cardIndex: number, answerIndex: number) => {
        setCardStates(prev => handleAnswerButtonClick(prev, cardIndex, answerIndex));
    }, [handleAnswerButtonClick]);

    const getVisibleCards = useCallback(() => {
        return cardStates
            .filter(card => card.isVisible)
            .sort((a, b) => a.index - b.index);
    }, [cardStates]);

    const resetAlgorithm = useCallback(() => {
        pendingRevealsRef.current = [];
        setCardStates(initializeCardStates());
        setCurrentDisposition(null);
    }, [initializeCardStates]);

    const canGoBack = (() => {
        if (cardStates[initialCardIndex]?.answer !== null) return true;
        return cardStates.some((c, idx) =>
            idx > initialCardIndex &&
            algorithmOptions[idx]?.type !== 'rf' &&
            (c.answer !== null || c.actionStatus !== undefined)
        );
    })();

    const goBackOneCard = useCallback(() => {
        pendingRevealsRef.current = [];
        setCardStates(prev => {
            let lastAnsweredIndex = -1;
            for (let i = prev.length - 1; i >= 0; i--) {
                if (rfCardIndices.includes(i)) continue;
                if (prev[i].answer !== null || prev[i].actionStatus !== undefined) {
                    lastAnsweredIndex = i;
                    break;
                }
            }

            if (lastAnsweredIndex === -1) return prev;

            let newCardStates = [...prev];

            newCardStates[lastAnsweredIndex] = {
                ...newCardStates[lastAnsweredIndex],
                answer: null,
                selectedOptions: [],
                count: 0,
                actionStatus: undefined,
            };

            if (lastAnsweredIndex === initialCardIndex) {
                rfCardIndices.forEach(rfIndex => {
                    newCardStates[rfIndex] = {
                        ...newCardStates[rfIndex],
                        selectedOptions: [],
                        count: 0
                    };
                });
                newCardStates = resetCardsAfter(newCardStates, initialCardIndex, algorithmOptions);
                setCurrentDisposition(null);
            } else {
                newCardStates = resetCardsAfter(newCardStates, lastAnsweredIndex, algorithmOptions);

                let newDisposition: dispositionType | null = null;
                for (let i = lastAnsweredIndex - 1; i >= 0; i--) {
                    if (rfCardIndices.includes(i)) continue;
                    const cardAnswer = newCardStates[i].answer;
                    if (cardAnswer?.disposition?.[0]) {
                        newDisposition = cardAnswer.disposition[0];
                        break;
                    }
                }
                setCurrentDisposition(newDisposition);
            }

            return newCardStates;
        });
    }, [initialCardIndex, rfCardIndices, algorithmOptions]);

    const setScreenerResults = useCallback((
        cardIndex: number,
        screenerId: string,
        responses: number[],
        followUp?: number,
    ) => {
        const pending = pendingRevealsRef.current;
        setCardStates(prev => {
            const newStates = [...prev];
            if (cardIndex < 0 || cardIndex >= newStates.length) return prev;
            newStates[cardIndex] = {
                ...newStates[cardIndex],
                screenerResponses: responses,
                completedScreenerId: screenerId,
                followUpResponse: followUp,
            };
            pendingRevealsRef.current = revealWithPause(newStates, pending, algorithmOptions);
            return newStates;
        });
    }, [algorithmOptions]);

    const setActionStatus = useCallback((
        cardIndex: number,
        status: 'performed' | 'deferred-pending' | 'deferred-continue' | 'deferred-stop',
    ) => {
        setCardStates(prev => {
            if (cardIndex < 0 || cardIndex >= prev.length) return prev;
            let newStates = [...prev];
            const prevStatus = newStates[cardIndex].actionStatus;

            if (newStates[cardIndex].pendingAfter === undefined) {
                newStates[cardIndex] = { ...newStates[cardIndex], actionStatus: status };
                return newStates;
            }

            const chain = newStates[cardIndex].pendingAfter ?? [];

            if (prevStatus !== status) {
                newStates = resetCardsAfter(newStates, cardIndex, algorithmOptions);
            }

            newStates[cardIndex] = {
                ...newStates[cardIndex],
                actionStatus: status,
            };

            if (status === 'deferred-stop' || status === 'deferred-pending') {
                pendingRevealsRef.current = [];
                if (status === 'deferred-stop') {
                    setCurrentDisposition(REFER_DISPOSITION);
                } else {
                    let dispo: dispositionType | null = null;
                    for (let i = cardIndex - 1; i >= 0; i--) {
                        if (rfCardIndices.includes(i)) continue;
                        const a = newStates[i].answer;
                        if (a?.disposition?.[0]) { dispo = a.disposition[0]; break; }
                    }
                    setCurrentDisposition(dispo);
                }
            } else {
                pendingRevealsRef.current = revealWithPause(newStates, chain, algorithmOptions);
                let dispo: dispositionType | null = null;
                for (let i = cardIndex - 1; i >= 0; i--) {
                    if (rfCardIndices.includes(i)) continue;
                    const a = newStates[i].answer;
                    if (a?.disposition?.[0]) { dispo = a.disposition[0]; break; }
                }
                setCurrentDisposition(dispo);
            }
            return newStates;
        });
    }, [algorithmOptions, rfCardIndices]);

    const anyRedFlagSelected = rfCardIndices.some(
        i => (cardStates[i]?.selectedOptions.length ?? 0) > 0,
    );
    const effectiveDisposition = applyRedFlagFloor(
        algorithmOptions, initialCardIndex, anyRedFlagSelected, currentDisposition,
    );

    return {
        cardStates,
        currentDisposition: effectiveDisposition,
        handleQuestionOption,
        handleAnswer,
        getVisibleCards,
        resetAlgorithm,
        canGoBack,
        goBackOneCard,
        setScreenerResults,
        setActionStatus,
    };
};