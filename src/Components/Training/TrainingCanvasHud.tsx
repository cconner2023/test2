import { Layers, Minus, Plus } from 'lucide-react'
import { MAP_CTRL_BTN } from '@/Components/MapOverlay/mapControls'
import { SHEET_LIFT_TRANSFORM } from '@/Components/primitives/mapSheet'
import { useRestingBottom } from '../../Hooks/useRestingBottom'
import type { SceneLevel } from './iso/echelonScene'

export interface TrainingCanvasHudProps {
  levels: SceneLevel[]
  leftOffset?: number
  explode: boolean
  liftVar?: string
  onToggleExplode: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

export function TrainingCanvasHud({
  levels,
  leftOffset = 12,
  explode,
  liftVar,
  onToggleExplode,
  onZoomIn,
  onZoomOut,
}: TrainingCanvasHudProps) {
  const liftRef = useRestingBottom<HTMLDivElement>()
  return (
    <div
      ref={liftRef}
      className="absolute bottom-3 z-30 flex flex-col gap-1.5 pb-[max(0rem,var(--sab,0px))] transition-transform duration-300 ease-out"
      style={{
        left: leftOffset,
        transform: liftVar ? SHEET_LIFT_TRANSFORM(liftVar) : undefined,
      }}
    >
      {levels.length > 1 && (
        <button
          type="button"
          aria-label="Stack echelons"
          aria-pressed={explode}
          title="Stack echelons"
          onClick={onToggleExplode}
          className={`${MAP_CTRL_BTN} ${explode ? 'ring-1 ring-themeblue3 text-themeblue3' : ''}`}
        >
          <Layers size={16} />
        </button>
      )}
      <button type="button" onClick={onZoomIn} className={MAP_CTRL_BTN} aria-label="Zoom in" title="Zoom in">
        <Plus size={16} />
      </button>
      <button type="button" onClick={onZoomOut} className={MAP_CTRL_BTN} aria-label="Zoom out" title="Zoom out">
        <Minus size={16} />
      </button>
    </div>
  )
}
