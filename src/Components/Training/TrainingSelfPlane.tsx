import { useCallback, useState } from 'react'
import { useSelfCanvas } from './useSelfCanvas'
import { TrainingIsoCanvas, type IsoInsets } from './iso/TrainingIsoCanvas'
import type { SelfLaneKey } from './iso/selfScene'
import { useAuthStore } from '../../stores/useAuthStore'

export interface TrainingSelfPlaneProps {
  insets?: IsoInsets
  onSelectLane?: (lane: SelfLaneKey) => void
}

const DEFAULT_INSETS: IsoInsets = { left: 96, right: 96, top: 32, bottom: 48 }

export function TrainingSelfPlane({ insets = DEFAULT_INSETS, onSelectLane }: TrainingSelfPlaneProps) {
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
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute top-2 left-3 z-10 pointer-events-none min-w-0 max-w-[60%]">
        <div className="truncate text-[10pt] font-bold tracking-[0.12em] text-primary font-mono">{title}</div>
        <div className="truncate text-[8pt] font-medium tracking-[0.2em] text-tertiary font-mono">
          {[credential, userId ? userId.slice(0, 8).toUpperCase() : ''].filter(Boolean).join(' · ')}
        </div>
      </div>
      <TrainingIsoCanvas
        scene={model.scene}
        level={0}
        explode={false}
        insets={insets}
        reserve={insets}
        selectedBuildingId={null}
        selectedStemId={null}
        selectedGroupId={null}
        callout={null}
        ringPlan={model.ringPlan}
        selectedRingKey={lane}
        chrome={false}
        locked
        tilt={0}
        fitKey={model.fitKey}
        onSelectRing={handleSelectRing}
        onSelectGroup={clear}
        onSelectLevel={clear}
        onBackdrop={clear}
      />
    </div>
  )
}
