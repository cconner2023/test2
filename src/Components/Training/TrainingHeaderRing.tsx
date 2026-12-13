import { useEffect, useId, useRef, useState } from 'react'
import { DIAL_INNER } from './iso/echelonScene'
import { MAX_PITCH, MAX_YAW, RING_TILT } from './iso/isoCamera'
import type { IsoDial, IsoDialSeg, IsoTone } from './iso/TrainingIsoCanvas'

const TAU = Math.PI * 2
const DIAL_START = -Math.PI / 2
const GAUGE_START = DIAL_START
const GAUGE_SWEEP = TAU
const YAW = MAX_YAW * RING_TILT
const CP = Math.cos(MAX_PITCH * RING_TILT)
const VIEW_SHARE = 0.46
const R_MIN = 68
const R_MAX = 132
const EDGE = 6
const STROKE_OUT = 9
const STROKE_IN = 7
const LEAD_OUT = 14
const ROW_H = 22
const ROW_TOP = 58
const TOP_BLEED = 44
const LABEL_GAP = 18

const NAME_CX = 'text-[8pt] font-bold tracking-[0.14em] text-primary font-mono leading-none truncate'
const VALUE_CX = 'text-[9pt] font-bold tracking-[0.04em] font-mono leading-none shrink-0'

function toneClass(tone: IsoTone): string {
  if (tone === 'hot') return 'text-themeyellow'
  return tone === 'dim' ? 'text-tertiary' : 'text-themeblue2'
}

const gauge = (a: number) => GAUGE_START + ((a - DIAL_START) / TAU) * GAUGE_SWEEP

const rowCenter = (i: number) => ROW_TOP + i * ROW_H

export interface TrainingHeaderRingProps {
  dial: IsoDial | null
  selectedRingKey: string | null
  onSelectRing: (key: string) => void
}

