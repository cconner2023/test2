import { Layers } from 'lucide-react'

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
      className={`pointer-events-auto w-[34px] h-[34px] grid place-items-center rounded-[10px] border-[0.9px] bg-themewhite transition-colors ${explode ? 'border-themeblue2 text-themeblue2 ring-[0.9px] ring-themeblue2' : 'border-tertiary/40 text-primary'}`}
    >
      <Layers size={16} strokeWidth={1.6} />
    </button>
  )
}
