import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { getWarmLines, setWarmLines } from '../lib/messagingSettingsWarm'
import { listIntakeLines } from '../lib/eventIntakeService'

const anyOutbound = (lines: Parameters<typeof setWarmLines>[1]): boolean =>
  (lines ?? []).some(l => l.outbound_enabled === true)

export function useOutboundAllowed(active: boolean): boolean {
  const clinicId = useAuthStore(s => s.clinicId)
  const [allowed, setAllowed] = useState(() => anyOutbound(getWarmLines(clinicId) ?? null))

  useEffect(() => {
    if (!active || !clinicId) return
    const warm = getWarmLines(clinicId)
    if (warm !== undefined) { setAllowed(anyOutbound(warm)); return }
    let alive = true
    void listIntakeLines(clinicId).then(res => {
      if (!alive || !res.ok) return
      setWarmLines(clinicId, res.data)
      setAllowed(anyOutbound(res.data))
    })
    return () => { alive = false }
  }, [active, clinicId])

  return allowed
}
