import type { AlgorithmComponentScore } from './supervisorHelpers'

interface AlgorithmComponentChartProps {
  components: AlgorithmComponentScore[]
  height?: number
}

export function AlgorithmComponentChart({ components, height = 88 }: AlgorithmComponentChartProps) {
  if (components.length === 0) return null

  return (
    <div className="px-4 py-3">
      <div className="flex items-end gap-3" style={{ height }}>
        {components.map(c => {
          const pct = c.total > 0 ? Math.min(100, (c.validated / c.total) * 100) : 0
          return (
            <div
              key={c.kind}
              className="flex-1 min-w-0 h-full flex flex-col justify-end"
              title={`${c.label} ${c.validated}/${c.total}`}
            >
              <div
                className={`w-full rounded-t-sm ${c.met ? 'bg-themeblue2' : 'bg-themeblue3/40'}`}
                style={{ height: `${pct}%` }}
              />
              {pct === 0 && <div className="w-full h-px bg-tertiary/20" />}
            </div>
          )
        })}
      </div>

      <div className="flex gap-3 mt-1.5">
        {components.map(c => (
          <span key={c.kind} className="flex-1 min-w-0 text-center">
            <span className="block text-[8pt] text-tertiary truncate">{c.label}</span>
            <span
              className={`block text-[9pt] tabular-nums ${c.met ? 'text-themegreen' : 'text-tertiary'}`}
            >
              {c.validated}/{c.total}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
