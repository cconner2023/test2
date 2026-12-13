import { useCallback, useMemo } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { useClinicMedics } from './useClinicMedics'
import { useAvatar } from '../Utilities/AvatarContext'
import { SYSTEM_USER_ID } from '../lib/signal/systemIdentity'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'

export interface MessageRosterOptions {
  includeSelf?: boolean
  selfLabel?: string
  excludeIds?: string[]
  extraPeers?: ClinicMedic[]
  conversations?: Record<string, DecryptedSignalMessage[]>
}

export interface MessageRoster {
  roster: ClinicMedic[]
  selfMedic: ClinicMedic | null
  applyFilter: (query: string) => ClinicMedic[]
}

export function useMessageRoster(options: MessageRosterOptions = {}): MessageRoster {
  const { includeSelf = false, selfLabel = 'You', excludeIds, extraPeers, conversations } = options
  const { medics } = useClinicMedics()
  const userId = useAuthStore(s => s.user?.id ?? null)
  const { currentAvatar } = useAvatar()

  const selfMedic = useMemo<ClinicMedic | null>(() => {
    if (!userId) return null
    return { id: userId, firstName: null, lastName: selfLabel, middleInitial: null, rank: null, credential: null, avatarId: currentAvatar.id }
  }, [userId, selfLabel, currentAvatar.id])

  const roster = useMemo<ClinicMedic[]>(() => {
    const excluded = new Set(excludeIds ?? [])
    const seen = new Set<string>()
    const out: ClinicMedic[] = []
    const push = (m: ClinicMedic) => {
      if (m.id === SYSTEM_USER_ID || excluded.has(m.id) || seen.has(m.id)) return
      seen.add(m.id)
      out.push(m)
    }
    if (includeSelf && selfMedic) push(selfMedic)
    for (const m of extraPeers ?? []) push(m)
    for (const m of medics) {
      if (selfMedic && m.id === selfMedic.id) continue
      push(m)
    }
    if (conversations) {
      const selfId = selfMedic?.id
      out.sort((a, b) => {
        if (a.id === selfId) return -1
        if (b.id === selfId) return 1
        const aHas = conversations[a.id]?.length ? 1 : 0
        const bHas = conversations[b.id]?.length ? 1 : 0
        if (aHas !== bHas) return bHas - aHas
        return (a.lastName ?? '').localeCompare(b.lastName ?? '')
      })
    }
    return out
  }, [includeSelf, selfMedic, extraPeers, medics, excludeIds, conversations])

  const applyFilter = useCallback((query: string): ClinicMedic[] => {
    const q = query.trim().toLowerCase()
    if (!q) return roster
    return roster.filter(m =>
      m.id.toLowerCase() === q ||
      (m.firstName ?? '').toLowerCase().includes(q) ||
      (m.lastName ?? '').toLowerCase().includes(q) ||
      (m.rank ?? '').toLowerCase().includes(q) ||
      [m.rank, m.lastName].filter(Boolean).join(' ').toLowerCase().includes(q)
    )
  }, [roster])

  return { roster, selfMedic, applyFilter }
}
