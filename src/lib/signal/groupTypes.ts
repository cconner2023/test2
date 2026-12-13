
export interface GroupInfo {
  groupId: string
  name: string
  clinicId: string
  createdBy: string
  createdAt: string
  memberCount: number
  systemType?: 'calendar' | 'system' | 'oncall' | null
  keyEpoch?: number
}

const ENC_PREFIX = 'genc:'

export function displayGroupName(name: string | null | undefined): string {
  if (!name) return 'Group'
  return name.startsWith(ENC_PREFIX) ? 'Group' : name
}

export interface GroupMember {
  userId: string
  role: 'admin' | 'member'
  joinedAt: string
  firstName: string | null
  lastName: string | null
  rank: string | null
  avatarId: string | null
}
