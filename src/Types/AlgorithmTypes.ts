import { type medListTypes } from "../Data/MedData"

export interface AlgorithmType {
    id: string,
    options?: AlgorithmOptions[]
}
export interface AlgorithmOptions {
    text: string,
    type: "choice" | "count" | "action" | "initial" | 'rf',
    questionOptions: questionOptions[],
    answerOptions: answerOptions[],
    performable?: boolean,
    initialVisible?: boolean,
    screenerConfig?: ScreenerConfig
}

export interface questionOptions {
    text: string,
    noteTag?: NoteTag | NoteTag[]
}

export type NoteTag =
    | {
        target: 'hpi',
        label?: string,
        invert?: boolean,
        duration?: string,
        lead?: boolean,
    }
    | { target: 'pe'; findingKey: string; abnormalKey?: string }
export interface answerOptions {
    text: string,
    disposition: dispositionType[],
    decisionMaking?: decisionMakingType[] | null,
    next: number | number[] | null,
    selectAll: boolean,
    noteResult?: string
}

export interface dispositionType {
    type: "CAT I" | "CAT II" | "CAT III" | "CAT IV" | "OTHER",
    text: string,
    modifier?: string | null,
    screenRefs?: dispositionScreenRef[],
    planInstructions?: string[],
    planOrders?: Partial<Record<'referral' | 'lab' | 'radiology' | 'followUp', string[]>>,
}

export interface dispositionScreenRef {
    id: string,
    label: string,
}

export interface decisionMakingType {
    type?: 'lim' | 'mcp' | 'dmp';
    text?: string;
    assocMcp?: decisionMakingType;
    ancillaryFind?: ancillaryFindType[];
    medFind?: medListTypes[];
    specLim?: string[];
    ddx?: string[];
    planInstructions?: string[];
    planOrders?: Partial<Record<'referral' | 'lab' | 'radiology' | 'followUp', string[]>>;
}


export interface ScreenerQuestion {
    text: string;
    type?: 'scale' | 'check' | 'info';
    scaleOptions?: ScreenerScaleOption[];
    options?: string[];
    scored?: boolean;
    sectionHeader?: string;
    dynamicContent?: 'wordList' | 'digitStrings' | 'recallWords';
}
export interface ScreenerScaleOption { value: number; label: string }
export interface ScreenerInterpretation { minScore: number; maxScore: number; label: string }
export interface ScreenerFollowUp { text: string; options: string[] }

export interface ScreenerWordList {
    name: string;
    words: string[];
    digits: {
        trial1: string[];
        trial2: string[];
    };
}

export interface ScreenerGate {
    requiredIndex: number;
    anyOfIndices: number[];
    positiveMessage: string;
    negativeMessage: string;
    gatedFromIndex: number;
}

export interface ScreenerConfig {
    id: string;
    title: string;
    instruction: string;
    questions: ScreenerQuestion[];
    scaleOptions: ScreenerScaleOption[];
    interpretations: ScreenerInterpretation[];
    threshold: number;
    invertThreshold?: boolean;
    gate?: ScreenerGate;
    followUp?: ScreenerFollowUp;
    conditionalExtension?: {
        screener: ScreenerConfig;
        threshold: number;
        carryOverQuestions: number;
    };
    wordLists?: ScreenerWordList[];
}

export interface ancillaryFindType {
    type?: 'lab' | 'med' | 'rad' | 'refer' | 'protocol';
    modifier?: string;
}