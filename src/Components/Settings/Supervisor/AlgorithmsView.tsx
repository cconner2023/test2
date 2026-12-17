import { ChevronRight } from 'lucide-react'
import { useRowDensity } from '@/Components/primitives/rowDensity'
import { TrainingTimeline } from './TrainingTimeline'
import type { EncounterCategoryRollup, TrainingActivityWeek } from './supervisorHelpers'

interface AlgorithmsViewProps {
  weeks: TrainingActivityWeek[]
  categories: EncounterCategoryRollup[]
  category?: string | null
  onSelectCategory?: (category: string) => void
}

export function AlgorithmsView({
  weeks,
  categories,
  category = null,
  onSelectCategory,
}: AlgorithmsViewProps) {
  const { insetL, trailingInset } = useRowDensity()
  const logged = categories.filter(c => c.count > 0)
  const open = category ? logged.find(c => c.category === category) : null

  if (open) {
    const algorithms = open.algorithms.filter(a => a.count > 0)
    return (
      <div className="space-y-5">
        <div>
          {algorithms.map(a => (
            <div
              key={a.id}
              className={`w-full flex items-center gap-3 ${insetL} ${trailingInset} py-3
                border-t border-tertiary/8 first:border-t-0`}
            >
              <span className="text-[9pt] font-medium text-tertiary shrink-0 w-10">{a.id}</span>
              <span className="text-sm text-primary min-w-0 truncate flex-1">{a.name}</span>
              {a.today > 0 && (
                <span className="text-[9pt] text-themeblue2 shrink-0 tabular-nums">
                  {a.today} today
                </span>
              )}
              <span className="text-[10pt] text-primary tabular-nums shrink-0 w-8 text-right">
                {a.count}
              </span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const hasWeeks = weeks.some(w => w.ran > 0)

  if (!hasWeeks && logged.length === 0) {
    return <p className="text-sm text-tertiary text-center py-12">No algorithms logged</p>
  }

  return (
    <div className="space-y-5">
      {hasWeeks && (
        <TrainingTimeline weeks={weeks} series={['ran']} />
      )}

      {logged.length > 0 && (
        <div>
          {logged.map(c => (
            <button
              key={c.category}
              onClick={() => onSelectCategory?.(c.category)}
              disabled={!onSelectCategory}
              className={`w-full flex items-center gap-3 ${insetL} ${trailingInset} py-3 text-left transition-all
                hover:bg-themeblue2/5 active:scale-95 disabled:active:scale-100
                border-t border-tertiary/8 first:border-t-0`}
            >
              <span className="text-sm text-primary min-w-0 truncate flex-1">{c.category}</span>
              {c.today > 0 && (
                <span className="text-[9pt] text-themeblue2 shrink-0 tabular-nums">
                  {c.today} today
                </span>
              )}
              <span className="text-[10pt] text-primary tabular-nums shrink-0 w-8 text-right">
                {c.count}
              </span>
              {onSelectCategory && <ChevronRight size={16} className="text-tertiary shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
