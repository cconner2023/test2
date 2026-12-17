import { User, Building2, MapPin } from 'lucide-react';
import { useMemo } from 'react'
import { useAuthStore } from '../../stores/useAuthStore'
import { useAdminLists } from '../useAdminLists'
import { adminUserName, clinicMatches, locationMatches, userMatches } from '../../lib/adminModel'
import type { SearchResultType } from '../../Types/CatTypes'

const MAX_RESULTS = 20

export function useAdminSearchResults(query: string): SearchResultType[] {
    const isDevRole = useAuthStore(s => s.isDevRole)
    const q = query.trim().toLowerCase()
    const active = isDevRole && q.length > 0
    const data = useAdminLists(active)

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
                text: adminUserName(u),
                data: { adminId: u.id, subtitle: [u.rank, u.clinic_name].filter(Boolean).join(' · ') || undefined },
            })
        }

        for (const c of data.clinics) {
            if (out.length >= MAX_RESULTS) return out
            const locName = (c.location_id ? locationsById.get(c.location_id)?.display_name : null) ?? ''
            if (!clinicMatches(c, q, locName)) continue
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
            if (!locationMatches(l, q)) continue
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
