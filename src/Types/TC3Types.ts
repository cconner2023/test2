
export type MechanismType = 'Artillery' | 'Blunt' | 'Burn' | 'Fall' | 'Grenade' | 'GSW' | 'IED' | 'Landmine' | 'MVC' | 'RPG' | 'Other'
export type InjuryType = 'GSW' | 'blast' | 'burn' | 'laceration' | 'fracture' | 'amputation' | 'other'
export type TourniquetType = 'CAT' | 'SOFT-T' | 'other'
export type TQCategory = 'Extremity' | 'Junctional' | 'Truncal'
export type DressingType = 'Hemostatic' | 'Pressure' | 'Other'
export type MedRoute = 'IV' | 'IM' | 'IO' | 'PO' | 'IN' | 'PR' | 'topical'
export type MedCategory = 'Analgesic' | 'Antibiotic' | 'Other'
export type IVType = 'IV' | 'IO'
export type ProcedureType = 'IV' | 'IO'
export type AVPU = 'A' | 'V' | 'P' | 'U'
export type NeedleDecompSide = 'left' | 'right' | 'bilateral' | 'none'
export type EvacPriority = '' | 'Urgent' | 'Priority' | 'Routine' | 'Convenience'
export type TriageCategory = '' | 'Immediate' | 'Delayed' | 'Minor' | 'Expectant'
export type TriagePriority = 'U' | 'P' | 'R' | 'E' | ''
export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unk' | ''

export type BodyRegion =
  | 'head-front' | 'head-back'
  | 'neck-front' | 'neck-back'
  | 'shoulder-left-front' | 'shoulder-right-front'
  | 'shoulder-left-back' | 'shoulder-right-back'
  | 'chest-left' | 'chest-right' | 'abdomen' | 'genitalia'
  | 'back-upper' | 'back-lower'
  | 'pelvis-left-front' | 'pelvis-right-front'
  | 'pelvis-left-back' | 'pelvis-right-back'
  | 'upper-arm-left-front' | 'upper-arm-right-front'
  | 'upper-arm-left-back' | 'upper-arm-right-back'
  | 'forearm-left-front' | 'forearm-right-front'
  | 'forearm-left-back' | 'forearm-right-back'
  | 'hand-left-front' | 'hand-right-front'
  | 'hand-left-back' | 'hand-right-back'
  | 'upper-leg-left-front' | 'upper-leg-right-front'
  | 'upper-leg-left-back' | 'upper-leg-right-back'
  | 'lower-leg-left-front' | 'lower-leg-right-front'
  | 'lower-leg-left-back' | 'lower-leg-right-back'
  | 'foot-left-front' | 'foot-right-front'
  | 'foot-left-back' | 'foot-right-back'

export type TreatmentCategory = 'tourniquet' | 'hemostatic' | 'chestSeal' | 'needleDecomp' | 'other'

export type MarkerKind = 'injury' | 'treatment' | 'intervention' | 'med' | 'fluid' | 'blood'

export interface TC3InjuryTreatmentLink {
  treatmentCategory: TreatmentCategory
  treatmentId: string
  description: string
}

export interface TC3Injury {
  id: string
  x: number
  y: number
  type: InjuryType
  description: string
  bodyRegion: BodyRegion | ''
  treatmentLinks: TC3InjuryTreatmentLink[]
}

export interface TC3Tourniquet {
  id: string
  location: string
  time: string
  type: TourniquetType
  tqCategory: TQCategory
  injuryId?: string
}

export interface TC3Hemostatic {
  id: string
  applied: boolean
  type: string
  location: string
  dressingType: DressingType
  time?: string
  injuryId?: string
}

export interface TC3IVAccess {
  id: string
  type: IVType
  site: string
  gauge: string
  time: string
}

export interface TC3Procedure {
  id: string
  x: number
  y: number
  bodyRegion: BodyRegion | ''
  type: ProcedureType
  gauge: string
  time: string
}

export interface TC3Marker {
  id: string
  x: number
  y: number
  bodyRegion: BodyRegion | ''

