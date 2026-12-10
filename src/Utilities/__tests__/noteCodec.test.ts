
import { describe, it, expect } from 'vitest';
import {
    compressText,
    decompressText,
    bitmaskToIndices,
    decodePECompact,
    encodeNoteState,
    encodeProviderNote,
    encodeProviderBundle,
    amendMedicBarcode,
    parseNoteEncoding,
    encodedContentEquals,
    reconstructCardStates,
    findAlgorithmByCode,
    findSymptomByCode,
} from '../NoteCodec';
import { encodePEState } from '../peCodec';
import type { PEState } from '../../Types/PETypes';
import type { NoteEncodeOptions } from '../NoteCodec';
import type { AlgorithmOptions } from '../../Types/AlgorithmTypes';
import type { CardState } from '../../Hooks/useAlgorithm';

const mockAlgorithm: AlgorithmOptions[] = [
    {
        text: 'Red Flags',
        type: 'rf',
        questionOptions: [
            { text: 'Flag A' },
            { text: 'Flag B' },
            { text: 'Flag C' },
        ],
        answerOptions: [],
    },
    {
        text: 'Are red flags present?',
        type: 'initial',
        questionOptions: [],
        answerOptions: [
            {
                text: 'Yes',
                disposition: [{ type: 'CAT I', text: 'Provider Now' }],
                next: null,
                selectAll: true,
            },
            {
                text: 'No',
                disposition: [],
                next: 2,
                selectAll: false,
            },
        ],
    },
    {
        text: 'Do any of the following apply?',
        type: 'choice',
        questionOptions: [
            { text: 'Symptom X' },
            { text: 'Symptom Y' },
        ],
        answerOptions: [
            {
                text: 'Yes',
                disposition: [{ type: 'CAT II', text: 'AEM Now' }],
                next: null,
                selectAll: true,
            },
            {
                text: 'No',
                disposition: [{ type: 'CAT III', text: 'Treatment Protocol and RTD' }],
                next: null,
                selectAll: false,
            },
        ],
    },
];

function buildCardStates(overrides?: Partial<Record<number, Partial<CardState>>>): CardState[] {
    const states: CardState[] = mockAlgorithm.map((_, index) => ({
        index,
        isVisible: index <= 1,
        answer: null,
        selectedOptions: [],
        count: 0,
    }));
    if (overrides) {
        for (const [idx, patch] of Object.entries(overrides)) {
            Object.assign(states[Number(idx)], patch);
        }
    }
    return states;
}

