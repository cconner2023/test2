import { User, Building2, MapPin } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../../stores/useAuthStore'
import { useInvalidation } from '../../stores/useInvalidationStore'
import { listAllUsers, listClinics, listLocations } from '../../lib/adminService'
import type { AdminUser, AdminClinic, AdminLocation } from '../../lib/adminService'
import type { SearchResultType } from '../../Types/CatTypes'

const MAX_RESULTS = 20

const fullName = (u: AdminUser) => [u.first_name, u.last_name].filter(Boolean).join(' ') || u.email || 'User'

const userMatches = (u: AdminUser, q: string) =>
    [`${u.first_name ?? ''} ${u.last_name ?? ''}`, u.email, u.rank, u.uic, u.clinic_name]
        .some(f => (f ?? '').toLowerCase().includes(q))

interface AdminData {
    users: AdminUser[]
    clinics: AdminClinic[]
    locations: AdminLocation[]
}

const EMPTY: AdminData = { users: [], clinics: [], locations: [] }

export function useAdminSearchResults(query: string): SearchResultType[] {
    const isDevRole = useAuthStore(s => s.isDevRole)
    const q = query.trim().toLowerCase()
    const active = isDevRole && q.length > 0
    const gen = useInvalidation('users', 'clinics', 'locations')
    const [data, setData] = useState<AdminData>(EMPTY)

    useEffect(() => {
        if (!active) return
        let cancelled = false
        Promise.all([listAllUsers(), listClinics(), listLocations()])
            .then(([users, clinics, locations]) => { if (!cancelled) setData({ users, clinics, locations }) })
            .catch(() => {})
        return () => { cancelled = true }
    }, [active, gen])

    return useMemo(() => {
        if (!active) return []
        const locationsById = new Map(data.locations.map(l => [l.id, l]))
        const out: SearchResultType[] = []

        for (const u of data.users) {
            if (out.length >= MAX_RESULTS) return out
            if (!userMatches(u, q)) continue
            out.push({
                type: 'admin-user',
                id: `adm:user:${u.id}`,
                icon: User,
                text: fullName(u),
                data: { adminId: u.id, subtitle: [u.rank, u.clinic_name].filter(Boolean).join(' · ') || undefined },
            })
        }

        for (const c of data.clinics) {
            if (out.length >= MAX_RESULTS) return out
            const locName = (c.location_id ? locationsById.get(c.location_id)?.display_name : null) ?? ''
            if (!c.name.toLowerCase().includes(q) && !locName.toLowerCase().includes(q)) continue
            out.push({
                type: 'admin-clinic',
                id: `adm:clinic:${c.id}`,
                icon: Building2,
                text: c.name,
                data: { adminId: c.id, subtitle: locName || undefined },
            })
        }

        for (const l of data.locations) {
            if (out.length >= MAX_RESULTS) return out
            const fields = [l.display_name, l.installation, l.sub_area, l.command, l.country_code]
            if (!fields.some(f => (f ?? '').toLowerCase().includes(q))) continue
            out.push({
                type: 'admin-location',
                id: `adm:location:${l.id}`,
                icon: MapPin,
                text: l.display_name,
                data: { adminId: l.id, subtitle: [l.installation, l.command].filter(Boolean).join(' · ') || undefined },
            })
        }

        return out
    }, [active, q, data])
}
