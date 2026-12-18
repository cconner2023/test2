import { describe, it, expect } from 'vitest';
import { assembleNote } from '../NoteFormatter';
import { NOTE_HEADERS } from '../noteHeaders';
import type { AlgorithmOptions } from '../../Types/AlgorithmTypes';
import type { CardState } from '../../Hooks/useAlgorithm';

const algorithm: AlgorithmOptions[] = [
    {
        text: 'Red Flags',
        type: 'rf',
        questionOptions: [{ text: 'Flag A' }, { text: 'Flag B' }],
        answerOptions: [],
    },
];

const cards: CardState[] = [
    { index: 0, isVisible: true, answer: null, selectedOptions: [0], count: 0 },
];

const SCREENED = 'SCREENED IAW MEDCOM PAM 40-7-21 ADTMC';
const FREE_TEXT = 'Likely viral URI.';

describe('assembleNote assessment order', () => {
    it('states the algorithm before the free text', () => {
        const { sections, fullNote } = assembleNote(
            { includeAlgorithm: true, includeDecisionMaking: false, assessmentNote: FREE_TEXT, selectedDdx: ['URI'], customNote: '' },
            algorithm, cards, '', '', { icon: '', text: 'Sore Throat' },
        );
        const section = sections.assessmentSection ?? '';
        const screened = section.indexOf(SCREENED);
        const flags = section.indexOf('Flag A - [YES]');
        const free = section.indexOf(FREE_TEXT);
        const ddx = section.indexOf(NOTE_HEADERS.differentials);
        expect(screened).toBe(0);
        expect(flags).toBeGreaterThan(screened);
        expect(free).toBeGreaterThan(flags);
        expect(ddx).toBeGreaterThan(free);
        expect(fullNote.indexOf(NOTE_HEADERS.assessment)).toBeLessThan(fullNote.indexOf(SCREENED));
    });

    it('states the screen line before the free text when the algorithm text is off', () => {
        const { sections } = assembleNote(
            { includeAlgorithm: false, includeDecisionMaking: false, assessmentNote: FREE_TEXT, customNote: '' },
            algorithm, cards, '', '',
        );
        const section = sections.assessmentSection ?? '';
        expect(section.indexOf(SCREENED)).toBe(0);
        expect(section.indexOf(FREE_TEXT)).toBeGreaterThan(0);
        expect(section).not.toContain('Flag A');
    });

    it('puts the free text first when no algorithm is present', () => {
        const { sections } = assembleNote(
            { includeAlgorithm: true, includeDecisionMaking: false, assessmentNote: FREE_TEXT, customNote: '' },
            [], [], '', '',
        );
        expect(sections.assessmentSection).toBe(FREE_TEXT);
    });
});