describe('Text Codec', () => {
    it('compressText -> decompressText returns original text', () => {
        const original = 'Patient presents with sore throat, mild fever, and cough for 3 days.';
        const compressed = compressText(original);
        const decompressed = decompressText(compressed);
        expect(decompressed).toBe(original);
    });

    it('compressText -> decompressText handles short strings', () => {
        const original = 'OK';
        const compressed = compressText(original);
        const decompressed = decompressText(compressed);
        expect(decompressed).toBe(original);
    });

    it('compressText -> decompressText handles empty string', () => {
        const original = '';
        const compressed = compressText(original);
        const decompressed = decompressText(compressed);
        expect(decompressed).toBe(original);
    });

    it('compressText -> decompressText handles unicode and special characters', () => {
        const original = 'Temperature: 101.3°F — patient reports "sharp" pain';
        const compressed = compressText(original);
        const decompressed = decompressText(compressed);
        expect(decompressed).toBe(original);
    });

    it('decompressText returns empty string for unprefixed or malformed input', () => {
        expect(decompressText(btoa('Simple text note'))).toBe('');
        expect(decompressText('!not-deflate')).toBe('');
    });

    it('bitmaskToIndices returns set bit positions', () => {
        expect(bitmaskToIndices(0b10010101)).toEqual([0, 2, 4, 7]);
        expect(bitmaskToIndices(32)).toEqual([5]);
        expect(bitmaskToIndices(0)).toEqual([]);
        expect(bitmaskToIndices(0xFF)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });
});

describe('Note Encoding round-trips', () => {
    const symptomCode = 'A1';

    it('encodeNoteState -> parseNoteEncoding preserves symptom code', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.symptomCode).toBe(symptomCode);
    });

    it('encodeNoteState -> parseNoteEncoding preserves RF selections', () => {
        const states = buildCardStates({
            0: { selectedOptions: [0, 2], count: 2 },
        });
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.rfSelections).toEqual([0, 2]);
    });

    it('encodeNoteState -> parseNoteEncoding preserves card entries', () => {
        const yesAnswer = mockAlgorithm[2].answerOptions[0];
        const states = buildCardStates({
            2: {
                isVisible: true,
                selectedOptions: [0, 1],
                count: 2,
                answer: yesAnswer,
            },
        });
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: true,
            customNote: '',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.cardEntries.length).toBeGreaterThanOrEqual(1);

        const card2Entry = parsed!.cardEntries.find(e => e.index === 2);
        expect(card2Entry).toBeDefined();
        expect(card2Entry!.selections).toEqual([0, 1]);
        expect(card2Entry!.answerIndex).toBe(0);
    });

    it('encodeNoteState -> parseNoteEncoding preserves HPI text', () => {
        const states = buildCardStates();
        const hpiText = 'Patient reports 3-day history of sore throat with associated fever.';
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: true,
            customNote: hpiText,
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.hpiText).toBe(hpiText);
    });

    it('encodeNoteState -> parseNoteEncoding preserves flags', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            selectedDdx: ['Tension headache'],
            customNote: 'Some note',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.flags.includeAlgorithm).toBe(true);
        expect(parsed!.flags.includeDecisionMaking).toBe(true);
        expect(parsed!.flags.includeHPI).toBe(true);
    });

    it('encodeNoteState -> parseNoteEncoding round-trips DDx, including delimiter characters', () => {
        const states = buildCardStates();
        const custom = ['Strain | sprain', 'Hip~knee^ankle', 'Pt says "worst ever"'];
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            selectedDdx: ['Tension headache', 'Migraine'],
            customDdx: custom,
            customNote: 'HPI text',
            planNote: 'Plan text',
        };

        const parsed = parseNoteEncoding(encodeNoteState(mockAlgorithm, states, opts, symptomCode));

        expect(parsed!.ddx.selected).toEqual(['Tension headache', 'Migraine']);
        expect(parsed!.ddx.custom).toEqual(custom);
        expect(parsed!.hpiText).toBe('HPI text');
        expect(parsed!.planText).toBe('Plan text');
    });

    it('omits the DDx segment when DDx is empty', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = { includeAlgorithm: true, selectedDdx: [], customDdx: ['  '], customNote: '' };
        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        expect(encoded.split('|').some(p => p.startsWith('D'))).toBe(false);
        const parsed = parseNoteEncoding(encoded);
        expect(parsed!.ddx).toEqual({ selected: [], custom: [] });
    });

    it('carries a medic chief complaint that differs from the symptom text', () => {
        const states = buildCardStates();
        const defaultCc = findSymptomByCode(symptomCode)!.symptom.text!;
        const opts: NoteEncodeOptions = { includeAlgorithm: true, customNote: '', chiefComplaint: 'Woke with jaw pain' };
        const encoded = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        expect(parseNoteEncoding(encoded)!.ccText).toBe('Woke with jaw pain');

        const same = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: '', chiefComplaint: defaultCc }, symptomCode);
        expect(same.split('|').some(p => p.startsWith('C'))).toBe(false);
        expect(parseNoteEncoding(same)!.ccText).toBeUndefined();
    });

    it('amendMedicBarcode rewrites the medic chief complaint and clears it back to default', () => {
        const states = buildCardStates();
        const medic = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: 'HPI' }, symptomCode);
        const amended = amendMedicBarcode(medic, { cc: 'Jaw pain' });
        expect(parseNoteEncoding(amended)!.ccText).toBe('Jaw pain');
        expect(parseNoteEncoding(amended)!.flags.includeHPI).toBe(true);
        const cleared = amendMedicBarcode(amended, { cc: '' });
        expect(parseNoteEncoding(cleared)!.ccText).toBeUndefined();
        expect(parseNoteEncoding(cleared)!.hpiText).toBe('HPI');
    });

    it('amendMedicBarcode rewrites medic free text and keeps the provider layer', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = { includeAlgorithm: true, selectedDdx: ['Migraine'], customNote: 'HPI typo', planNote: 'Plan text' };
        const medic = encodeNoteState(mockAlgorithm, states, opts, symptomCode);
        const bundle = encodeProviderBundle(medic, { hpiNote: 'Provider HPI', peNote: '', assessmentNote: '', planNote: '' });

        const amended = amendMedicBarcode(bundle, { hpi: 'HPI fixed', plan: '', assessment: 'Narrative' });
        const parsed = parseNoteEncoding(amended)!;

        expect(parsed.hpiText).toBe('HPI fixed');
        expect(parsed.planText).toBe('');
        expect(parsed.assessmentText).toBe('Narrative');
        expect(parsed.flags.includeHPI).toBe(true);
        expect(parsed.flags.includePlan).toBe(false);
        expect(parsed.flags.includeAssessment).toBe(true);
        expect(parsed.flags.includeAlgorithm).toBe(true);
        expect(parsed.flags.amended).toBe(true);
        expect(parsed.ddx.selected).toEqual(['Migraine']);
        expect(parsed.providerHpi).toBe('Provider HPI');
        expect(parsed.cardEntries).toEqual(parseNoteEncoding(medic)!.cardEntries);
    });

    it('amendMedicBarcode is a no-op when the edit encodes identically', () => {
        const states = buildCardStates();
        const medic = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: 'Same' }, symptomCode);
        expect(amendMedicBarcode(medic, { hpi: 'Same' })).toBe(medic);
        expect(parseNoteEncoding(amendMedicBarcode(medic, { hpi: 'Changed' }))!.flags.amended).toBe(true);
    });

    it('reconstructed card states re-encode to the same algorithm segment', () => {
        const states = buildCardStates({
            0: { selectedOptions: [0, 2], count: 2 },
            1: { answer: mockAlgorithm[1].answerOptions[1], isVisible: true },
            2: { isVisible: true, selectedOptions: [1], count: 1, answer: mockAlgorithm[2].answerOptions[0] },
        });
        const medic = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: '' }, symptomCode);
        const parsed = parseNoteEncoding(medic)!;
        const { cardStates } = reconstructCardStates(mockAlgorithm, parsed);
        const reEmitted = amendMedicBarcode(medic, {
            algorithm: { symptomCode, algorithmOptions: mockAlgorithm, cardStates },
        });
        expect(reEmitted).toBe(medic);
    });

    it('amendMedicBarcode re-walks the algorithm and stamps the amender', () => {
        const states = buildCardStates({
            1: { answer: mockAlgorithm[1].answerOptions[1], isVisible: true },
            2: { isVisible: true, selectedOptions: [0], count: 1, answer: mockAlgorithm[2].answerOptions[0] },
        });
        const medic = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: 'HPI' }, symptomCode);

        const rewalked = buildCardStates({
            1: { answer: mockAlgorithm[1].answerOptions[1], isVisible: true },
            2: { isVisible: true, selectedOptions: [], count: 0, answer: mockAlgorithm[2].answerOptions[1] },
        });
        const amended = amendMedicBarcode(medic, {
            algorithm: { symptomCode, algorithmOptions: mockAlgorithm, cardStates: rewalked },
            amendedBy: 'CPT Smith',
        });
        const parsed = parseNoteEncoding(amended)!;

        expect(parsed.flags.algorithmAmended).toBe(true);
        expect(parsed.flags.amended).toBe(true);
        expect(parsed.flags.includeAlgorithm).toBe(true);
        expect(parsed.amendedBy).toBe('CPT Smith');
        expect(parsed.hpiText).toBe('HPI');
        expect(parsed.symptomCode).toBe(symptomCode);
        const walk = reconstructCardStates(mockAlgorithm, parsed);
        expect(walk.disposition).toEqual({ type: 'CAT III', text: 'Treatment Protocol and RTD' });
    });

    it('amendMedicBarcode swaps the algorithm, re-scoping the exam and keeping the rest', () => {
        const states = buildCardStates();
        const peText = 'Vital Signs:\n  HR: 72 bpm\n\nGEN: Appears stated age, well-developed, well-nourished, no acute distress.';
        const medic = encodeNoteState(mockAlgorithm, states, {
            includeAlgorithm: true, customNote: 'HPI', planNote: 'Plan', selectedDdx: ['Migraine'], physicalExamNote: peText,
        }, 'A1');

        const amended = amendMedicBarcode(medic, {
            algorithm: { symptomCode: 'B1', algorithmOptions: [], cardStates: [] },
            amendedBy: 'CPT Smith',
        });
        const parsed = parseNoteEncoding(amended)!;

        expect(parsed.symptomCode).toBe('B1');
        expect(parsed.flags.algorithmAmended).toBe(true);
        expect(parsed.hpiText).toBe('HPI');
        expect(parsed.planText).toBe('Plan');
        expect(parsed.ddx.selected).toEqual(['Migraine']);
        expect(parsed.peText).toContain('HR: 72 bpm');
    });

    it('amendMedicBarcode rewrites the differential list', () => {
        const states = buildCardStates();
        const medic = encodeNoteState(mockAlgorithm, states, { includeAlgorithm: true, customNote: '', selectedDdx: ['Migraine'] }, symptomCode);
        const amended = amendMedicBarcode(medic, { ddx: { selected: ['Tension headache'], custom: ['Caffeine withdrawal'] } });
        const parsed = parseNoteEncoding(amended)!;
        expect(parsed.ddx).toEqual({ selected: ['Tension headache'], custom: ['Caffeine withdrawal'] });
        expect(parsed.flags.amended).toBe(true);
        expect(parsed.flags.algorithmAmended).toBe(false);
    });

    it('amendMedicBarcode leaves a provider-only note alone when handed an algorithm', () => {
        const prv = encodeProviderNote({ hpiNote: 'Provider HPI', peNote: '', assessmentNote: '', planNote: '' });
        expect(amendMedicBarcode(prv, { algorithm: { symptomCode: 'A1', algorithmOptions: mockAlgorithm, cardStates: buildCardStates() } })).toBe(prv);
    });

    it('round-trips decision making toggled off', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = { includeAlgorithm: true, includeDecisionMaking: false, customNote: '' };
        const parsed = parseNoteEncoding(encodeNoteState(mockAlgorithm, states, opts, symptomCode));
        expect(parsed!.flags.includeDecisionMaking).toBe(false);
    });

    it('encodeNoteState -> parseNoteEncoding preserves PE text via v4 encoding', () => {
        const peCode = 'A-1';
        const states = buildCardStates();
        const peText = 'Vital Signs:\n  HR: 72 bpm\n  RR: 16 /min\n\nGEN: Appears stated age, well-developed, well-nourished, no acute distress.';
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
            physicalExamNote: peText,
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, peCode);
        const parsed = parseNoteEncoding(encoded);

        expect(parsed).not.toBeNull();
        expect(parsed!.peText).toContain('Vital Signs');
        expect(parsed!.peText).toContain('72');
        expect(parsed!.peText).toContain('GEN');
    });

    it('encodedContentEquals ignores I/i segments', () => {
        const states = buildCardStates();
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
        };

        const encoded1 = encodeNoteState(mockAlgorithm, states, opts, symptomCode);

        const parts = encoded1.split('|');
        const withExtra = [...parts, 'I550e8400e29b41d4a716446655440000'].join('|');

        expect(encodedContentEquals(encoded1, withExtra)).toBe(true);
    });

    it('encodedContentEquals detects different content', () => {
        const states1 = buildCardStates();
        const states2 = buildCardStates({ 0: { selectedOptions: [1], count: 1 } });
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
        };

        const encoded1 = encodeNoteState(mockAlgorithm, states1, opts, symptomCode);
        const encoded2 = encodeNoteState(mockAlgorithm, states2, opts, symptomCode);

        expect(encodedContentEquals(encoded1, encoded2)).toBe(false);
    });
});

