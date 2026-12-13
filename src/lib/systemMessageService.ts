
import { supabase } from './supabase'
import { callRpc, type Result } from './result'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('SystemMessageService')

export interface ClinicSystemGroupResult {
  groupId: string
}

export async function getOrCreateClinicSystemGroup(
  clinicId: string,
): Promise<Result<ClinicSystemGroupResult>> {
  return callRpc<ClinicSystemGroupResult>(
    () => supabase.rpc('get_or_create_clinic_system_group', { p_clinic_id: clinicId }),
    'getOrCreateClinicSystemGroup', logger,
  )
}
