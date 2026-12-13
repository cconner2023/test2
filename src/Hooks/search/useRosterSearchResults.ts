import { Shield } from 'lucide-react';
import { useMemo } from 'react'
import { useAuth } from '../useAuth'
import { useClinicMedics } from '../useClinicMedics'
import { formatMedicName } from '../../Components/Settings/Supervisor/supervisorHelpers'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { SearchResultType } from '../../Types/CatTypes'

const MAX_RESULTS = 20

export function useRosterSearchResults(query: string): SearchResultType[] {
    const { user, profile, roles, isSupervisorRole, clinicId, supervisingClinicId } = useAuth()
    const { medics: allMedics } = useClinicMedics()
    const q = query.trim().toLowerCase()
    const rosterClinicId = supervisingClinicId ?? clinicId

    const roster = useMemo<ClinicMedic[]>(() => {
        if (!isSupervisorRole) return []
        const base = !rosterClinicId
            ? allMedics
            : allMedics.filter(m => !m.clinicId || m.clinicId === rosterClinicId || m.surrogateClinicId === rosterClinicId)
        if (!user || base.some(m => m.id === user.id)) return base
        return [...base, {
            id: user.id,
            firstName: profile.firstName ?? null,
            lastName: profile.lastName ?? null,
            middleInitial: profile.middleInitial ?? null,
            rank: profile.rank ?? null,
            credential: profile.credential ?? null,
            avatarId: null,
            roles,
        }]
    }, [isSupervisorRole, allMedics, rosterClinicId, user, profile.firstName, profile.lastName, profile.middleInitial, profile.rank, profile.credential, roles])

    return useMemo(() => {
        if (!isSupervisorRole || !q) return []
        const out: SearchResultType[] = []
        for (const m of roster) {
            if (out.length >= MAX_RESULTS) break
            const fields = [`${m.firstName ?? ''} ${m.lastName ?? ''}`, `${m.lastName ?? ''} ${m.firstName ?? ''}`, m.rank, m.credential]
            if (!fields.some(f => (f ?? '').toLowerCase().includes(q))) continue
            out.push({
                type: 'roster-member',
                id: `ros:${m.id}`,
                icon: Shield,
                text: formatMedicName(m),
                data: { memberId: m.id, subtitle: [m.credential, m.clinicName].filter(Boolean).join(' · ') || undefined },
            })
        }
        return out
    }, [isSupervisorRole, q, roster])
}
