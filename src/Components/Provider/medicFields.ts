import type { ImportedMedicNote } from '../ProviderDrawer';

export type MedicField = 'hpi' | 'pe' | 'assessment' | 'plan';

export const MEDIC_FIELD_TITLES: Record<MedicField, string> = {
  hpi: 'Edit Medic HPI',
  pe: 'Edit Medic Exam',
  assessment: 'Medic Assessment Note',
  plan: 'Edit Medic Plan',
};

export const MEDIC_FIELD_KEYS: Record<MedicField, 'medicHpi' | 'medicPe' | 'medicAssessmentNarrative' | 'medicPlan'> = {
  hpi: 'medicHpi',
  pe: 'medicPe',
  assessment: 'medicAssessmentNarrative',
  plan: 'medicPlan',
};

export function medicFieldText(note: ImportedMedicNote, field: MedicField): string {
  return note[MEDIC_FIELD_KEYS[field]];
}