function makePEState(overrides: Partial<PEState> = {}): PEState {
    return {
        categoryLetter: 'A',
        laterality: 'right',
        spineRegion: 'lumbar',
        vitals: {},
        items: {},
        additional: '',
        mode: 'focused',
        ...overrides,
    };
}

describe('PE Codec', () => {
    it('encodePEState -> decodePECompact round-trip preserves vital signs', () => {
        const symptomCode = 'A-1';
        const state = makePEState({
            vitals: { hr: '80', rr: '18', bpSys: '120', bpDia: '80', temp: '98.6' },
        });

        const compact = encodePEState(state, symptomCode);
        const decoded = decodePECompact(compact, symptomCode);

        expect(decoded).toContain('HR: 80 bpm');
        expect(decoded).toContain('RR: 18 /min');
        expect(decoded).toContain('BP: 120/80 mmHg');
        expect(decoded).toContain('98.6');
    });

    it('encodePEState -> decodePECompact preserves normal exam findings', () => {
        const symptomCode = 'A-1';
        const state = makePEState({
            items: {
                gen: { status: 'normal', findings: '', selectedNormals: ['appearsStatedAge', 'wnwd', 'noAcuteDistress'], selectedAbnormals: [] },
                head: { status: 'normal', findings: '', selectedNormals: ['normocephalicAtraumatic'], selectedAbnormals: [] },
            },
        });

        const compact = encodePEState(state, symptomCode);
        const decoded = decodePECompact(compact, symptomCode);

        expect(decoded).toContain('GENERAL:');
        expect(decoded).toContain('Appears stated age');
        expect(decoded).toContain('HEAD');
        expect(decoded).toContain('NCAT');
    });

    it('encodePEState -> decodePECompact preserves abnormal findings', () => {
        const symptomCode = 'A-1';
        const state = makePEState({
            items: {
                ears: { status: 'abnormal', findings: '', selectedNormals: [], selectedAbnormals: ['tmErythema', 'tmBulging'] },
            },
        });

        const compact = encodePEState(state, symptomCode);
        const decoded = decodePECompact(compact, symptomCode);

        expect(decoded).toContain('EARS:');
        expect(decoded).toContain('TM erythema');
        expect(decoded).toContain('TM bulging');
    });

    it('encodePEState -> decodePECompact preserves additional findings', () => {
        const symptomCode = 'A-1';
        const state = makePEState({
            items: {
                gen: { status: 'normal', findings: '', selectedNormals: ['appearsStatedAge'], selectedAbnormals: [] },
            },
            additional: 'Patient reports dizziness when standing.',
        });

        const compact = encodePEState(state, symptomCode);
        const decoded = decodePECompact(compact, symptomCode);

        expect(decoded).toContain('Additional Findings');
        expect(decoded).toContain('Patient reports dizziness when standing');
    });

    it('decodePECompact returns empty string for unsupported versions', () => {
        expect(decodePECompact('2:A,R,72,,,,,,~0~0~~', 'A-1')).toBe('');
        expect(decodePECompact('6:A,R,,,,,,,~~', 'A-1')).toBe('');
        expect(decodePECompact('7:A,R,F,,,,,,,~~', 'A-1')).toBe('');
        expect(decodePECompact('8:A,R,F,,,,,,,~~', 'A-1')).toBe('');
    });

    it('encodePEState -> decodePECompact with MSK category preserves exam content', () => {
        const symptomCode = 'B-3';
        const state = makePEState({
            categoryLetter: 'B',
            laterality: 'left',
            vitals: { hr: '65' },
            items: {
                gen: { status: 'normal', findings: '', selectedNormals: ['appearsStatedAge'], selectedAbnormals: [] },
            },
        });

        const compact = encodePEState(state, symptomCode);
        const decoded = decodePECompact(compact, symptomCode);

        expect(decoded).toContain('HR: 65 bpm');
        expect(decoded).toContain('GENERAL:');
    });
});

