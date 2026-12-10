import { useCallback } from 'react';
import type { AlgorithmOptions } from '../Types/AlgorithmTypes';
import type { CardState } from './useAlgorithm';
import { assembleNote } from '../Utilities/NoteFormatter';
import type { NoteHistory } from '../Utilities/noteHistory';

interface NoteCaptureOptions {
    includeAlgorithm: boolean;
    includeDecisionMaking?: boolean;
    assessmentNote?: string;
    selectedDdx?: string[];
    customDdx?: string[];
    customNote: string;
    chiefComplaint?: string;
    physicalExamNote?: string;
    planNote?: string;
    history?: NoteHistory;
    signature?: string;
}

interface NoteCaptureResult {
    sections: {
        algorithm?: string;
        differentials?: string;
        physicalExam?: string;
        plan?: string;
        customNote: string;
    };
    fullNote: string;
}

/** Wraps assembleNote to generate a structured note from the current algorithm state and user options. */
export const useNoteCapture = (
    algorithmOptions: AlgorithmOptions[],
    cardStates: CardState[]
) => {
    const generateNote = useCallback((
        options: NoteCaptureOptions,
        dispositionType: string,
        dispositionText: string,
        selectedSymptom?: { icon: string; text: string; },
    ): NoteCaptureResult => {
        return assembleNote(
            options,
            algorithmOptions,
            cardStates,
            dispositionType,
            dispositionText,
            selectedSymptom,
        );
    }, [algorithmOptions, cardStates]);

    return {
        generateNote
    };
};
