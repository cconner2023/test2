export interface StepResult {
  stepNumber: string
  result: 'GO' | 'NO_GO' | null
}

export interface SupervisorTestRecord {
  id: string
  supervisorId: string
  supervisorName: string
  medicId: string
  medicName: string
  taskNumber: string
  taskTitle: string
  stepResults: StepResult[]
  overallResult: 'PASS' | 'FAIL'
  testDate: string
  notes?: string
}

export interface VoicemailGreeting {
  enc: string
  mime: string
  dur: number
}

export type AvatarBlob =
  | { store: 'r2'; k: string; ak: string; mime: string }
  | { store?: undefined; enc: string; mime: string }

export interface ClinicMedic {
  id: string
  firstName: string | null
  lastName: string | null
  middleInitial: string | null
  rank: string | null
  credential: string | null
  avatarId: string | null
  avatarBlob?: AvatarBlob | null
  voicemailGreeting?: VoicemailGreeting | null
  roles?: string[]
  clinicId?: string
  clinicName?: string
  surrogateClinicId?: string | null
  subClusterId?: string | null
  isLoanedIn?: boolean
  outsideFromLabel?: string | null
}