describe('reconstructCardStates', () => {
    it('restores RF selections from parsed note', () => {
        const states = buildCardStates({
            0: { selectedOptions: [1, 2], count: 2 },
        });
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: false,
            customNote: '',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, 'A1');
        const parsed = parseNoteEncoding(encoded)!;
        const { cardStates } = reconstructCardStates(mockAlgorithm, parsed);

        expect(cardStates[0].selectedOptions).toEqual([1, 2]);
    });

    it('restores card answer and disposition', () => {
        const yesAnswer = mockAlgorithm[2].answerOptions[0];
        const states = buildCardStates({
            2: {
                isVisible: true,
                selectedOptions: [0],
                count: 1,
                answer: yesAnswer,
            },
        });
        const opts: NoteEncodeOptions = {
            includeAlgorithm: true,
            includeDecisionMaking: true,
            customNote: '',
        };

        const encoded = encodeNoteState(mockAlgorithm, states, opts, 'A1');
        const parsed = parseNoteEncoding(encoded)!;
        const { cardStates, disposition } = reconstructCardStates(mockAlgorithm, parsed);

        expect(cardStates[2].answer).not.toBeNull();
        expect(cardStates[2].answer!.text).toBe('Yes');
        expect(disposition).not.toBeNull();
        expect(disposition!.type).toBe('CAT II');
    });
});

