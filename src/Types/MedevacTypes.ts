
export type MedevacStatus = 'draft' | 'submitted' | 'acknowledged' | 'inbound' | 'complete' | 'cancelled'

export type MedevacPrecedence = 'A' | 'B' | 'C' | 'D' | 'E'

export type MedevacEquipment = 'A' | 'B' | 'C' | 'D'

export type MedevacSecurity = 'N' | 'P' | 'E' | 'X'

export type MedevacMarking = 'A' | 'B' | 'C' | 'D' | 'E'

export type MedevacNationality = 'A' | 'B' | 'C' | 'D' | 'E'

export type MedevacNBC = 'N' | 'B' | 'C' | 'R'

export type MedevacMode = 'wartime' | 'peacetime'

export interface MedevacWoundEntry {
  id: string
  text: string
}

export interface MedevacRequest {
  status: MedevacStatus
  mode: MedevacMode

  l1: string
  l1d?: string

  l2f: string
  l2c: string
  l2s?: string

  l3: Partial<Record<MedevacPrecedence, number>>

  l4: MedevacEquipment[]

  l5l: number
  l5a: number

  l6: MedevacSecurity
  l6wounds?: MedevacWoundEntry[]

  l7: MedevacMarking
  l7c?: string
  l7o?: string

  l8: Partial<Record<MedevacNationality, number>>

  l9: MedevacNBC
  l9p?: string

  tc3CardId?: string
  featureId?: string
  overlayId?: string

  notes?: string
}


export const MEDEVAC_PRECEDENCE_LABELS: Record<MedevacPrecedence, string> = {
  A: 'Urgent',
  B: 'Urgent Surgical',
  C: 'Priority',
  D: 'Routine',
  E: 'Convenience',
}

export const MEDEVAC_EQUIPMENT_LABELS: Record<MedevacEquipment, string> = {
  A: 'None',
  B: 'Hoist',
  C: 'Extraction Equipment',
  D: 'Ventilator',
}

export const MEDEVAC_SECURITY_LABELS: Record<MedevacSecurity, string> = {
  N: 'No Enemy',
  P: 'Possible Enemy',
  E: 'Enemy in Area',
  X: 'Armed Escort Required',
}

export const MEDEVAC_MARKING_LABELS: Record<MedevacMarking, string> = {
  A: 'Panels',
  B: 'Pyrotechnic Signal',
  C: 'Smoke Signal',
  D: 'None',
  E: 'Other',
}

export const MEDEVAC_NATIONALITY_LABELS: Record<MedevacNationality, string> = {
  A: 'US Military',
  B: 'US Civilian',
  C: 'Non-US Military',
  D: 'Non-US Civilian',
  E: 'EPW',
}

export const MEDEVAC_NBC_LABELS: Record<MedevacNBC, string> = {
  N: 'None',
  B: 'Biological',
  C: 'Chemical',
  R: 'Radiological/Nuclear',
}

export const MEDEVAC_STATUS_LABELS: Record<MedevacStatus, string> = {
  draft:        'Draft',
  submitted:    'Submitted',
  acknowledged: 'Acknowledged',
  inbound:      'Inbound',
  complete:     'Complete',
  cancelled:    'Cancelled',
}

export const SMOKE_COLORS = ['Violet', 'Green', 'Yellow', 'Red', 'Orange', 'White'] as const


export function medevacPatientTotal(req: MedevacRequest): number {
  return Object.values(req.l3).reduce((s, n) => s + (n ?? 0), 0)
}

export function medevacNationalityTotal(req: MedevacRequest): number {
  return Object.values(req.l8).reduce((s, n) => s + (n ?? 0), 0)
}

export function medevacHighestPrecedence(req: MedevacRequest): MedevacPrecedence | null {
  for (const p of ['A', 'B', 'C', 'D', 'E'] as MedevacPrecedence[]) {
    if ((req.l3[p] ?? 0) > 0) return p
  }
  return null
}

export function emptyMedevacRequest(overrides?: Partial<MedevacRequest>): MedevacRequest {
  return {
    status: 'draft',
    mode: 'wartime',
    l1: '', l2f: '', l2c: '',
    l3: {},
    l4: ['A'],
    l5l: 0, l5a: 0,
    l6: 'N',
    l7: 'C',
    l8: {},
    l9: 'N',
    ...overrides,
  }
}
