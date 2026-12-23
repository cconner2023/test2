import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { getWarmLines } from '../lib/messagingSettingsWarm'
import { getOutboundAllowed } from '../lib/oncallService'

const anyOutbound = (lines: ReturnType<typeof getWarmLines>): boolean =>
  (lines ?? []).some(l => l.outbound_enabled === true)

const lastKnown = new Map<string, boolean>()
const RETRY_MS = [1_000, 3_000, 10_000]

const knownOutbound = (clinicId: string | null): boolean =>
  (clinicId ? lastKnown.get(clinicId) : undefined) ?? anyOutbound(getWarmLines(clinicId))

export function useOutboundAllowed(active: boolean): boolean {
  const clinicId = useAuthStore(s => s.clinicId)
  const [allowed, setAllowed] = useState(() => knownOutbound(clinicId))

  useEffect(() => {
    if (!active || !clinicId) return
    let alive = true
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    setAllowed(knownOutbound(clinicId))
    const check = async (attempt: number) => {
      const res = await getOutboundAllowed()
      if (!alive || settled) return
      if (res.ok) {
        settled = true
        clearTimeout(timer)
        lastKnown.set(clinicId, res.data)
        setAllowed(res.data)
        return
      }
      const delay = RETRY_MS[attempt]
      if (delay !== undefined) timer = setTimeout(() => void check(attempt + 1), delay)
    }
    const onOnline = () => {
      if (settled) return
      clearTimeout(timer)
      void check(0)
    }
    window.addEventListener('online', onOnline)
    void check(0)
    return () => {
      alive = false
      clearTimeout(timer)
      window.removeEventListener('online', onOnline)
    }
  }, [active, clinicId])

  return allowed
}
