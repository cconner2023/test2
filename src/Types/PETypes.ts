
import type { CategoryLetter, Laterality, SpineRegion } from '../Data/PhysicalExamData';

export type PEItemStatus = 'not-examined' | 'normal' | 'abnormal';

export interface PEItemState {
    status: PEItemStatus;
    selectedNormals: string[];
    selectedAbnormals: string[];
    specifyDetails?: Record<string, string>;
    findings: string;
    laterality?: Laterality;
}

export interface PEState {
    categoryLetter: CategoryLetter;
    laterality: Laterality;
    spineRegion: SpineRegion;
    items: Record<string, PEItemState>;
    vitals: Record<string, string>;
    additional: string;
    mode: 'focused' | 'template';
    blockKeys?: string[];
    depth?: 'focused' | 'comprehensive' | 'custom';
    blockOrder?: string[];
}