  kind: MarkerKind
  code: string

  gauge: string
  tqType: TourniquetType
  tqCategory: TQCategory
  dressingType: DressingType
  dose: string
  volume: string
  route: MedRoute | ''
  medCategory: MedCategory | ''
  side: 'R' | 'L' | 'both' | ''
  detail: string
  accessId: string
  rate?: string

  priority: TriagePriority
  dateTime: string

  description: string
}

export interface TC3Medication {
  id: string
  name: string
  dose: string
  route: MedRoute
  time: string
  category: MedCategory
}

export interface TC3VitalSet {
  id: string
  time: string
  pulse: string
  pulseLocation: string
  bp: string
  rr: string
  spo2: string
  avpu: AVPU | ''
  painScale: string
  temp: string
  tempRoute: 'oral' | 'rectal' | ''
  gcs: { eye: number; verbal: number; motor: number } | null
}

export interface TC3Card {
  id: string
  createdAt: string

  casualty: {
    battleRosterNo: string
    lastName: string
    firstName: string
    last4: string
    unit: string
    sex: 'M' | 'F' | ''
    bloodType: BloodType
    service: string
    allergies: string
    ht: string
    wt: string
    lmp: string
    dateTimeOfInjury: string
    dateTimeOfTreatment: string
  }

  mechanism: {
    types: MechanismType[]
    otherDescription: string
  }

  markers: TC3Marker[]

  injuries: TC3Injury[]
  procedures: TC3Procedure[]

  march: {
    massiveHemorrhage: {
      tourniquets: TC3Tourniquet[]
      hemostatics: TC3Hemostatic[]
    }
    airway: {
      intact: boolean
      npa: boolean
      cric: boolean
      ett: boolean
      supraglottic: boolean
      chinLift: boolean
      airwayType: string
    }
    respiration: {
      needleDecomp: { performed: boolean; side: NeedleDecompSide; markerId?: string }
      chestSeal: { applied: boolean; side: NeedleDecompSide; markerId?: string }
      chestTube: boolean
      o2: boolean
      o2Method: string
    }
    circulation: {
      ivAccess: TC3IVAccess[]
      fluids: { type: string; volume: string; route: MedRoute; time: string; markerId?: string }[]
      bloodProducts: { type: string; volume: string; route: MedRoute; time: string; markerId?: string }[]
    }
  }

  medications: TC3Medication[]

  vitals: TC3VitalSet[]

  evacuation: {
    priority: EvacPriority
  }

  triage: TriageCategory

  other: {
    combatPillPack: boolean
    eyeShield: { applied: boolean; side: 'R' | 'L' | 'both' | '' }
    splint: boolean
    hypothermiaPrevention: { applied: boolean; type: string }
  }

  firstResponder: {
    lastName: string
    firstName: string
    last4: string
  }

  notes: string
}

export interface TC3QueueEntry {
  card: TC3Card
  queuedAt: string
}

export type TC3Section =
  | 'casualty'
  | 'mechanism'
  | 'injuries'
  | 'treatments'
  | 'medications'
  | 'vitals'
  | 'evacuation'

export const TC3_SECTIONS: { id: TC3Section; label: string; icon: string }[] = [
  { id: 'casualty', label: 'Casualty Info', icon: 'user' },
  { id: 'mechanism', label: 'Mechanism of Injury', icon: 'zap' },
  { id: 'injuries', label: 'Injuries', icon: 'target' },
  { id: 'treatments', label: 'Treatments', icon: 'activity' },
  { id: 'medications', label: 'Medications', icon: 'pill' },
  { id: 'vitals', label: 'Vital Signs', icon: 'heart-pulse' },
  { id: 'evacuation', label: 'Evacuation', icon: 'truck' },
]

export const TC3_WIZARD_PAGES: { id: string; label: string }[] = [
  { id: 'front', label: 'TC3 Card (Front)' },
  { id: 'back', label: 'TC3 Card (Back)' },
]