describe('Lookup helpers', () => {
    it('findAlgorithmByCode returns options for A-1', () => {
        const opts = findAlgorithmByCode('A-1');
        expect(opts).not.toBeNull();
        expect(opts!.length).toBeGreaterThan(0);
        expect(opts![0].type).toBe('rf');
    });

    it('findAlgorithmByCode normalizes A1 to A-1', () => {
        const opts = findAlgorithmByCode('A1');
        expect(opts).not.toBeNull();
    });

    it('findAlgorithmByCode returns null for unknown code', () => {
        const opts = findAlgorithmByCode('Z99');
        expect(opts).toBeNull();
    });

    it('findSymptomByCode returns category + symptom for A-1', () => {
        const result = findSymptomByCode('A-1');
        expect(result).not.toBeNull();
        expect(result!.symptom.icon).toBe('A-1');
    });

    it('findSymptomByCode returns null for unknown code', () => {
        const result = findSymptomByCode('Z99');
        expect(result).toBeNull();
    });
});

describe('Error handling', () => {
    it('parseNoteEncoding returns null for empty string', () => {
        expect(parseNoteEncoding('')).toBeNull();
        expect(parseNoteEncoding('   ')).toBeNull();
    });

    it('parseNoteEncoding returns null for string with no symptom code', () => {
        expect(parseNoteEncoding('|||')).toBeNull();
    });

    it('decompressText handles corrupted base64 gracefully', () => {
        const result = decompressText('not-valid-base64!!!');
        expect(typeof result).toBe('string');
    });

    it('findAlgorithmByCode returns null for empty string', () => {
        expect(findAlgorithmByCode('')).toBeNull();
    });

    it('findSymptomByCode returns null for empty string', () => {
        expect(findSymptomByCode('')).toBeNull();
    });
});

