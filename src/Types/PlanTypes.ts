
import type { PlanBlockKey } from '../Data/User';

export type PlanBlockStatus = 'inactive' | 'active';

export interface PlanBlockState {
    status: PlanBlockStatus;
    selectedTags: string[];
    freeText: string;
}

export interface PlanState {
    states: Record<PlanBlockKey, PlanBlockState>;
    customTags: Record<PlanBlockKey, string[]>;
    activeSetIds: string[];
    blockOrder: PlanBlockKey[];
    additional?: string;
    medQty?: Record<string, number>;
}
