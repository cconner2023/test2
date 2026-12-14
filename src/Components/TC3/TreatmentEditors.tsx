import { Segmented } from '@/Components/primitives/Chip'
import { TextInput } from '@/Components/primitives/FormInputs'
import { useTC3Store } from '../../stores/useTC3Store'
import type { TourniquetType, TQCategory, DressingType } from '../../Types/TC3Types'

const TOURNIQUET_TYPES: TourniquetType[] = ['CAT', 'SOFT-T', 'other']
const TQ_CATEGORIES: TQCategory[] = ['Extremity', 'Junctional', 'Truncal']
const DRESSING_TYPES: DressingType[] = ['Hemostatic', 'Pressure', 'Other']

export function FlushSegmented<T extends string>({ options, value, onChange }: {
  options: readonly T[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="border-b border-primary/6">
      <Segmented options={options} value={value} onChange={onChange} layout="fixed" />
    </div>
  )
}

export function TourniquetEditor({ id }: { id: string }) {
  const tq = useTC3Store((s) => s.card.march.massiveHemorrhage.tourniquets.find((t) => t.id === id))
  const updateTourniquet = useTC3Store((s) => s.updateTourniquet)
  if (!tq) return null

  return (
    <>
      <TextInput
        inputMode="numeric"
        value={tq.time}
        onChange={(v) => updateTourniquet(id, { time: v })}
        placeholder="TQ time (HH:MM)"
      />
      <FlushSegmented options={TQ_CATEGORIES} value={tq.tqCategory} onChange={(v) => updateTourniquet(id, { tqCategory: v })} />
      <FlushSegmented options={TOURNIQUET_TYPES} value={tq.type} onChange={(v) => updateTourniquet(id, { type: v })} />
    </>
  )
}

export function DressingEditor({ id }: { id: string }) {
  const h = useTC3Store((s) => s.card.march.massiveHemorrhage.hemostatics.find((d) => d.id === id))
  const updateHemostatic = useTC3Store((s) => s.updateHemostatic)
  if (!h) return null

  return (
    <>
      <TextInput
        inputMode="numeric"
        value={h.time ?? ''}
        onChange={(v) => updateHemostatic(id, { time: v })}
        placeholder="Dressing time (HH:MM)"
      />
      <FlushSegmented options={DRESSING_TYPES} value={h.dressingType} onChange={(v) => updateHemostatic(id, { dressingType: v })} />
      <TextInput
        value={h.type}
        onChange={(v) => updateHemostatic(id, { type: v })}
        placeholder="Agent (Combat Gauze, QuikClot…)"
      />
    </>
  )
}
