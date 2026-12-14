import { useState, useCallback } from 'react'
import { Check } from 'lucide-react'
import { CounterInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import type { LocalPropertyItem } from '../../Types/PropertyTypes'

export function ItemRows({ items, filter, quantities, onToggle, onSetQty, locationName, showQuantity = true }: {
  items: LocalPropertyItem[]
  filter: string
  quantities: Map<string, number>
  onToggle: (id: string) => void
  onSetQty: (id: string, qty: number, max: number) => void
  locationName: (id: string | null) => string | null
  showQuantity?: boolean
}) {
  const q = filter.trim().toLowerCase()
  const shown = q
    ? items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.nsn?.toLowerCase().includes(q) ||
          i.serial_number?.toLowerCase().includes(q),
      )
    : items
  return (
    <div>
      {shown.map((i) => {
        const qty = quantities.get(i.id)
        const selected = qty !== undefined
        const max = Math.max(1, i.quantity)
        const loc = locationName(i.location_id)
        const out = i.signed_out_external || !!i.current_holder_id
        const serialMaterial = [
          i.serial_number ? `S/N ${i.serial_number}` : null,
          i.nsn ? `Material/NSN ${i.nsn}` : null,
        ].filter(Boolean).join(' | ')
        return (
          <div
            key={i.id}
            className={`w-full flex items-center gap-3 ${INSET} py-3 active:bg-tertiary/5 border-b border-primary/6 last:border-b-0`}
          >
            <button
              type="button"
              onClick={() => onToggle(i.id)}
              className="flex items-start gap-3 min-w-0 flex-1 text-left"
            >
              <span
                className={`w-5 h-5 mt-0.5 rounded-md shrink-0 flex items-center justify-center border ${
                  selected ? 'bg-themeblue3 border-themeblue3' : 'border-tertiary/40'
                }`}
              >
                {selected && <Check size={14} className="text-white" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-primary truncate">{i.name}</span>
                {i.nomenclature && <span className="block text-[10pt] text-tertiary truncate">{i.nomenclature}</span>}
                <span className="block text-[10pt] text-tertiary truncate">
                  {loc || 'Unplaced'}
                  {out ? ' · already out' : ''}
                </span>
                {serialMaterial && <span className="block text-[10pt] text-tertiary truncate">{serialMaterial}</span>}
              </span>
            </button>
            {!showQuantity ? null : selected ? (
              <span className="flex flex-col items-end gap-1 shrink-0">
                <span className="text-[9pt] uppercase tracking-wide text-tertiary">Qty</span>
                {max > 1 ? (
                  <CounterInput
                    value={qty ?? 1}
                    onChange={n => onSetQty(i.id, n, max)}
                    min={1}
                    max={max}
                    ariaLabel={i.name}
                  />
                ) : (
                  <span className="text-sm text-primary tabular-nums">1</span>
                )}
              </span>
            ) : (
              max > 1 && <span className="text-sm text-primary tabular-nums shrink-0">{i.quantity}</span>
            )}
          </div>
        )
      })}
      {shown.length === 0 && <p className={`${INSET} py-3 text-[10pt] text-tertiary`}>No items match.</p>}
    </div>
  )
}

export function ItemsScreen({ items, filter, initial, onChange, locationName, showQuantity = true }: {
  items: LocalPropertyItem[]
  filter: string
  initial: Map<string, number>
  onChange: (next: Map<string, number>) => void
  locationName: (id: string | null) => string | null
  showQuantity?: boolean
}) {
  const [qtys, setQtys] = useState<Map<string, number>>(() => new Map(initial))
  const toggle = useCallback((id: string) => {
    const n = new Map(qtys)
    if (n.has(id)) n.delete(id)
    else n.set(id, 1)
    setQtys(n); onChange(n)
  }, [qtys, onChange])
  const setQty = useCallback((id: string, qty: number, max: number) => {
    if (!qtys.has(id)) return
    const clamped = Math.max(1, Math.min(qty, Math.max(1, max)))
    const n = new Map(qtys); n.set(id, clamped)
    setQtys(n); onChange(n)
  }, [qtys, onChange])
  return <ItemRows items={items} filter={filter} quantities={qtys} onToggle={toggle} onSetQty={setQty} locationName={locationName} showQuantity={showQuantity} />
}
