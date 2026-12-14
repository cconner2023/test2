import { useCallback, useState } from 'react'
import { useSelfCanvas } from './useSelfCanvas'
import { TrainingRings } from './iso/TrainingRings'
import type { SelfLaneKey } from './iso/selfScene'
import { useAuthStore } from '../../stores/useAuthStore'

export interface TrainingSelfPlaneProps {
  shown?: boolean
  onSelectLane?: (lane: SelfLaneKey) => void
}

export function TrainingSelfPlane({ shown = true, onSelectLane }: TrainingSelfPlaneProps) {
  const rank = useAuthStore(s => s.profile?.rank) ?? ''
  const lastName = useAuthStore(s => s.profile?.lastName) ?? ''
  const credential = useAuthStore(s => s.profile?.credential) ?? ''
  const userId = useAuthStore(s => s.user?.id) ?? ''
  const model = useSelfCanvas('My Readiness')
  const [lane, setLane] = useState<SelfLaneKey | null>(null)

  const clear = useCallback(() => setLane(null), [])

  const handleSelectRing = useCallback((key: string) => {
    const next = key as SelfLaneKey
    if (lane === next && onSelectLane) { onSelectLane(next); return }
    setLane(next)
  }, [lane, onSelectLane])

  const title = [rank, lastName].filter(Boolean).join(' ').toUpperCase() || 'MY READINESS'

  return (
    <div
      className={`absolute inset-0 overflow-hidden transition-opacity duration-500 ease-out ${shown ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      aria-hidden={!shown}
    >
      <div className="absolute top-2 left-3 z-10 pointer-events-none min-w-0 max-w-[60%]">
        <div className="truncate text-[10pt] font-bold tracking-[0.12em] text-primary font-mono">{title}</div>
        <div className="truncate text-[8pt] font-medium tracking-[0.2em] text-tertiary font-mono">
          {[credential, userId ? userId.slice(0, 8).toUpperCase() : ''].filter(Boolean).join(' · ')}
        </div>
      </div>
      <TrainingRings
        label="My readiness rings. One ring for each training lane."
        levels={model.levels}
        level={0}
        ringPlan={model.ringPlan}
        selectedRingKey={lane}
        tilt={shown ? 0 : 1}
        shown={shown}
        onSelectRing={handleSelectRing}
        onBackdrop={clear}
      />
    </div>
  )
}
