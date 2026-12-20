import type { BodyRegion, EvacPriority, MechanismType, TC3VitalSet, TriageCategory } from '../../Types/TC3Types'
import type { MarkerCatalogItem } from '../../Utilities/tc3MarkerCatalog'

export type ExtractEngine = 'rules' | 'llm'

export interface DictInjury { type: string; region: string }
export interface DictTreatment { code: string; region: string; time: string }
export interface DictMed { name: string; dose: string; route: string; time: string }
export interface DictFluid { name: string; volume: string; time: string }
export interface DictVitals { time: string; pulse: string; bp: string; rr: string; spo2: string; avpu: string; pain: string }

export interface DictExtraction {
  mechanism: string[]
  injuries: DictInjury[]
  treatments: DictTreatment[]
  meds: DictMed[]
  fluids: DictFluid[]
  vitals: DictVitals | null
  triage: string
  evac: string
}

export type ProposalPayload =
  | { kind: 'mechanism'; value: MechanismType }
  | { kind: 'marker'; item: MarkerCatalogItem; region: BodyRegion | ''; time: string }
  | { kind: 'vitals'; vitals: Partial<TC3VitalSet> }
  | { kind: 'triage'; value: Exclude<TriageCategory, ''> }
  | { kind: 'evac'; value: Exclude<EvacPriority, ''> }

export type ProposalGroup = 'Mechanism' | 'Injury' | 'Treatment' | 'Access' | 'Medication' | 'Fluid' | 'Vitals' | 'Triage' | 'Evac'

export interface Proposal {
  id: string
  group: ProposalGroup
  label: string
  detail: string
  grounded: boolean
  placeable: boolean
  issues: string[]
  payload: ProposalPayload
}

export interface DictationMetrics {
  device: string
  audioSec: number
  asrLoadMs: number
  asrMs: number
  llmLoadMs: number
  llmMs: number
  extractMs: number
  storageMB: number
  deviceMemoryGB: number
}

export function emptyExtraction(): DictExtraction {
  return { mechanism: [], injuries: [], treatments: [], meds: [], fluids: [], vitals: null, triage: '', evac: '' }
}
