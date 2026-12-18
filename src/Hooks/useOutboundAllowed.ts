import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { getWarmLines } from '../lib/messagingSettingsWarm'
import { getOutboundAllowed } from '../lib/oncallService'

const anyOutbound = (lines: ReturnType<typeof getWarmLines>): boolean =>
  (lines ?? []).some(l => l.outbound_enabled === true)

export function useOutboundAllowed(active: boolean): boolean {
  const clinicId = useAuthStore(s => s.clinicId)
  const [allowed, setAllowed] = useState(() => anyOutbound(getWarmLines(clinicId)))

  useEffect(() => {
    if (!active || !clinicId) return
    let alive = true
    void getOutboundAllowed().then(res => {
      if (alive && res.ok) setAllowed(res.data)
    })
    return () => { alive = false }
  }, [active, clinicId])

  return allowed
}
