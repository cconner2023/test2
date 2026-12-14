import { useState, useMemo, useCallback, useEffect, useContext, forwardRef, useImperativeHandle } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { CounterInput } from '@/Components/primitives/FormInputs'
import { useShallow } from 'zustand/react/shallow'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { StackNavContext } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { INSET } from '@/Components/primitives/rowDensity'
import { ItemRows, ItemsScreen } from './ItemPickerRows'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useHandReceiptActions } from '../../Hooks/useHandReceiptActions'
import type { HandReceiptData } from '../../Hooks/useHandReceipts'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../../Utilities/propertyAuthorized'
import type { HandReceipt, LocalPropertyItem } from '../../Types/PropertyTypes'

export interface Da2062EditorHandle {
  submit: () => void
}

interface Da2062EditorProps {
  receipt: HandReceipt
  clinicId: string
  itemsById: HandReceiptData['itemsById']
  membersById: HandReceiptData['membersById']
  refetch: HandReceiptData['refetch']
  receipts: HandReceiptData['receipts']
  onDone: () => void
  onSavingChange?: (saving: boolean) => void
}

export const Da2062Editor = forwardRef<Da2062EditorHandle, Da2062EditorProps>(
  function Da2062Editor({ receipt, clinicId, itemsById, membersById, refetch, receipts, onDone, onSavingChange }, ref) {
    const store = usePropertyStore(useShallow((s) => ({ items: s.items, locations: s.locations })))
    const { removeItem, setItemQuantity, addItems } = useHandReceiptActions({ clinicId, itemsById, membersById, refetch })

    const stackNav = useContext(StackNavContext)

    const [removed, setRemoved] = useState<Set<string>>(new Set())
    const [counts, setCounts] = useState<Map<string, number>>(new Map())
    const [adds, setAdds] = useState<Map<string, number>>(new Map())
    const [busy, setBusy] = useState(false)
    const [pickerOpen, setPickerOpen] = useState(false)

    const locationName = useCallback(
      (id: string | null) => (id ? store.locations.find((l) => l.id === id)?.name ?? null : null),
      [store.locations],
    )

    const lines = useMemo(
      () =>
        receipt.entries
          .map((e) => {
            const item = store.items.find((i) => i.id === e.item_id)
            if (!item) return null
            const signed = Math.max(1, e.quantity_delta ?? 1)
            return { entryId: e.id, item, signed, max: item.is_serialized ? 1 : signed + Math.max(0, item.quantity) }
          })
          .filter((l): l is { entryId: string; item: LocalPropertyItem; signed: number; max: number } => !!l),
      [receipt.entries, store.items],
    )

    const signedOutItemIds = useMemo(() => {
      const s = new Set<string>()
      for (const r of receipts) {
        if (r.status === 'returned') continue
        for (const e of r.entries) s.add(e.item_id)
      }
      return s
    }, [receipts])

    const candidates = useMemo(
      () =>
        store.items
          .filter(
            (i) =>
              !signedOutItemIds.has(i.id) &&
              !i.parent_item_id &&
              !i.deleted_at &&
              !i.turned_in_at &&
              i.quantity > 0 &&
              !isLinContainer(i) &&
              !isZoneShadow(i) &&
              !isAuthTarget(i),
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      [store.items, signedOutItemIds],
    )
    const candidatesById = useMemo(() => new Map(candidates.map((i) => [i.id, i])), [candidates])

    const shown = useMemo(() => lines.filter((l) => !removed.has(l.item.id)), [lines, removed])

    const dropLine = useCallback((id: string) => {
      setRemoved((prev) => new Set(prev).add(id))
    }, [])

    const setCount = useCallback((id: string, next: number, signed: number, max: number) => {
      const clamped = Math.max(1, Math.min(next, max))
      setCounts((prev) => {
        const map = new Map(prev)
        if (clamped === signed) map.delete(id)
        else map.set(id, clamped)
        return map
      })
    }, [])

    const togglePicked = useCallback((id: string) => {
      setAdds((prev) => {
        const next = new Map(prev)
        if (next.has(id)) next.delete(id)
        else next.set(id, 1)
        return next
      })
    }, [])

    const setAddQty = useCallback((id: string, qty: number, max: number) => {
      setAdds((prev) => {
        if (!prev.has(id)) return prev
        const next = new Map(prev)
        next.set(id, Math.max(1, Math.min(qty, Math.max(1, max))))
        return next
      })
    }, [])

    const openPicker = useCallback(() => {
      if (stackNav) {
        stackNav.pushScreen({
          title: 'Add to receipt',
          searchPlaceholder: 'Search items…',
          flush: true,
          rightFooter: (_p, nav) => (
            <FooterPill side="right">
              <PillButton icon={Check} iconSize={18} accent="success" label="Done" onClick={nav.pop} />
            </FooterPill>
          ),
          render: (_p, _nav, filter = '') => (
            <ItemsScreen items={candidates} filter={filter} initial={adds} onChange={setAdds} locationName={locationName} />
          ),
        })
        return
      }
      setPickerOpen(true)
    }, [stackNav, candidates, adds, locationName])

    const commit = useCallback(async () => {
      if (busy) return
      setBusy(true)
      for (const id of removed) await removeItem(receipt.handReceiptId, id)
      for (const [id, count] of counts) {
        if (removed.has(id)) continue
        await setItemQuantity(receipt.handReceiptId, id, count)
      }
      if (adds.size > 0) {
        await addItems(receipt.handReceiptId, [...adds.keys()])
        for (const [id, qty] of adds) {
          if (qty > 1) await setItemQuantity(receipt.handReceiptId, id, qty)
        }
      }
      setBusy(false)
      onDone()
    }, [busy, removed, counts, adds, receipt.handReceiptId, removeItem, setItemQuantity, addItems, onDone])

    useImperativeHandle(ref, () => ({ submit: () => void commit() }), [commit])

    useEffect(() => { onSavingChange?.(busy) }, [busy, onSavingChange])
    useEffect(() => () => onSavingChange?.(false), [onSavingChange])

    const addedItems = useMemo(
      () => [...adds.keys()].map((id) => candidatesById.get(id)).filter((i): i is LocalPropertyItem => !!i),
      [adds, candidatesById],
    )

    return (
      <>
        <div className="flex flex-col pb-2">
          <button
            type="button"
            onClick={openPicker}
            className={`w-full bg-transparent ${INSET} py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 border-b border-primary/6 focus:outline-none text-tertiary`}
          >
            <span className="truncate">Add items to receipt…</span>
            <ChevronDown size={16} className="shrink-0 text-tertiary" />
          </button>

          {addedItems.length > 0 && (
            <>
              <p className={`${INSET} pt-3 pb-1 text-[10pt] font-medium text-tertiary uppercase tracking-wide`}>Adding</p>
              {addedItems.map((i) => {
                const qty = adds.get(i.id) ?? 1
                const max = i.is_serialized ? 1 : Math.max(1, i.quantity)
                return (
                  <div key={i.id} className={`flex items-center gap-3 ${INSET} py-2.5 border-b border-primary/6`}>
                    <button
                      type="button"
                      aria-label="Don't add"
                      onClick={() => togglePicked(i.id)}
                      className="shrink-0 -ml-1 p-1 text-tertiary active:scale-90 transition-transform"
                    >
                      <X size={16} />
                    </button>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-primary truncate">{i.name}</span>
                      <span className="block text-[10pt] text-tertiary truncate">
                        {locationName(i.location_id) || 'Unplaced'}
                      </span>
                    </span>
                    {max > 1 && (
                      <CounterInput
                        value={qty}
                        onChange={n => setAddQty(i.id, n, max)}
                        min={1}
                        max={max}
                        ariaLabel={i.name}
                      />
                    )}
                  </div>
                )
              })}
            </>
          )}

          {shown.map(({ entryId, item, signed, max }) => {
            const count = counts.get(item.id) ?? signed
            return (
              <div key={entryId} className={`flex items-center gap-3 ${INSET} py-3 border-b border-primary/6`}>
                <button
                  type="button"
                  aria-label="Remove from receipt"
                  onClick={() => dropLine(item.id)}
                  className="shrink-0 -ml-1 p-1 text-tertiary active:scale-90 transition-transform"
                >
                  <X size={16} />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-primary truncate">{item.name}</span>
                  {item.nomenclature && <span className="block text-[10pt] text-tertiary truncate">{item.nomenclature}</span>}
                  {item.serial_number
                    ? <span className="block text-[10pt] text-tertiary truncate">S/N {item.serial_number}</span>
                    : item.nsn
                      ? <span className="block text-[10pt] text-tertiary truncate">{item.nsn}</span>
                      : null}
                </span>
                {max === 1 ? (
                  <span className="text-sm text-primary tabular-nums shrink-0">1</span>
                ) : (
                  <CounterInput
                    value={count}
                    onChange={n => setCount(item.id, n, signed, max)}
                    min={1}
                    max={max}
                    ariaLabel={item.name}
                  />
                )}
              </div>
            )
          })}

          {shown.length === 0 && (
            <p className="px-6 py-8 text-center text-[10pt] text-tertiary">
              {addedItems.length > 0
                ? 'Every line was dropped — save to apply.'
                : 'Nothing left on this receipt — saving deletes it.'}
            </p>
          )}
        </div>

        <PaneStack
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          initial={{ key: 'add' }}
          screens={{
            add: {
              title: 'Add to receipt',
              searchPlaceholder: 'Search items…',
              flush: true,
              render: (_p, _nav, filter) => (
                <ItemRows
                  items={candidates}
                  filter={filter}
                  quantities={adds}
                  onToggle={togglePicked}
                  onSetQty={setAddQty}
                  locationName={locationName}
                />
              ),
            },
          }}
        />
      </>
    )
  },
)
