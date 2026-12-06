import { TrainingTimeline } from '../Settings/Supervisor/TrainingTimeline'
import type { TrainingActivityWeek } from '../Settings/Supervisor/supervisorHelpers'

type Series = 'evaluated' | 'ran'

export interface TrainingRailHeadProps {
  weeks?: TrainingActivityWeek[]
  series?: Series[]
  onSelectWeek?: (start: number) => void
  selectedWeek?: number | null
}

const BOTH: Series[] = ['evaluated', 'ran']

export function TrainingRailHead({
  weeks,
  series,
  onSelectWeek,
  selectedWeek,
}: TrainingRailHeadProps) {
  const plotted = series ?? BOTH
  const activity = weeks && weeks.some(w => plotted.reduce((sum, s) => sum + w[s], 0) > 0)
    ? weeks
    : null
  if (!activity) return null

  return (
    <div className="border-b border-primary/10">
      <TrainingTimeline
        weeks={activity}
        height={56}
        series={series}
        bare
        onSelectWeek={onSelectWeek}
        selectedStart={selectedWeek}
      />
    </div>
  )
}
