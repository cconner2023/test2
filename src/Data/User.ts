import type { TemplateNode } from './TemplateTypes';
import type { AvatarBlob } from '../Types/SupervisorTestTypes';
import type { SwipeActions } from '../Utilities/swipeActions';
import type { PEItemState } from '../Types/PETypes';

export type Credential =
    | 'EMT-B' | 'EMT-A' | 'EMT-P'
    | 'PA-C' | 'NP' | 'MD' | 'DO'
    | 'RN' | 'LPN' | 'CNA' | 'APRN' | 'CRNA' | 'CNM'
    | 'RRT' | 'PharmD' | 'RPh' | 'MA' | 'CMA'
    | 'LCSW' | 'LPC' | 'PsyD' | 'PhD' | 'BHT'
    | 'DDS' | 'DMD' | 'RDH'
    | 'DPT' | 'PTA'
    | 'OTR' | 'COTA';
export type Component = 'USA' | 'USN' | 'USMC' | 'USAF';
export type Rank = string;

export interface TextExpander {
    abbr: string;
    expansion: string;
    template?: TemplateNode[];
}

export interface CustomPEBlock {
    id: string;
    name: string;
    normalText: string;
    abnormalTags: string[];
}

export interface CustomExamTemplate {
    id: string;
    name: string;
    blockIds: string[];
    customBlocks?: CustomPEBlock[];
}

export interface ComprehensivePETemplate {
    blockIds: string[];
    hiddenOptions?: Record<string, string[]>;
}

export interface PlanOrderTags {
    referral: string[];
    meds: string[];
    radiology: string[];
    lab: string[];
    followUp: string[];
}

export const PLAN_ORDER_CATEGORIES = ['meds', 'lab', 'radiology', 'referral', 'followUp'] as const;
export type PlanOrderCategory = typeof PLAN_ORDER_CATEGORIES[number];

export const PLAN_ORDER_LABELS: Record<PlanOrderCategory, string> = {
    referral: 'Referral',
    meds: 'Medications',
    radiology: 'Radiology',
    lab: 'Lab',
    followUp: 'Follow-Up',
};

export type PlanBlockKey = PlanOrderCategory | 'instructions';

export interface PlanOrderSet {
    id: string;
    name: string;
    presets: Partial<Record<PlanBlockKey, string[]>>;
}

export interface ProviderNoteTemplate {
    id: string;
    name: string;
    hpiExpanderAbbr?: string;
    hpiExpanderAbbrs?: string[];
    hpiText?: string;
    peExpanderAbbr?: string;
    peExpanderAbbrs?: string[];
    peText?: string;
    peBlockKeys?: string[];
    peItems?: Record<string, PEItemState>;
    assessmentExpanderAbbr?: string;
    assessmentExpanderAbbrs?: string[];
    assessmentText?: string;
    planOrderSetId?: string;
    planExpanderAbbr?: string;
    planExpanderAbbrs?: string[];
    planText?: string;
}

export interface UserTypes {
    firstName?: string;
    lastName?: string;
    middleInitial?: string;
    credential?: Credential;
    rank?: Rank;
    component?: Component;
    uic?: string;
    clinicName?: string;
    surrogateClinics?: { id: string; name: string }[];
    subClusterId?: string | null;
    noteTemplateClinicIds?: string[] | null;
    ackVersionAccepted?: number | null;
    notifyDevAlerts?: boolean;
    notifyCalendarAssignments?: boolean;
    notifyTrackingBoard?: boolean;
    notifyTrackingKinds?: string[];
    customPEBlocks?: CustomPEBlock[];
    customExamTemplates?: CustomExamTemplate[];
    comprehensivePETemplate?: ComprehensivePETemplate;
    textExpanders?: TextExpander[];
    planOrderTags?: PlanOrderTags;
    planInstructionTags?: string[];
    planOrderSets?: PlanOrderSet[];
    favoriteMedications?: string[];
    providerNoteTemplates?: ProviderNoteTemplate[];
    overviewWidgets?: OverviewWidgetId[] | null
    theme?: string
    swipeActions?: SwipeActions | null
    allowCalls?: boolean
    seedAlgorithmNote?: boolean
    avatarId?: string | null
    avatarBlob?: AvatarBlob | null
}

export type OverviewWidgetId = 'map-overlay' | 'week-view' | 'tracking' | 'property' | 'messages' | 'saved-notes'

