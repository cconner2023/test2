import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import type { ClinicMedic, AvatarBlob, VoicemailGreeting } from '../Types/SupervisorTestTypes'

const logger = createLogger('PeerLookup')

export async function fetchProfileById(id: string): Promise<ClinicMedic | null> {
  try {
    const { data, error } = await supabase.rpc('fetch_profiles_by_ids', { user_ids: [id] })
    if (error || !data || data.length === 0) return null
    const p = data[0] as {
      id: string
      first_name: string | null
      last_name: string | null
      middle_initial: string | null
      rank: string | null
      credential: string | null
      avatar_id: string | null
      clinic_id: string | null
      clinic_name: string | null
      voicemail_greeting: VoicemailGreeting | null
      avatar_blob: AvatarBlob | null
      avatar_ref: AvatarBlob | null
    }
    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      middleInitial: p.middle_initial,
      rank: p.rank,
      credential: p.credential,
      avatarId: p.avatar_id ?? null,
      avatarBlob: p.avatar_ref ?? p.avatar_blob ?? null,
      clinicId: p.clinic_id ?? undefined,
      clinicName: p.clinic_name ?? undefined,
      voicemailGreeting: p.voicemail_greeting ?? null,
    }
  } catch (e) {
    logger.warn('fetchProfileById error:', e instanceof Error ? e.message : e)
    return null
  }
}
