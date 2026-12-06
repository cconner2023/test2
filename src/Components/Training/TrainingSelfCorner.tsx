import { useCallback, useState } from 'react'
import { useSelfCanvas } from './useSelfCanvas'
import type { SelfLaneInput, SelfLaneKey } from './iso/selfScene'

const R_OUTER = 56
const R_STEP = 11
const STROKE = 7
const CX = 40
const SVG_W = 150
const SVG_H = 152
const CY = R_OUTER + 6
const SVG_TOP = -(CY + 20)
const GAUGE_START = 225
const GAUGE_SWEEP = 270
const LEAD_ANGLE = 30
const LEAD_ANGLE_STEP = 25
const LEAD_OUT = 16
const ROW_H = 20
const ROW_TOP = 10
const LABEL_X = 150

const NAME_CX = 'text-[8pt] font-bold tracking-[0.14em] text-primary font-mono leading-none truncate'
const VALUE_CX = 'text-[9pt] font-bold tracking-[0.04em] text-primary font-mono leading-none shrink-0'

const rad = (deg: number) => (deg * Math.PI) / 180

function pointOn(r: number, deg: number): [number, number] {
  return [CX + Math.cos(rad(deg)) * r, CY + Math.sin(rad(deg)) * r]
}

function arcPath(r: number, frac: number): string {
  const sweep = GAUGE_SWEEP * Math.max(0, Math.min(1, frac))
  const [x0, y0] = pointOn(r, GAUGE_START)
  const [x1, y1] = pointOn(r, GAUGE_START + sweep)
  return `M${x0.toFixed(1)},${y0.toFixed(1)}A${r},${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)}`
}

function toneClass(lane: SelfLaneInput | null): string {
  if (!lane) return 'text-tertiary'
  if (lane.hot) return 'text-themeyellow'
  return lane.items.length === 0 ? 'text-tertiary' : 'text-themeblue2'
}

const rowCenter = (i: number) => ROW_TOP + i * ROW_H

export interface TrainingSelfCornerProps {
  onSelectLane?: (lane: SelfLaneKey) => void
}

export function TrainingSelfCorner({ onSelectLane }: TrainingSelfCornerProps) {
  const model = useSelfCanvas('My Readiness')
  const [lane, setLane] = useState<SelfLaneKey | null>(null)

  const select = useCallback((key: SelfLaneKey) => {
    if (lane === key && onSelectLane) { onSelectLane(key); return }
    setLane(key)
  }, [lane, onSelectLane])

  const rings = model.ringPlan.rings
  const height = Math.max(48, rowCenter(Math.max(0, rings.length - 1)) + 13)

  return (
    <div className="relative" style={{ height }}>
      <svg
        width={SVG_W}
        height={SVG_H}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="absolute left-0 z-30 pointer-events-none"
        style={{ top: SVG_TOP }}
      >
        {rings.map((ring, i) => {
          const r = R_OUTER - i * R_STEP
          if (r <= 8) return null
          const sel = lane === ring.key
          const tone = toneClass(model.laneOf(ring.key as SelfLaneKey))
          const [ex, ey] = pointOn(r, LEAD_ANGLE + i * LEAD_ANGLE_STEP)
          const ty = rowCenter(i) - SVG_TOP
          return (
            <g key={ring.key} opacity={lane && !sel ? 0.4 : 1}>
              <path d={arcPath(r, 1)} className="text-tertiary" stroke="currentColor" strokeOpacity={0.18} strokeWidth={STROKE} fill="none" />
              {ring.v > 0.002 && (
                <path
                  d={arcPath(r, ring.v)}
                  className={tone}
                  stroke="currentColor"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  fill="none"
                />
              )}
              <path
                d={`M${ex.toFixed(1)},${ey.toFixed(1)}L${(ex + LEAD_OUT).toFixed(1)},${ty.toFixed(1)}L${LABEL_X},${ty.toFixed(1)}`}
                className={tone}
                stroke="currentColor"
                strokeOpacity={sel ? 0.9 : 0.5}
                strokeWidth={1}
                fill="none"
              />
              <circle cx={ex.toFixed(1)} cy={ey.toFixed(1)} r={sel ? 2.6 : 2} className={tone} fill="currentColor" />
              <path
                d={arcPath(r, 1)}
                stroke="transparent"
                strokeWidth={R_STEP + 6}
                fill="none"
                className="cursor-pointer pointer-events-auto"
                onClick={() => select(ring.key as SelfLaneKey)}
              />
            </g>
          )
        })}
      </svg>

      {rings.map((ring, i) => {
        const sel = lane === ring.key
        return (
          <button
            key={ring.key}
            type="button"
            onClick={() => select(ring.key as SelfLaneKey)}
            className="absolute z-30 flex items-center gap-2 min-w-0 text-left"
            style={{
              left: LABEL_X,
              right: 12,
              top: rowCenter(i) - 9,
              height: 18,
              opacity: lane && !sel ? 0.4 : 1,
            }}
          >
            <span className={NAME_CX}>{ring.name}</span>
            <span className={VALUE_CX}>{ring.label}</span>
          </button>
        )
      })}
    </div>
  )
}
