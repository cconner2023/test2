import { SELF_LEVEL, SUBORDINATE_LEVEL } from './iso/echelonScene'

export type TreeSelection =
  | { type: 'cluster' }
  | { type: 'sub-cluster'; subClusterId: string; name: string }
  | { type: 'soldier'; soldierId: string }
  | { type: 'child-cluster'; clinicId: string; name: string }
  | {
      type: 'child-soldier'
      clinicId: string
      soldier: {
        id: string
        name: string
        firstName: string | null
        lastName: string | null
        credential: string | null
        avatarId: string | null
      }
    }

export function subjectKey(subject: TreeSelection): string {
  switch (subject.type) {
    case 'cluster': return 'cluster'
    case 'sub-cluster': return `sub:${subject.subClusterId}`
    case 'soldier': return `sol:${subject.soldierId}`
    case 'child-cluster': return `child:${subject.clinicId}`
    case 'child-soldier': return `child:${subject.clinicId}:${subject.soldier.id}`
  }
}

export function subjectClinicId(subject: TreeSelection): string | null {
  return subject.type === 'child-cluster' || subject.type === 'child-soldier' ? subject.clinicId : null
}

export function isChildSubject(subject: TreeSelection): boolean {
  return subject.type === 'child-cluster' || subject.type === 'child-soldier'
}

export function subjectLevel(subject: TreeSelection): number {
  return isChildSubject(subject) ? SUBORDINATE_LEVEL : SELF_LEVEL
}
