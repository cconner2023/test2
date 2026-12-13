import type { LucideIcon } from 'lucide-react';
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
    description?: string,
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

export type SearchResultType = {
    type: 'category' | 'CC' | 'training' | 'DDX' | 'medication' | 'screener' | 'calculator' | 'chat-contact' | 'chat-group' | 'chat-message' | 'calendar-event' | 'map-overlay' | 'map-feature' | 'property-item' | 'property-zone' | 'da2062' | 'tracking-entry' | 'admin-user' | 'admin-clinic' | 'admin-location' | 'guide-section' | 'call' | 'roster-member' | 'kb-entry' | 'map-place' | 'settings-item';
    id: number | string;
    icon?: LucideIcon;
    text: string;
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
        peerId?: string;
        groupId?: string;
        peerName?: string;
        matchedText?: string;
        chatSubtitle?: string;
        eventId?: string;
        eventSubtitle?: string;
        overlayId?: string;
        overlayName?: string;
        featureId?: string;
        featureSubtitle?: string;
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

export type AccessLevel = 'public' | 'authenticated' | 'supervisor' | 'admin'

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