describe('Provider Note encoding', () => {
    describe('encodeProviderNote -> parseNoteEncoding round-trip', () => {
        it('preserves all provider text fields', () => {
            const encoded = encodeProviderNote({
                hpiNote: 'Patient presents with headache x3 days, worse with light',
                peNote: 'Alert and oriented x4. No acute distress. HEENT: normocephalic, atraumatic.',
                assessmentNote: 'Tension-type headache, uncomplicated',
                planNote: 'Ibuprofen 800mg TID x5 days. Return if worsens or new symptoms.',
            });
            expect(encoded.startsWith('PRV|')).toBe(true);

            const parsed = parseNoteEncoding(encoded);
            expect(parsed).not.toBeNull();
            expect(parsed!.symptomCode).toBe('PRV');
            expect(parsed!.providerHpi).toBe('Patient presents with headache x3 days, worse with light');
            expect(parsed!.providerPe).toBe('Alert and oriented x4. No acute distress. HEENT: normocephalic, atraumatic.');
            expect(parsed!.providerAssessment).toBe('Tension-type headache, uncomplicated');
            expect(parsed!.providerPlan).toBe('Ibuprofen 800mg TID x5 days. Return if worsens or new symptoms.');
        });

        it('preserves a provider-typed chief complaint', () => {
            const encoded = encodeProviderNote({
                chiefComplaint: 'Suture removal',
                hpiNote: 'Lac repaired 10 days ago, no drainage',
                peNote: '', assessmentNote: '', planNote: '',
            });
            const parsed = parseNoteEncoding(encoded);
            expect(parsed!.providerChiefComplaint).toBe('Suture removal');
            expect(parsed!.providerHpi).toBe('Lac repaired 10 days ago, no drainage');
        });

        it('omits the complaint segment when blank', () => {
            const encoded = encodeProviderNote({
                chiefComplaint: '   ',
                hpiNote: '', peNote: '', assessmentNote: '', planNote: '',
            });
            expect(encoded).toBe('PRV');
            expect(parseNoteEncoding(encoded)!.providerChiefComplaint).toBeUndefined();
        });

        it('preserves provider user profile', () => {
            const encoded = encodeProviderNote({
                hpiNote: 'Test HPI',
                peNote: '',
                assessmentNote: '',
                planNote: '',
                user: { firstName: 'Jane', lastName: 'Smith', middleInitial: 'A', rank: 'CPT', credential: 'PA-C', component: 'USA' },
            });
            const parsed = parseNoteEncoding(encoded);
            expect(parsed).not.toBeNull();
            expect(parsed!.providerUser?.firstName).toBe('Jane');
            expect(parsed!.providerUser?.lastName).toBe('Smith');
            expect(parsed!.providerUser?.middleInitial).toBe('A');
            expect(parsed!.providerUser?.rank).toBe('CPT');
            expect(parsed!.providerUser?.credential).toBe('PA-C');
        });

        it('preserves provider userId', () => {
            const uuid = '550e8400-e29b-41d4-a716-446655440000';
            const encoded = encodeProviderNote({
                hpiNote: 'HPI', peNote: '', assessmentNote: '', planNote: '',
                userId: uuid,
            });
            const parsed = parseNoteEncoding(encoded);
            expect(parsed!.providerUserId).toBe(uuid);
        });

        it('handles empty fields gracefully', () => {
            const encoded = encodeProviderNote({
                hpiNote: '', peNote: '', assessmentNote: '', planNote: '',
            });
            expect(encoded).toBe('PRV');
            const parsed = parseNoteEncoding(encoded);
            expect(parsed).not.toBeNull();
            expect(parsed!.symptomCode).toBe('PRV');
            expect(parsed!.providerHpi).toBeUndefined();
            expect(parsed!.providerPe).toBeUndefined();
        });

        it('handles special characters and unicode', () => {
            const encoded = encodeProviderNote({
                hpiNote: 'Pt c/o pain — rated 8/10. "Worst ever" per patient.',
                peNote: 'Temp: 98.6°F, BP: 120/80',
                assessmentNote: '',
                planNote: 'Rx: Motrin® 800mg',
            });
            const parsed = parseNoteEncoding(encoded);
            expect(parsed!.providerHpi).toBe('Pt c/o pain — rated 8/10. "Worst ever" per patient.');
            expect(parsed!.providerPe).toBe('Temp: 98.6°F, BP: 120/80');
            expect(parsed!.providerPlan).toBe('Rx: Motrin® 800mg');
        });
    });

    describe('encodeProviderBundle', () => {
        it('appends provider segments to medic barcode', () => {
            const medicBarcode = 'A1||F3';
            const bundled = encodeProviderBundle(medicBarcode, {
                hpiNote: 'Provider HPI addendum',
                peNote: 'Provider PE findings',
                assessmentNote: 'Provider assessment',
                planNote: 'Provider plan',
            });

            expect(bundled.startsWith('A1||F3|')).toBe(true);

            const parsed = parseNoteEncoding(bundled);
            expect(parsed).not.toBeNull();
            expect(parsed!.symptomCode).toBe('A1');
            expect(parsed!.providerHpi).toBe('Provider HPI addendum');
            expect(parsed!.providerPe).toBe('Provider PE findings');
            expect(parsed!.providerAssessment).toBe('Provider assessment');
            expect(parsed!.providerPlan).toBe('Provider plan');
        });

        it('replaces an existing provider layer instead of stacking a second one', () => {
            const medicBarcode = encodeNoteState(mockAlgorithm, buildCardStates(), {
                includeAlgorithm: true, customNote: 'Medic HPI', planNote: 'Medic plan',
            }, 'A1');
            const first = encodeProviderBundle(medicBarcode, {
                hpiNote: 'First HPI', peNote: '', assessmentNote: 'First assessment', planNote: 'First plan',
                userId: '11111111-2222-3333-4444-555555555555',
            });
            const second = encodeProviderBundle(first, {
                hpiNote: 'Second HPI', peNote: '', assessmentNote: 'First assessment', planNote: '',
            });

            const providerSegs = second.split('|').filter(p => /^[hpxnui]/.test(p));
            expect(providerSegs.filter(p => p[0] === 'h')).toHaveLength(1);
            expect(providerSegs.some(p => p[0] === 'i')).toBe(false);

            const parsed = parseNoteEncoding(second);
            expect(parsed!.providerHpi).toBe('Second HPI');
            expect(parsed!.providerPlan).toBeUndefined();
            expect(parsed!.providerUserId).toBeUndefined();
            expect(parsed!.hpiText).toBe('Medic HPI');
            expect(parsed!.planText).toBe('Medic plan');

            expect(encodeProviderBundle(first, { hpiNote: '', peNote: '', assessmentNote: '', planNote: '' })).toBe(medicBarcode);
        });

        it('returns original medic barcode when no provider content', () => {
            const medicBarcode = 'A1||F3';
            const bundled = encodeProviderBundle(medicBarcode, {
                hpiNote: '', peNote: '', assessmentNote: '', planNote: '',
            });
            expect(bundled).toBe(medicBarcode);
        });

        it('preserves medic fields in combined parse', () => {
            const medicBarcode = `A1||H${compressText('Medic HPI')}|F7`;
            const bundled = encodeProviderBundle(medicBarcode, {
                hpiNote: 'Provider addendum',
                peNote: '',
                assessmentNote: 'Concur with medic assessment',
                planNote: '',
            });
            const parsed = parseNoteEncoding(bundled);
            expect(parsed).not.toBeNull();
            expect(parsed!.symptomCode).toBe('A1');
            expect(parsed!.hpiText).toBe('Medic HPI');
            expect(parsed!.providerHpi).toBe('Provider addendum');
            expect(parsed!.providerAssessment).toBe('Concur with medic assessment');
        });
    });

    describe('layer isolation', () => {
        it('medic-only barcode parses without provider fields', () => {
            const medic = 'A1||F3';
            const parsed = parseNoteEncoding(medic);
            expect(parsed).not.toBeNull();
            expect(parsed!.symptomCode).toBe('A1');
            expect(parsed!.providerHpi).toBeUndefined();
            expect(parsed!.providerUser).toBeUndefined();
        });

        it('PRV note does not interfere with medic fields', () => {
            const encoded = encodeProviderNote({
                hpiNote: 'Provider note', peNote: '', assessmentNote: '', planNote: '',
            });
            const parsed = parseNoteEncoding(encoded);
            expect(parsed!.hpiText).toBe('');
            expect(parsed!.peText).toBe('');
            expect(parsed!.planText).toBe('');
            expect(parsed!.rfSelections).toEqual([]);
            expect(parsed!.cardEntries).toEqual([]);
        });
    });
});
