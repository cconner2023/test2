import { useState } from 'react'
import { clusterLabel } from '../../Utilities/clusterLabel'
import { formatMedicName, HQ_SUB_CLUSTER_ID } from '../Settings/Supervisor/supervisorHelpers'
import { TreeRowCount } from '@/Components/primitives/TreeRow'
import { PersonnelRow, PersonnelGroupBand } from '@/Components/primitives/PersonnelRow'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { TrainingSubordinateNode } from './TrainingSubordinateNode'
import type { ChildClinicCard } from '../../Hooks/useEchelonSummaries'
import type { SoldierReadinessEntry } from '../Settings/Supervisor/supervisorHelpers'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { TreeSelection } from './trainingSubject'

interface TrainingScopeTreeProps {
  medics: ClinicMedic[]
  clinicName?: string | null
  statById: Map<string, SoldierReadinessEntry>
  selection: TreeSelection
  onSelect: (selection: TreeSelection) => void
  childClusters?: ChildClinicCard[]
}

const HQ_GROUP_ID = HQ_SUB_CLUSTER_ID

export function TrainingScopeTree({
  medics,
  clinicName,
  statById,
  selection,
  onSelect,
  childClusters = [],
}: TrainingScopeTreeProps) {
  const [rootCollapsed, setRootCollapsed] = useState(false)
  const [echelonCollapsed, setEchelonCollapsed] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())

  const { subClusters } = useSubClusters()

  const sortedMedics = [...medics]
    .sort((a, b) => {
      const ae = !!statById.get(a.id)?.exempt
      const be = !!statById.get(b.id)?.exempt
      if (ae !== be) return ae ? 1 : -1
      const ar = statById.get(a.id)?.readinessPercent ?? 0
      const br = statById.get(b.id)?.readinessPercent ?? 0
      if (ar !== br) return ar - br
      return formatMedicName(a).localeCompare(formatMedicName(b))
    })

  const knownIds = new Set(subClusters.map(s => s.id))
  const groups: { id: string; name: string; medics: ClinicMedic[] }[] = [
    { id: HQ_GROUP_ID, name: 'HQ / Unassigned', medics: [] },
    ...subClusters.map(s => ({ id: s.id, name: s.name, medics: [] as ClinicMedic[] })),
  ]
  const groupById = new Map(groups.map(g => [g.id, g]))
  for (const m of sortedMedics) {
    const key = m.subClusterId && knownIds.has(m.subClusterId) ? m.subClusterId : HQ_GROUP_ID
    groupById.get(key)!.medics.push(m)
  }
  const grouped = subClusters.length > 0

  const toggleGroup = (id: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const rootOpen = !rootCollapsed

  const renderSoldier = (medic: ClinicMedic) => {
    const loan = medic.isLoanedIn
      ? `Loaned in${medic.clinicName ? ` from ${clusterLabel(medic.clinicId, medic.clinicName)}` : ''}`
      : medic.surrogateClinicId ? 'Loaned out' : null
    return (
      <PersonnelRow
        key={medic.id}
        bandDepth={grouped ? 1 : 0}
        name={formatMedicName(medic)}
        sub={[medic.credential, loan].filter(Boolean).join(' · ') || undefined}
        selected={selection.type === 'soldier' && selection.soldierId === medic.id}
        onClick={() => onSelect({ type: 'soldier', soldierId: medic.id })}
      />
    )
  }

  return (
    <div>
      <PersonnelGroupBand
        label={clinicName ?? 'My Cluster'}
        expanded={rootOpen}
        onToggle={() => setRootCollapsed(!rootCollapsed)}
        selected={selection.type === 'cluster'}
        onSelect={() => onSelect({ type: 'cluster' })}
      />

      {rootOpen && !grouped && sortedMedics.map(m => renderSoldier(m))}

      {rootOpen && grouped && groups.map(group => {
        const collapsed = collapsedGroups.has(group.id)
        return (
          <div key={group.id}>
            <PersonnelGroupBand
              depth={1}
              label={group.name}
              expanded={!collapsed}
              onToggle={() => toggleGroup(group.id)}
              selected={selection.type === 'sub-cluster' && selection.subClusterId === group.id}
              onSelect={() => onSelect({ type: 'sub-cluster', subClusterId: group.id, name: group.name })}
            />
            {!collapsed && group.medics.map(m => renderSoldier(m))}
          </div>
        )
      })}

      {childClusters.length > 0 && (
        <>
          <PersonnelGroupBand
            label="Subordinate Clusters"
            expanded={!echelonCollapsed}
            onToggle={() => setEchelonCollapsed(!echelonCollapsed)}
            trailing={<TreeRowCount>{childClusters.length}</TreeRowCount>}
          />
          {!echelonCollapsed && childClusters.map(card => (
            <TrainingSubordinateNode
              key={card.clinicId}
              card={card}
              selection={selection}
              onSelect={onSelect}
            />
          ))}
        </>
      )}
    </div>
  )
}
