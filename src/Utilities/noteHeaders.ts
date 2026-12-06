export const NOTE_HEADERS = {
    chiefComplaint: 'CHIEF COMPLAINT:',
    subjective: 'SUBJECTIVE:',
    objective: 'OBJECTIVE:',
    assessment: 'ASSESSMENT:',
    plan: 'PLAN:',
    differentials: 'DIFFERENTIAL DIAGNOSES:',
    decisionMaking: 'DECISION MAKING:',
    algorithm: 'ALGORITHM:',
} as const;

export type NoteHeaderKey = keyof typeof NOTE_HEADERS;

export function algorithmHeader(selectedSymptom?: { icon?: string; text?: string }): string {
    const icon = selectedSymptom?.icon?.trim();
    const text = selectedSymptom?.text?.trim();
    return icon && text ? `${icon}: ${text}:` : NOTE_HEADERS.algorithm;
}

const FIXED_HEADERS: ReadonlySet<string> = new Set(Object.values(NOTE_HEADERS));

const ALGORITHM_TITLE = /^[A-Z]-\d{1,2}: .+:$/;

export function isNoteHeader(line: string): boolean {
    const trimmed = line.trim();
    return FIXED_HEADERS.has(trimmed) || ALGORITHM_TITLE.test(trimmed);
}
