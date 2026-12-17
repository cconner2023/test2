import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { useEffect, useState } from 'react'
import { clusterLabel } from '../../Utilities/clusterLabel'
import { PersonnelRow, PersonnelGroupBand } from '@/Components/primitives/PersonnelRow'
import type { TreeSelection } from './trainingSubject'
import { clinicMemberName } from '../Settings/Supervisor/supervisorHelpers'
import { listClinicMembers, type ClinicMember } from '../../lib/supervisorService'
import type { ChildClinicCard } from '../../Hooks/useEchelonSummaries'

export function TrainingSubordinateNode({
  card,
  selection,
  onSelect,
}: {
  card: ChildClinicCard
  selection: TreeSelection
  onSelect: (selection: TreeSelection) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [members, setMembers] = useState<ClinicMember[] | null>(null)

  useEffect(() => {
    if (!expanded || members) return
    let cancelled = false
    listClinicMembers(card.clinicId).then((res) => {
      if (cancelled || !res.success) return
      setMembers(res.members)
    })
    return () => { cancelled = true }
  }, [expanded, members, card.clinicId])

  const byUser = new Map((card.summary?.soldiers ?? []).map((s) => [s.user_id, s]))

  const rows = [...(members ?? [])].sort((a, b) => {
    const ra = byUser.get(a.id)
    const rb = byUser.get(b.id)
    if (!!ra?.exempt !== !!rb?.exempt) return ra?.exempt ? 1 : -1
    const ar = ra?.readiness_pct ?? 0
    const br = rb?.readiness_pct ?? 0
    return ar - br || clinicMemberName(a).localeCompare(clinicMemberName(b))
  })

  return (
    <div>
      <PersonnelGroupBand
        depth={1}
        label={clusterLabel(card.clinicId, card.clinicName)}
        expanded={expanded}
        onToggle={() => setExpanded(!expanded)}
        selected={selection.type === 'child-cluster' && selection.clinicId === card.clinicId}
        onSelect={() => onSelect({ type: 'child-cluster', clinicId: card.clinicId, name: card.clinicName })}
      />
      {expanded && members === null && (
        <SkeletonRows count={2} variant="text" divided={false} />
      )}
      {expanded && members !== null && rows.length === 0 && (
        <p className="text-[9pt] text-tertiary py-2 pl-[62px] pr-4">No members assigned.</p>
      )}
      {expanded && rows.map((m) => (
        <PersonnelRow
          key={m.id}
          bandDepth={1}
          name={clinicMemberName(m)}
          sub={m.credential}
          selected={selection.type === 'child-soldier' && selection.soldier.id === m.id}
          onClick={() => onSelect({
            type: 'child-soldier',
            clinicId: card.clinicId,
            soldier: {
              id: m.id,
              name: clinicMemberName(m),
              firstName: m.first_name,
              lastName: m.last_name,
              credential: m.credential,
              avatarId: m.avatar_id,
            },
          })}
        />
      ))}
    </div>
  )
}
