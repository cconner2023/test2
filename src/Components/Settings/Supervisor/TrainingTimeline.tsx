import { useMemo } from 'react'
import { weekAxisLabel, type TrainingActivityWeek } from './supervisorHelpers'

type Series = 'evaluated' | 'ran'

const SERIES_STYLE: Record<Series, { label: string; bar: string; key: string }> = {
  evaluated: { label: 'Evaluated', bar: 'bg-themeblue2', key: 'bg-themeblue2' },
  ran: { label: 'Logged', bar: 'bg-themeblue3/40', key: 'bg-themeblue3/40' },
}

const BOTH: Series[] = ['evaluated', 'ran']

interface TrainingTimelineProps {
  weeks: TrainingActivityWeek[]
  height?: number
  onSelectWeek?: (start: number) => void
  selectedStart?: number | null
  series?: Series[]
  /** Bars alone: no week axis, no legend. For a rail strip where the graph is the
   *  whole surface and every word beside it reads as chrome. */
  bare?: boolean
}

export function TrainingTimeline({
  weeks,
  height = 96,
  onSelectWeek,
  selectedStart,
  series = BOTH,
  bare,
}: TrainingTimelineProps) {
  const plotted = useMemo(() => BOTH.filter(s => series.includes(s)), [series])
  const totalOf = useMemo(
    () => (w: TrainingActivityWeek) => plotted.reduce((sum, s) => sum + w[s], 0),
    [plotted],
  )
  const max = useMemo(
    () => weeks.reduce((m, w) => Math.max(m, totalOf(w)), 0),
    [weeks, totalOf],
  )

  if (max === 0) return null

  return (
    <div className={bare ? 'px-3 py-3' : 'px-4 py-3'}>
      <div className="flex items-end gap-1" style={{ height }}>
        {weeks.map((w) => {
          const total = totalOf(w)
          const selectable = !!onSelectWeek && total > 0
          const tip = [
            `Week of ${weekAxisLabel(w.start)}`,
            ...plotted.map(s => `${w[s]} ${SERIES_STYLE[s].label.toLowerCase()}`),
          ].join(' · ')
          const muted = selectedStart != null && selectedStart !== w.start
          const shape = `flex-1 min-w-0 h-full flex flex-col justify-end transition-all ${muted ? 'opacity-30' : ''}`

          const bars = (
            <>
              {plotted.map((s, i) => (
                <div
                  key={s}
                  className={`w-full ${SERIES_STYLE[s].bar} ${
                    plotted.slice(0, i).every(above => w[above] === 0) ? 'rounded-t-sm' : ''
                  }`}
                  style={{ height: `${(w[s] / max) * 100}%` }}
                />
              ))}
              {total === 0 && <div className="w-full h-px bg-tertiary/20" />}
            </>
          )

          if (!selectable) {
            return <div key={w.start} className={shape} title={tip}>{bars}</div>
          }

          return (
            <button
              key={w.start}
              type="button"
              onClick={() => onSelectWeek?.(w.start)}
              aria-pressed={selectedStart === w.start}
              aria-label={tip}
              title={tip}
              className={`${shape} rounded-sm hover:bg-themeblue2/5 active:scale-95`}
            >
              {bars}
            </button>
          )
        })}
      </div>

      {!bare && (
        <div className="flex gap-1 mt-1.5">
          {weeks.map((w, i) => {
            const selected = w.start === selectedStart
            return (
              <span
                key={w.start}
                className={`flex-1 min-w-0 text-[8pt] text-center truncate tabular-nums ${
                  selected ? 'text-primary font-semibold' : 'text-tertiary'
                }`}
              >
                {selected || (weeks.length - 1 - i) % 2 === 0 ? weekAxisLabel(w.start) : ''}
              </span>
            )
          })}
        </div>
      )}

      {!bare && (
        <div className="flex items-center gap-4 mt-2">
          {plotted.map(s => (
            <LegendKey key={s} className={SERIES_STYLE[s].key} label={SERIES_STYLE[s].label} />
          ))}
        </div>
      )}
    </div>
  )
}

function LegendKey({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[9pt] text-tertiary">
      <span className={`w-2 h-2 rounded-full ${className}`} />
      {label}
    </span>
  )
}
