import { useEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { beginPointerDrag } from '@/Utilities/GestureUtils'
import { createRingEngine, type RingEngine, type RingHandlers } from './ringEngine'
import type { SceneLevel } from './echelonScene'
import type { IsoDial, IsoRingPlan } from './ringTypes'

const TAP_SLOP = 6
const NO_DIALS: IsoDial[] = []

export interface TrainingRingsProps {
  label: string
  levels: SceneLevel[]
  level: number
  explode?: boolean
  dials?: IsoDial[]
  ringPlan?: IsoRingPlan | null
  selectedRingKey: string | null
  intensity?: number
  flat?: boolean
  shown?: boolean
  anchorY?: number
  onSelectRing: (key: string) => void
  onSelectLevel?: (level: number) => void
  onBackdrop: () => void
}

export function TrainingRings({
  label,
  levels,
  level,
  explode = false,
  dials = NO_DIALS,
  ringPlan = null,
  selectedRingKey,
  intensity = 0.5,
  flat = false,
  shown = true,
  anchorY = 0.5,
  onSelectRing,
  onSelectLevel,
  onBackdrop,
}: TrainingRingsProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const liveRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<RingEngine | null>(null)
  const handlers = useRef<RingHandlers>({ onRing: () => {}, onLevel: () => {}, onBackdrop: () => {}, onRead: () => {} })
  handlers.current = {
    onRing: onSelectRing,
    onLevel: next => onSelectLevel?.(next),
    onBackdrop,
    onRead: text => { if (liveRef.current) liveRef.current.textContent = text },
  }

  useEffect(() => {
    const host = hostRef.current
    const svg = svgRef.current
    if (!host || !svg) return
    const engine = createRingEngine(host, svg, {
      onRing: key => handlers.current.onRing(key),
      onLevel: next => handlers.current.onLevel(next),
      onBackdrop: () => handlers.current.onBackdrop(),
      onRead: text => handlers.current.onRead(text),
    })
    engineRef.current = engine
    return () => {
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    engineRef.current?.sync({ levels, level, explode, dials, ringPlan, selectedRingKey, intensity, flat, shown, anchorY })
  })

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    beginPointerDrag(e, {
      onMove: (x, y) => { if (!moved && Math.hypot(x - x0, y - y0) > TAP_SLOP) moved = true },
      onEnd: (x, y) => { if (!moved) engineRef.current?.tap(x, y) },
      onCancel: () => {},
    })
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => engineRef.current?.key(e.nativeEvent)

  return (
    <div
      ref={hostRef}
      role="application"
      tabIndex={shown ? 0 : -1}
      aria-hidden={!shown}
      aria-label={label}
      className="absolute inset-0 overflow-hidden select-none outline-none focus-visible:ring-[1.5px] focus-visible:ring-themeblue2 focus-visible:ring-inset"
      style={{ touchAction: 'manipulation' }}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <svg ref={svgRef} aria-hidden="true" className="absolute inset-0 w-full h-full block" />
      <div ref={liveRef} aria-live="polite" className="sr-only" />
    </div>
  )
}
