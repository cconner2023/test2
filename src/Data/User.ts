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

export interface Certification {
    id: string;
    user_id: string;
    title: string;
    cert_number: string | null;
    issue_date: string | null;
    exp_date: string | null;
    is_primary: boolean;
    verified: boolean;
    verified_by: string | null;
    verified_at: string | null;
    created_at: string;
    updated_at: string;
}

/** @deprecated Use MASTER_BLOCKS from PhysicalExamData instead. Kept for backward compat. */
export interface CustomPEBlock {
    id: string;
    name: string;
    normalText: string;
    abnormalTags: string[];
}

export interface CustomExamTemplate {
    id: string;
    name: string;
    /** Stores master block keys from MASTER_BLOCKS */
    blockIds: string[];
    /** @deprecated Was used for user-defined custom blocks */
    customBlocks?: CustomPEBlock[];
}

/** @deprecated Use CustomExamTemplate with MASTER_BLOCKS instead. Kept for backward compat. */
export interface ComprehensivePETemplate {
    blockIds: string[];
    hiddenOptions?: Record<string, string[]>; // blockKey -> hidden abnormal option keys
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

/** A block key used by Plan: one of the 4 order categories or 'instructions' */
export type PlanBlockKey = PlanOrderCategory | 'instructions';

export interface PlanOrderSet {
    id: string;
    name: string;
    /** Which tags to activate per block when this order set is applied */
    presets: Partial<Record<PlanBlockKey, string[]>>;
}

export interface ProviderNoteTemplate {
    id: string;
    name: string;
    /** @deprecated Use hpiExpanderAbbrs */
    hpiExpanderAbbr?: string;
    hpiExpanderAbbrs?: string[];
    hpiText?: string;
    /** @deprecated Use peExpanderAbbrs */
    peExpanderAbbr?: string;
    peExpanderAbbrs?: string[];
    peText?: string;
    /** Stores master block keys from MASTER_BLOCKS */
    peBlockKeys?: string[];
    /** Per-system PE findings (normals/abnormals/free-text), keyed by block key.
     *  Absent on legacy templates → apply defaults every system to all-normal. */
    peItems?: Record<string, PEItemState>;
    /** @deprecated Use assessmentExpanderAbbrs */
    assessmentExpanderAbbr?: string;
    assessmentExpanderAbbrs?: string[];
    assessmentText?: string;
    planOrderSetId?: string;
    /** @deprecated Use planExpanderAbbrs */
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
    /** Unit Identification Code */
    uic?: string;
    /** Clinic name resolved from the user's clinic_id association */
    clinicName?: string;
    /** Clinics the user is currently loaned to (up to 4). Empty when home-only. */
    surrogateClinics?: { id: string; name: string }[];
    /**
     * Intra-clinic sub-cluster (platoon/squad) this user sits in. null = HQ /
     * parent bucket (unassigned). Render-only grouping within the SAME clinicVault
     * — drives the default squad-vs-all lens for calendar/property/training.
     * Never an access boundary (see v2/supervisor sub-cluster drawer).
     */
    subClusterId?: string | null;
    /**
     * Clinics whose note content (text templates / order sets / plan tags) this
     * user merges into note-writing, chosen from {home} ∪ surrogateClinics.
     * null = never configured → defaults to home only (loans are opt-in). The
     * merge always intersects this with current valid memberships, so a stale id
     * for an ended loan is harmless. Personal blocks are always merged regardless.
     */
    noteTemplateClinicIds?: string[] | null;
    /**
     * Highest UserAcknowledgment version this user has accepted. Server-persisted
     * (profiles.ack_version_accepted) so the one-time PHI disclosure survives
     * browser-storage eviction and never re-fires for authenticated users.
     * Compared against ACK_VERSION; a bump re-prompts once. Guests are not gated
     * on this (they see the disclosure every open).
     */
    ackVersionAccepted?: number | null;
    /** Dev-only: login alerts, account requests, feedback */
    notifyDevAlerts?: boolean;
    /** Opt-in: push when assigned to a calendar event */
    notifyCalendarAssignments?: boolean;
    /** Opt-in: push when the origin cluster checks in tracking items (3-min batched) */
    notifyTrackingBoard?: boolean;
    /** @deprecated Use MASTER_BLOCKS from PhysicalExamData. Kept for backward compat. */
    customPEBlocks?: CustomPEBlock[];
    /** User-defined named exam templates (custom mode) */
    customExamTemplates?: CustomExamTemplate[];
    /** @deprecated Use CustomExamTemplate with MASTER_BLOCKS instead. Kept for backward compat. */
    comprehensivePETemplate?: ComprehensivePETemplate;
    /** User-defined text expander abbreviations */
    textExpanders?: TextExpander[];
    /** User-defined order tags per category */
    planOrderTags?: PlanOrderTags;
    /** User-defined instruction tags */
    planInstructionTags?: string[];
    /** User-defined order sets (preset tag combinations) */
    planOrderSets?: PlanOrderSet[];
    /** Favorite medication trade names (icon field) pinned to the top of the list */
    favoriteMedications?: string[];
    /** Provider note templates — composable skeletons from expanders + plan blocks */
    providerNoteTemplates?: ProviderNoteTemplate[];
    /** Mission overview widget selection — null hides the panel entirely */
    overviewWidgets?: OverviewWidgetId[] | null
    /** Appearance theme ID, e.g. "default-dark". Synced to Supabase for cross-device persistence. */
    theme?: string
    /** Chat-message swipe bindings (per direction). Synced to Supabase (profiles.swipe_actions) for cross-device persistence — same train as `theme`. */
    swipeActions?: SwipeActions | null
    /**
     * Whether to receive incoming medic↔medic calls. false = silenced (soft
     * block): callers are auto-declined and fall into the voicemail path.
     * Clinic on-call presence (clinics.oncall) is a hard runtime override — while
     * on-call you always ring regardless of this flag. Synced to profiles.allow_calls
     * (same train as `theme`/`swipeActions`). undefined → treated as true (allow).
     */
    allowCalls?: boolean
    /**
     * Whether tagged algorithm answers seed the custom note's HPI/PE/Plan
     * sections (see Utilities/algorithmNoteRouting). Off by default — the medic
     * opts in from Settings → App Content. Synced to profiles.seed_algorithm_note
     * (same train as `theme`/`swipeActions`). undefined/null → treated as false.
     */
    seedAlgorithmNote?: boolean
    /**
     * Avatar selector: a preset avatar id, 'initials', or 'custom'. Lives on the
     * profiles row; the single profiles-row realtime sub (useProfileRealtime)
     * applies cross-device changes as a delta. undefined = profile not loaded
     * yet; null = nothing set remotely. Consumed by useProfileAvatar.
     */
    avatarId?: string | null
    /** Encrypted custom photo blob, present when avatarId === 'custom'. */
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

// NOTE: order matters — noteParser.ts encodes credential by array index.
// Append new entries to the END only; never reorder or remove existing entries.
export const credentials: Credential[] = [
    // Prehospital (legacy indices 0-2)
    'EMT-B', 'EMT-A', 'EMT-P',
    // Provider (legacy indices 3-6)
    'PA-C', 'NP', 'MD', 'DO',
    // Nursing
    'RN', 'LPN', 'CNA', 'APRN', 'CRNA', 'CNM',
    // Allied / Tech
    'RRT', 'PharmD', 'RPh', 'MA', 'CMA',
    // Behavioral Health
    'LCSW', 'LPC', 'PsyD', 'PhD', 'BHT',
    // Dental
    'DDS', 'DMD', 'RDH',
    // Physical Therapy
    'DPT', 'PTA',
    // Occupational Therapy
    'OTR', 'COTA',
];
export const components: Component[] = ['USA', 'USN', 'USMC', 'USAF'];

/** Ranks organized by DoD component, in ascending grade order */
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

/** Flat ranks array — first 12 entries preserve legacy encoding indices */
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

// signature example: Signed: Conner Christopher D PA-C, CPT, USA
