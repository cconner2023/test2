import { Layers } from 'lucide-react'
import { MAP_CTRL_ARMED, MAP_CTRL_BTN } from '../MapOverlay/mapControls'

export interface TrainingCanvasHudProps {
  explode: boolean
  onToggleExplode: () => void
}

export function TrainingCanvasHud({ explode, onToggleExplode }: TrainingCanvasHudProps) {
  return (
    <button
      type="button"
      aria-label="Stack echelons"
      aria-pressed={explode}
      title="Stack echelons"
      onClick={onToggleExplode}
      className={`${MAP_CTRL_BTN} ${explode ? MAP_CTRL_ARMED : ''}`}
    >
      <Layers size={16} />
    </button>
  )
}
