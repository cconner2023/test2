import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../../Hooks/useAuth'
import { listLineOncallRosters, type LineOncallSummary } from '../../lib/oncallService'
import { getWarmLineRosters, setWarmLineRosters } from '../../lib/messagingSettingsWarm'
import { IntakeMintSection } from './IntakeMintSection'
import { LineOncallRow } from './LineOncallRow'
import { PageSectionHeader, SectionCard } from '@/Components/primitives/Section'

export function MessagingOncallSettings() {
  const { clinicId: assignedClinicId, supervisingClinicId, isSupervisorRole } = useAuth()
  const clinicId = supervisingClinicId ?? assignedClinicId

  const [lineRosters, setLineRosters] = useState<LineOncallSummary[]>(() => getWarmLineRosters(clinicId) ?? [])

  const loadLines = useCallback(async () => {
    if (!clinicId) { setLineRosters([]); return }
    const res = await listLineOncallRosters(clinicId)
    if (!res.ok) return
    setLineRosters(res.data)
    setWarmLineRosters(clinicId, res.data)
  }, [clinicId])

  const refresh = useCallback(() => { void loadLines() }, [loadLines])

  useEffect(() => { refresh() }, [refresh])

  const dutyLines = lineRosters.filter((l) => l.oncallEnabled || l.messageEnabled)
  const showLineCards = !!(isSupervisorRole && clinicId)

  return (
    <>
      {showLineCards && clinicId && (
        <IntakeMintSection clinicId={clinicId} onLinesChanged={refresh} />
      )}

      {!showLineCards && dutyLines.length > 0 && (
        <section>
          <PageSectionHeader>On-call</PageSectionHeader>

          <SectionCard>
            {dutyLines.map((line, i) => (
              <LineOncallRow
                key={line.id}
                credentialId={line.id}
                label={line.name}
                memberCount={line.memberCount}
                oncallCount={line.oncallCount}
                divided={i > 0}
                onChanged={refresh}
              />
            ))}
          </SectionCard>
        </section>
      )}
    </>
  )
}