export const OVERVIEW_WIDGET_META: Record<OverviewWidgetId, { label: string; subtitle: string; disabled?: boolean }> = {
  'map-overlay': { label: 'Map',          subtitle: 'Mission area map thumbnail' },
  'week-view':   { label: 'Week View',    subtitle: '7-day event summary strip' },
  'tracking':    { label: 'Tracking',     subtitle: 'Patients on the board by location' },
  'property':    { label: 'Property',     subtitle: 'Shortages & expiring dispatches' },
  'messages':    { label: 'Messages',     subtitle: 'Recent encrypted messages' },
  'saved-notes': { label: 'My Notes',     subtitle: 'Notes saved on this device' },
}

export const credentials: Credential[] = [
    'EMT-B', 'EMT-A', 'EMT-P',
    'PA-C', 'NP', 'MD', 'DO',
    'RN', 'LPN', 'CNA', 'APRN', 'CRNA', 'CNM',
    'RRT', 'PharmD', 'RPh', 'MA', 'CMA',
    'LCSW', 'LPC', 'PsyD', 'PhD', 'BHT',
    'DDS', 'DMD', 'RDH',
    'DPT', 'PTA',
    'OTR', 'COTA',
];
export const components: Component[] = ['USA', 'USN', 'USMC', 'USAF'];

export const ranksByComponent: Record<Component, readonly string[]> = {
    USA: ['PV1', 'PV2', 'PFC', 'SPC', 'CPL', 'SGT', 'SSG', 'SFC', 'MSG', '1SG', 'SGM', 'CSM', '2LT', '1LT', 'CPT', 'MAJ', 'LTC', 'COL'],
    USN: ['SR', 'SA', 'SN', 'PO3', 'PO2', 'PO1', 'CPO', 'SCPO', 'MCPO', 'ENS', 'LTJG', 'LT', 'LCDR', 'CDR', 'CAPT'],
    USMC: ['Pvt', 'PFC', 'LCpl', 'Cpl', 'Sgt', 'SSgt', 'GySgt', 'MSgt', '1stSgt', 'MGySgt', 'SgtMaj', '2ndLt', '1stLt', 'Capt', 'Maj', 'LtCol', 'Col'],
    USAF: ['AB', 'Amn', 'A1C', 'SrA', 'SSgt', 'TSgt', 'MSgt', 'SMSgt', 'CMSgt', '2d Lt', '1st Lt', 'Capt', 'Maj', 'Lt Col', 'Col'],
};

export const payGradeByRank: Record<Component, Readonly<Record<string, string>>> = {
    USA: {
        PV1: 'E-1', PV2: 'E-2', PFC: 'E-3', SPC: 'E-4', CPL: 'E-4', SGT: 'E-5', SSG: 'E-6',
        SFC: 'E-7', MSG: 'E-8', '1SG': 'E-8', SGM: 'E-9', CSM: 'E-9',
        '2LT': 'O-1', '1LT': 'O-2', CPT: 'O-3', MAJ: 'O-4', LTC: 'O-5', COL: 'O-6',
    },
    USN: {
        SR: 'E-1', SA: 'E-2', SN: 'E-3', PO3: 'E-4', PO2: 'E-5', PO1: 'E-6',
        CPO: 'E-7', SCPO: 'E-8', MCPO: 'E-9',
        ENS: 'O-1', LTJG: 'O-2', LT: 'O-3', LCDR: 'O-4', CDR: 'O-5', CAPT: 'O-6',
    },
    USMC: {
        Pvt: 'E-1', PFC: 'E-2', LCpl: 'E-3', Cpl: 'E-4', Sgt: 'E-5', SSgt: 'E-6',
        GySgt: 'E-7', MSgt: 'E-8', '1stSgt': 'E-8', MGySgt: 'E-9', SgtMaj: 'E-9',
        '2ndLt': 'O-1', '1stLt': 'O-2', Capt: 'O-3', Maj: 'O-4', LtCol: 'O-5', Col: 'O-6',
    },
    USAF: {
        AB: 'E-1', Amn: 'E-2', A1C: 'E-3', SrA: 'E-4', SSgt: 'E-5', TSgt: 'E-6',
        MSgt: 'E-7', SMSgt: 'E-8', CMSgt: 'E-9',
        '2d Lt': 'O-1', '1st Lt': 'O-2', Capt: 'O-3', Maj: 'O-4', 'Lt Col': 'O-5', Col: 'O-6',
    },
};

export const ranks: string[] = (() => {
    const legacy = ['PV1', 'PV2', 'PFC', 'SPC', 'SGT', 'SSG', 'SFC', 'MSG', '1LT', 'CPT', 'MAJ', 'LTC'];
    const seen = new Set(legacy);
    const additional: string[] = [];
    for (const list of Object.values(ranksByComponent)) {
        for (const r of list) {
            if (!seen.has(r)) {
                seen.add(r);
                additional.push(r);
            }
        }
    }
    return [...legacy, ...additional];
})();

