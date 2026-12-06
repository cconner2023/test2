import type { GatedFeature } from '../lib/featureGate'
import { type medListTypes } from "../Data/MedData"

export type GuidelineType = 'gen' | 'medcom' | 'stp' | 'stp-task' | 'DDX';

export interface catDataTypes {
    id: number,
    icon: string,
    text: string,
    isParent: boolean,
    contents: subCatDataTypes[]
}
export interface subCatDataTypes {
    id: number,
    icon: string,
    text: string,
    description?: string, // Add this if you need descriptions
    gen: subCatGen[],
    medcom: medcom[],
    stp: subjectAreaArray[] | subjectAreaArrayOptions[],
    redFlags?: redflags[],
    DDX?: differential[],
}


export interface subCatGen {
    pg?: {
        start?: number,
        end?: number
    }
    text?: string
}
export interface medcom {
    id?: number,
    icon?: string,
    text?: string
}
export interface stp {
    id?: number,
    icon?: string,
    subjectArea?: number
    text?: string,
}

export interface subjectAreaArray {
    id: number,
    icon: string,
    text: string,
    isParent: boolean
    options: subjectAreaArrayOptions[]
}
export interface subjectAreaArrayOptions {
    id: number,
    icon: string,
    text: string,
    isParent: boolean
    parentId: number
}

export interface redflags {
    text?: string
}

export interface differential {
    text?: string
}

export interface MapPlaceRequest {
    query: string;
    lat?: number;
    lng?: number;
    label?: string;
}

// Types/CatTypes.ts - Update SearchResultType
export type SearchResultType = {
    type: 'category' | 'CC' | 'training' | 'DDX' | 'medication' | 'screener' | 'calculator' | 'chat-contact' | 'chat-group' | 'chat-message' | 'calendar-event' | 'map-overlay' | 'map-feature' | 'property-item' | 'property-zone' | 'da2062' | 'tracking-entry' | 'admin-user' | 'admin-clinic' | 'admin-location' | 'guide-section' | 'call' | 'roster-member' | 'kb-entry' | 'map-place' | 'settings-item';
    id: number | string;
    icon: string;
    text: string;
    // Unified data fields
    data?: {
        categoryId?: number;
        symptomId?: number;
        medicationData?: medListTypes;
        guidelineType?: GuidelineType;
        guidelineId?: number;
        taskId?: string;
        skillLevel?: string;
        subjectArea?: string;
        categoryRef?: catDataTypes;
        symptomRef?: subCatDataTypes;
        kbCategoryId?: string;
        // Chat search routing
        peerId?: string;
        groupId?: string;
        peerName?: string;
        matchedText?: string;
        chatSubtitle?: string;
        // Calendar / map routing
        eventId?: string;
        eventSubtitle?: string;
        overlayId?: string;
        overlayName?: string;
        featureId?: string;
        featureSubtitle?: string;
        // Property routing (items / zones / DA 2062 hand receipts)
        itemId?: string;
        zoneId?: string;
        handReceiptId?: string;
        propertySubtitle?: string;
        trackingEntryId?: string;
        adminId?: string;
        guideSectionId?: string;
        memberId?: string;
        settingsPanel?: string;
        kbView?: string;
        kbTargetId?: string;
        subtitle?: string;
        mapPlace?: MapPlaceRequest;
    };
}

export type MenuGroup = 'roles' | 'utility' | 'modules' | 'system'

/** Who can access the feature once released */
export type AccessLevel = 'public' | 'authenticated' | 'supervisor' | 'admin'

/** Release readiness — beta features are only visible to dev-role users, unless
 *  the item names a `gate` (lib/featureGate), which then decides. */
export type ReleaseStage = 'released' | 'beta'

export interface sideMenuDataType {
    text: string,
    icon: string,
    action: string,
    group: MenuGroup,
    access?: AccessLevel,
    stage?: ReleaseStage,
    gate?: GatedFeature,
    badge?: boolean
}