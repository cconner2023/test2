import { useState } from 'react'
import { ToggleSwitch } from './ToggleSwitch'
import { HQ_SCOPE_ID, type IntakeLineScope } from '../../lib/eventIntakeService'
import type { SubCluster } from '../../lib/subClusterService'

interface Props {
  initial: IntakeLineScope
  subClusters: SubCluster[]
  onChange: (scope: IntakeLineScope) => void
}

export function IntakeLineScopeEditor({ initial, subClusters, onChange }: Props) {
  const rows = [{ id: HQ_SCOPE_ID, name: 'HQ / unassigned' }, ...subClusters]

  const [selected, setSelected] = useState<string[]>(() =>
    initial.scopeMode === 'cluster' ? rows.map((r) => r.id) : initial.subClusters,
  )

  const known = new Set(rows.map((r) => r.id))
  const orphaned = selected.filter((id) => !known.has(id))
  const all = rows.length > 0 && rows.every((r) => selected.includes(r.id))

  const emit = (next: string[]) => {
    setSelected(next)
    const complete = rows.length > 0 && rows.every((r) => next.includes(r.id))
    onChange(
      complete
        ? { scopeMode: 'cluster', subClusters: [], members: initial.members }
        : { scopeMode: 'sub_clusters', subClusters: next, members: initial.members },
    )
  }

  return (
    <div className="px-3 py-2">
      {rows.map((row, i) => {
        const checked = selected.includes(row.id)
        return (
          <button
            key={row.id}
            type="button"
            onClick={() => emit(checked ? selected.filter((id) => id !== row.id) : [...selected, row.id])}
            className={`flex items-center gap-3 w-full py-2.5 px-1 transition-colors hover:bg-themeblue3/5 ${
              i > 0 ? 'border-t border-tertiary/10' : ''
            }`}
          >
            <span className={`flex-1 min-w-0 text-left text-[10pt] font-medium truncate ${
              checked ? 'text-primary' : 'text-tertiary'
            }`}>
              {row.name}
            </span>
            <ToggleSwitch checked={checked} />
          </button>
        )
      })}

      {all && (
        <p className="text-[9pt] text-tertiary px-1 pt-2">
          Everyone in the cluster receives contact on this line.
        </p>
      )}

      {orphaned.length > 0 && (
        <p className="text-[9pt] text-tertiary/70 px-1 pt-2">
          {orphaned.length} scoped sub-unit{orphaned.length === 1 ? '' : 's'} no longer exist
          {orphaned.length === 1 ? 's' : ''} — reaches nobody until re-scoped.
        </p>
      )}

      {initial.members.length > 0 && (
        <p className="text-[9pt] text-tertiary/70 px-1 pt-2">
          Plus {initial.members.length} named member{initial.members.length === 1 ? '' : 's'}, kept as-is.
        </p>
      )}
    </div>
  )
}
