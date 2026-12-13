
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'

export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000001'

export const SYSTEM_DEVICE_ID = 'primary'

export const SYSTEM_PEER_PROFILE: ClinicMedic = {
  id: SYSTEM_USER_ID,
  firstName: 'System',
  lastName: null,
  middleInitial: null,
  rank: null,
  credential: null,
  avatarId: null,
}
