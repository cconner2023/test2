import { FillBar } from '@/Components/primitives/FillBar'
import { TreeRow } from '@/Components/primitives/TreeRow'
import { TrainingTimeline } from './TrainingTimeline'
import type { IctlCategoryRow, TrainingActivityWeek } from './supervisorHelpers'

interface TrainingViewProps {
  rows: IctlCategoryRow[]
  activity?: TrainingActivityWeek[]
  onSelectCategory?: (areaName: string) => void
  onSelectWeek?: (start: number) => void
  selectedWeek?: number | null
  asOf?: string
}

export function TrainingView({
  rows,
  activity,
  onSelectCategory,
  onSelectWeek,
  selectedWeek,
  asOf,
}: TrainingViewProps) {
  return (
    <div className="space-y-5">
      {activity && (
        <TrainingTimeline
          weeks={activity}
          onSelectWeek={onSelectWeek}
          selectedStart={selectedWeek}
        />
      )}

      {rows.length > 0 && (
        <div>
          <div>
            {rows.map((row) => (
              <TreeRow
                key={row.areaName}
                title={row.areaName}
                onTap={onSelectCategory ? () => onSelectCategory(row.areaName) : undefined}
                trailing={
                  <FillBar
                    percent={row.pct}
                    value={`${row.passed} / ${row.total}`}
                    valueWidth="w-14"
                    className="w-28 shrink-0"
                  />
                }
              />
            ))}
          </div>
          {asOf && <p className="text-[9pt] text-tertiary mt-1.5 px-1">As of {asOf}</p>}
        </div>
      )}
    </div>
  )
}