export function TrainingHeaderRing({ dial, selectedRingKey, onSelectRing }: TrainingHeaderRingProps) {
  const uid = useId().replace(/:/g, '')
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const R = Math.max(R_MIN, Math.min(R_MAX, (width * VIEW_SHARE) / 2))
  const ri = R * DIAL_INNER
  const cx = R + EDGE
  const cy = R * CP + EDGE / 2
  const labelX = cx + R + LABEL_GAP
  const segs = dial?.segs ?? []
  const height = Math.max(cy + R * CP + 16, rowCenter(Math.max(0, segs.length - 1)) + 20)

  const at = (r: number, a: number): [number, number] => [
    cx + Math.cos(a + YAW) * r,
    cy + Math.sin(a + YAW) * r * CP,
  ]

  const arcPath = (r: number, a0: number, a1: number): string => {
    const n = Math.max(6, Math.round((Math.abs(a1 - a0) / TAU) * 96))
    let d = ''
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(r, a0 + ((a1 - a0) * i) / n)
      d += `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`
    }
    return d
  }

  const blockH = Math.max(40, height - TOP_BLEED)

  if (!dial || width === 0) return <div ref={boxRef} style={{ height: blockH }} />

  const held = selectedRingKey
    ? segs.find(s => s.key === selectedRingKey || s.ticks.some(t => t.key === selectedRingKey)) ?? null
    : null

  const segLead = (seg: IsoDialSeg, i: number) => {
    const sel = held?.key === seg.key
    const a0 = gauge(seg.a0)
    const a1 = gauge(seg.a1)
    const mid = (a0 + a1) / 2
    const [ex, ey] = at(ri, mid)
    const [bx, by] = at(ri + LEAD_OUT, mid)
    return (
      <path
        key={seg.key}
        d={`M${ex.toFixed(1)},${ey.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}L${labelX.toFixed(1)},${rowCenter(i)}`}
        className={toneClass(seg.tone)}
        stroke="currentColor"
        strokeOpacity={sel ? 0.9 : 0.4}
        strokeWidth={1}
        fill="none"
        opacity={held && !sel ? 0.4 : 1}
      />
    )
  }

  const segArc = (seg: IsoDialSeg) => {
    const sel = held?.key === seg.key
    const tone = toneClass(seg.tone)
    const a0 = gauge(seg.a0)
    const a1 = gauge(seg.a1)
    const mid = (a0 + a1) / 2
    const [ex, ey] = at(ri, mid)
    return (
      <g key={seg.key} opacity={held && !sel ? 0.4 : 1}>
        <path d={arcPath(ri, a0, a1)} className="text-tertiary" stroke="currentColor" strokeOpacity={0.18} strokeWidth={STROKE_IN} fill="none" />
        {seg.v > 0.002 && (
          <path
            d={arcPath(ri, a0, a0 + (a1 - a0) * seg.v)}
            className={tone}
            stroke="currentColor"
            strokeWidth={STROKE_IN}
            fill="none"
            filter={`url(#${uid}-glow)`}
          />
        )}
        <circle cx={ex.toFixed(1)} cy={ey.toFixed(1)} r={sel ? 3 : 2.2} className={tone} fill="currentColor" />
        {!seg.inert && (
          <path
            d={arcPath(ri, a0, a1)}
            stroke="transparent"
            strokeWidth={STROKE_IN + 12}
            fill="none"
            className="cursor-pointer pointer-events-auto"
            onClick={() => onSelectRing(seg.key)}
          />
        )}
      </g>
    )
  }

  return (
    <div ref={boxRef} className="relative" style={{ height: blockH }}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${Math.max(width, 1)} ${height}`}
        className="absolute left-0 z-30 pointer-events-none"
        style={{ top: -TOP_BLEED }}
      >
        <defs>
          <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={1.4} result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <g className="body-glitch">
          {segs.map(segLead)}
          <path d={arcPath(R, GAUGE_START, GAUGE_START + GAUGE_SWEEP)} className="text-tertiary" stroke="currentColor" strokeOpacity={0.18} strokeWidth={STROKE_OUT} fill="none" />
          {dial.v > 0.002 && (
            <path
              d={arcPath(R, GAUGE_START, GAUGE_START + GAUGE_SWEEP * dial.v)}
              className={toneClass(dial.tone)}
              stroke="currentColor"
              strokeWidth={STROKE_OUT}
              strokeLinecap="round"
              fill="none"
              filter={`url(#${uid}-glow)`}
            />
          )}
          <path
            d={arcPath(R, GAUGE_START, GAUGE_START + GAUGE_SWEEP)}
            stroke="transparent"
            strokeWidth={STROKE_OUT + 12}
            fill="none"
            className="cursor-pointer pointer-events-auto"
            onClick={() => onSelectRing(dial.key)}
          />
          {segs.map(segArc)}
        </g>
        <text x={cx} y={cy + 3} textAnchor="middle" className="text-primary text-[13pt] font-bold font-mono" fill="currentColor">{dial.center.value}</text>
        <text x={cx} y={cy + 15} textAnchor="middle" className="text-tertiary text-[6pt] font-medium font-mono tracking-[0.14em]" fill="currentColor">{dial.center.caption}</text>
      </svg>

      {segs.map((seg, i) => {
        const sel = held?.key === seg.key
        const body = (
          <>
            <span className={NAME_CX}>{seg.name}</span>
            <span className={`${VALUE_CX} ${toneClass(seg.tone)}`}>{seg.label}</span>
          </>
        )
        const box = 'absolute z-30 flex items-center gap-2 min-w-0 text-left'
        const style = {
          left: labelX + 4,
          right: 12,
          top: rowCenter(i) - TOP_BLEED - 9,
          height: 18,
          opacity: held && !sel ? 0.4 : 1,
        }
        if (seg.inert) return <div key={seg.key} className={box} style={style}>{body}</div>
        return (
          <button key={seg.key} type="button" onClick={() => onSelectRing(seg.key)} className={box} style={style}>
            {body}
          </button>
        )
      })}
    </div>
  )
}
