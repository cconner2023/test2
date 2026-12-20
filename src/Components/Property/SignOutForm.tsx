import { useState, useMemo, useCallback, useEffect, useContext, forwardRef, useImperativeHandle } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { TextInput } from '@/Components/primitives/FormInputs'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { StackNavContext } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { INSET } from '@/Components/primitives/rowDensity'
import { ToggleSwitch } from '../Settings/ToggleSwitch'
import { SignaturePad } from '@/Components/primitives/SignaturePad'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useDA2062Export } from '../../Hooks/useDA2062Export'
import { PartyPicker, type Party } from './PartyPicker'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { ItemRows, ItemsScreen } from './ItemPickerRows'
import { isLinContainer } from '../../Utilities/propertyAuthorized'
import type { HolderInfo } from '../../Types/PropertyTypes'

export interface SignOutFormHandle {
  submit: () => void
}

interface SignOutFormProps {
  onClose: () => void
  onSavingChange?: (saving: boolean) => void
  cardHost?: CardMorphHost
}

export const SignOutForm = forwardRef<SignOutFormHandle, SignOutFormProps>(function SignOutForm({ onClose, onSavingChange, cardHost }, ref) {
  const store = usePropertyStore(
    useShallow((s) => ({
      items: s.items,
      locations: s.locations,
      clinicMembers: s.clinicMembers,
      signOut: s.signOut,
    })),
  )
  const profile = useAuthStore((s) => s.profile)
  const roster = useRosterParties()

  const stackNav = useContext(StackNavContext)

  const [recipient, setRecipient] = useState<Party | null>(null)
  const [notes, setNotes] = useState('')
  const [moveToZone, setMoveToZone] = useState(false)
  const [quantities, setQuantities] = useState<Map<string, number>>(new Map())
  const [busy, setBusy] = useState(false)
  const [showSignature, setShowSignature] = useState(false)

  const [itemsOpen, setItemsOpen] = useState(false)

  const { exportDA2062, da2062Preview, downloadDA2062, clearDA2062Preview, status: da2062Status } = useDA2062Export()

  const locationName = useCallback(
    (id: string | null) => (id ? store.locations.find((l) => l.id === id)?.name ?? null : null),
    [store.locations],
  )

  const signableItems = useMemo(
    () => store.items.filter((i) => !i.parent_item_id && !i.turned_in_at && !isLinContainer(i)),
    [store.items],
  )

  const toggleItem = useCallback((id: string) => {
    setQuantities((prev) => {
      const next = new Map(prev)
      if (next.has(id)) next.delete(id)
      else next.set(id, 1)
      return next
    })
  }, [])

  const setItemQty = useCallback((id: string, qty: number, max: number) => {
    const clamped = Math.max(1, Math.min(qty, Math.max(1, max)))
    setQuantities((prev) => {
      if (!prev.has(id)) return prev
      const next = new Map(prev)
      next.set(id, clamped)
      return next
    })
  }, [])

  const recipientLabel = useMemo(() => {
    if (!recipient) return null
    return recipient.kind === 'member' ? recipient.displayName : recipient.name
  }, [recipient])
  const isExternal = recipient?.kind === 'external'

  const itemsLabel = useMemo(() => {
    if (quantities.size === 0) return null
    return signableItems
      .filter((i) => quantities.has(i.id))
      .map((i) => {
        const qty = quantities.get(i.id) ?? 1
        return qty > 1 ? `${i.name} ×${qty}` : i.name
      })
      .join(', ')
  }, [quantities, signableItems])

  const openItems = useCallback(() => {
    if (stackNav) {
      stackNav.pushScreen({
        title: 'Items',
        searchPlaceholder: 'Search items…',
        flush: true,
        rightFooter: (_p, nav) => (
          <FooterPill side="right">
            <PillButton icon={Check} iconSize={18} accent="success" label="Done" onClick={nav.pop} />
          </FooterPill>
        ),
        render: (_p, _nav, filter = '') => (
          <ItemsScreen
            items={signableItems}
            filter={filter}
            initial={quantities}
            onChange={setQuantities}
            locationName={locationName}
          />
        ),
      })
      return
    }
    setItemsOpen(true)
  }, [stackNav, signableItems, quantities, locationName])

  const canSubmit = !!recipient && quantities.size > 0 && !busy

  const handleSubmit = useCallback(async (signatureImage?: string) => {
    if (!canSubmit || !recipient) return
    setBusy(true)
    const chosen = signableItems.filter((i) => quantities.has(i.id))
    const itemIds = chosen.map((i) => i.id)
    const quantityMap = Object.fromEntries(chosen.map((i) => [i.id, quantities.get(i.id) ?? 1]))
    const handReceiptId = await store.signOut({
      itemIds,
      quantities: quantityMap,
      toHolderId: recipient.kind === 'member' ? recipient.id : null,
      externalName: recipient.kind === 'external' ? recipient.name : null,
      notes: notes.trim() || null,
      moveToZone: recipient.kind === 'member' && moveToZone,
    })
    if (!handReceiptId) {
      setBusy(false)
      return
    }

    const fromHolder: HolderInfo = {
      id: 'self',
      rank: profile.rank ?? null,
      firstName: profile.firstName ?? null,
      lastName: profile.lastName ?? null,
      displayName:
        [profile.rank, profile.lastName, profile.firstName].filter(Boolean).join(' ') ||
        'Hand Receipt Holder',
    }
    const toHolder: HolderInfo =
      recipient.kind === 'member'
        ? store.clinicMembers.find((m) => m.id === recipient.id) ?? {
            id: recipient.id,
            rank: null,
            firstName: null,
            lastName: null,
            displayName: recipient.displayName,
          }
        : { id: 'external', rank: null, firstName: null, lastName: null, displayName: recipient.name }

    const items = chosen.map((i) => ({
      name: i.name,
      nomenclature: i.nomenclature,
      nsn: i.nsn,
      serial_number: i.serial_number,
      quantity: quantities.get(i.id) ?? 1,
      unit_of_issue: i.unit_of_issue,
    }))
    const now = new Date()
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    await exportDA2062({
      items,
      fromHolder,
      toHolder,
      handReceiptNumber: `HR-${handReceiptId.slice(0, 8).toUpperCase()}`,
      date: now.toLocaleDateString(),
      signature: { printedName: toHolder.displayName, date: ymd, image: signatureImage },
    })
    setBusy(false)
  }, [canSubmit, recipient, signableItems, quantities, store, notes, moveToZone, profile, exportDA2062])

  const requestSubmit = useCallback(() => {
    if (canSubmit) setShowSignature(true)
  }, [canSubmit])
  useImperativeHandle(ref, () => ({ submit: requestSubmit }), [requestSubmit])

  useEffect(() => { onSavingChange?.(busy) }, [busy, onSavingChange])
  useEffect(() => () => onSavingChange?.(false), [onSavingChange])

  return (
    <>
      <SignaturePad
        isOpen={showSignature}
        zIndex={1500}
        cardHost={cardHost}
        title="Recipient signature"
        subtitle={recipientLabel ? `${recipientLabel} — sign to acknowledge receipt` : 'Sign to acknowledge receipt'}
        onClose={() => setShowSignature(false)}
        onComplete={(img) => { setShowSignature(false); handleSubmit(img) }}
      />

      <div className="pb-8">
        <PartyPicker
          members={roster}
          value={recipient}
          onChange={setRecipient}
          placeholder="Sign to…"
          title="Sign to"
          externalPlaceholder="Recipient outside cluster…"
        />

        <div className="block border-b border-primary/6 last:border-b-0">
          <button
            type="button"
            onClick={openItems}
            className={`w-full bg-transparent ${INSET} py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${
              itemsLabel ? 'text-primary' : 'text-tertiary'
            }`}
          >
            <span className="truncate">{itemsLabel || 'Select items…'}</span>
            <ChevronDown size={16} className="shrink-0 text-tertiary" />
          </button>
        </div>

        {!isExternal && (
          <button
            type="button"
            onClick={() => setMoveToZone((v) => !v)}
            className={`w-full flex items-center gap-3 ${INSET} py-3 text-left border-b border-primary/6 last:border-b-0`}
          >
            <span className="flex-1 min-w-0">
              <span className="block text-base md:text-sm text-primary">Move to recipient's zone</span>
              <span className="block text-[10pt] text-tertiary">Item physically leaves its location (vs. sign-over)</span>
            </span>
            <ToggleSwitch checked={moveToZone} />
          </button>
        )}

        <TextInput value={notes} onChange={setNotes} placeholder="Notes (optional)" />
      </div>

      <PaneStack
        isOpen={itemsOpen}
        onClose={() => setItemsOpen(false)}
        initial={{ key: 'items' }}
        screens={{
          items: {
            title: 'Items',
            searchPlaceholder: 'Search items…',
            flush: true,
            render: (_p, _nav, filter) => (
              <ItemRows
                items={signableItems}
                filter={filter}
                quantities={quantities}
                onToggle={toggleItem}
                onSetQty={setItemQty}
                locationName={locationName}
              />
            ),
          },
        }}
      />

      <PdfPreview
        title="DA 2062"
        cardHost={cardHost}
        preview={da2062Preview}
        generating={da2062Status === 'generating'}
        onDownload={downloadDA2062}
        onClose={() => {
          clearDA2062Preview()
          onClose()
        }}
      />
    </>
  )
})
