import { useState, useMemo, useCallback, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { X, Plus, Paperclip } from 'lucide-react'
import { usePropertyPhotoUrl, commitPropertyPhoto } from '../../lib/propertyPhotoService'
import { TextInput, TextArea, PickerInput, DatePickerInput } from '@/Components/primitives/FormInputs'
import { ActionRow } from '@/Components/primitives/ActionRow'
import { AttachedDocRow } from '@/Components/primitives/AttachedDocRow'
import { ToggleSwitch } from '@/Components/Settings/ToggleSwitch'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { PartyPicker, type Party } from './PartyPicker'
import { LocationPicker } from './LocationPicker'
import { isCustomPar, isLinContainer } from '../../Utilities/propertyAuthorized'
import { useShallow } from 'zustand/react/shallow'
import type { LocalPropertyItem, ItemType, UnitOfIssue } from '../../Types/PropertyTypes'

const ITEM_TYPE_OPTIONS: { value: ItemType; label: string }[] = [
  { value: 'CI', label: 'Consumable' },
  { value: 'DI', label: 'Durable' },
  { value: 'SI', label: 'Sensitive' },
]
const UNIT_OF_ISSUE_OPTIONS: { value: UnitOfIssue; label: string }[] = [
  { value: 'EA', label: 'EA — each' },
  { value: 'SET', label: 'SET' },
  { value: 'PR', label: 'PR — pair' },
  { value: 'BOT', label: 'BOT — bottle' },
  { value: 'PK', label: 'PK — pack' },
  { value: 'TUB', label: 'TUB — tube' },
]

interface PropertyItemFormProps {
  editingItem?: LocalPropertyItem | null
  onClose: () => void
  onEnrollNew?: (item: LocalPropertyItem) => void
  onSavingChange?: (saving: boolean) => void
  showAuthorized?: boolean
  initialParentId?: string | null
}

export interface PropertyItemFormHandle {
  submit: () => void
}

export const PropertyItemForm = forwardRef<PropertyItemFormHandle, PropertyItemFormProps>(
  function PropertyItemForm({ editingItem, onClose, onEnrollNew, onSavingChange, showAuthorized, initialParentId }, ref) {
  const {
    locations,
    clinicMembers,
    items,
    clinicId,
    defaultLocationId,
    addItem,
    editItem,
    editLocation,
  } = usePropertyStore(
    useShallow((s) => ({
      locations: s.locations,
      clinicMembers: s.clinicMembers,
      items: s.items,
      clinicId: s.clinicId,
      defaultLocationId: s.defaultLocationId,
      addItem: s.addItem,
      editItem: s.editItem,
      editLocation: s.editLocation,
    }))
  )

  const isEdit = !!editingItem

  const [name, setName] = useState(editingItem?.name ?? '')
  const [nomenclature, setNomenclature] = useState(editingItem?.nomenclature ?? '')
  const [nsn, setNsn] = useState(editingItem?.nsn ?? '')
  const [lin, setLin] = useState(editingItem?.lin ?? '')
  const [serialNumbers, setSerialNumbers] = useState<string[]>(
    editingItem ? [editingItem.serial_number ?? ''] : ['']
  )
  const [quantity, setQuantity] = useState(String(editingItem?.quantity ?? (showAuthorized ? 0 : 1)))
  const [locationId, setLocationId] = useState(editingItem?.location_id ?? (isEdit ? '' : defaultLocationId ?? ''))
  const [holderId, setHolderId] = useState(editingItem?.current_holder_id ?? '')
  const [parentItemId, setParentItemId] = useState(() => {
    if (editingItem?.parent_item_id != null) return editingItem.parent_item_id
    if (initialParentId) return initialParentId
    return ''
  })
  const [notes, setNotes] = useState(editingItem?.notes ?? '')
  const existingPhotoUrl = usePropertyPhotoUrl(editingItem ? { photo_ref: editingItem.photo_ref, photo_data: editingItem.photo_url } : null)
  const [photoData, setPhotoData] = useState<string | null>(null)
  const [photoTouched, setPhotoTouched] = useState(false)
  useEffect(() => { if (!photoTouched && existingPhotoUrl) setPhotoData(existingPhotoUrl) }, [existingPhotoUrl, photoTouched])
  const photoInputRef = useRef<HTMLInputElement>(null)
  const handlePhotoPick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const { resizeImage } = await import('../../Utilities/imageUtils')
      setPhotoData(await resizeImage(file, 800, 0.7))
      setPhotoTouched(true)
    } catch { }
  }, [])
  const [expiryDate, setExpiryDate] = useState(editingItem?.expiry_date ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [isSerialized, setIsSerialized] = useState(editingItem?.is_serialized ?? false)
  const authActive = !!showAuthorized || editingItem?.quantity_authorized != null
  const authAddFlow = !!showAuthorized && !editingItem
  const isNewLin = authAddFlow && parentItemId === ''
  const isCustomAdd = authAddFlow && parentItemId === '__custom__'
  const editingIsLin = !!editingItem && isLinContainer(editingItem)
  const isCustom = isCustomAdd || (!!editingItem && isCustomPar(editingItem))
  const [quantityAuthorized, setQuantityAuthorized] = useState(
    editingItem?.quantity_authorized != null ? String(editingItem.quantity_authorized) : ''
  )
  const [itemType, setItemType] = useState<ItemType>(editingItem?.item_type ?? 'CI')
  const [unitOfIssue, setUnitOfIssue] = useState<string>(editingItem?.unit_of_issue ?? '')
  const [packSize, setPackSize] = useState(editingItem?.pack_size != null ? String(editingItem.pack_size) : '')
  useEffect(() => { if (itemType === 'SI') setIsSerialized(true) }, [itemType])
  const [conditionCode] = useState<'serviceable' | 'unserviceable' | 'damaged' | 'missing'>(
    editingItem?.condition_code ?? 'serviceable'
  )

  const updateSerial = useCallback((idx: number, value: string) => {
    setSerialNumbers(prev => {
      const next = [...prev]
      next[idx] = value
      return next
    })
  }, [])

  const addSerial = useCallback(() => {
    setSerialNumbers(prev => [...prev, ''])
  }, [])

  const removeSerial = useCallback((idx: number) => {
    setSerialNumbers(prev => prev.filter((_, i) => i !== idx))
  }, [])

  const itemOptionLabel = useCallback(
    (i: LocalPropertyItem) => (i.lin ? `${i.name} · LIN ${i.lin}` : i.name),
    [],
  )
  const isSelectableItem = useCallback(
    (i: LocalPropertyItem) => !i.deleted_at && !i.turned_in_at && i.id !== editingItem?.id,
    [editingItem?.id],
  )

  const hideLocation = useCallback(
    (l: { id: string; is_turn_in_zone?: boolean }) => !!l.is_turn_in_zone && l.id !== editingItem?.location_id,
    [editingItem?.location_id]
  )

  const roster = useRosterParties()
  const holderParty = useMemo<Party | null>(() => {
    if (!holderId) return null
    const name = roster.find((m) => m.id === holderId)?.displayName
      ?? clinicMembers.find((m) => m.id === holderId)?.displayName
      ?? 'Member'
    return { kind: 'member', id: holderId, displayName: name }
  }, [holderId, roster, clinicMembers])
  const onHolderChange = useCallback((p: Party | null) => {
    setHolderId(p?.kind === 'member' ? p.id : '')
  }, [])

  const parentItemOptions = useMemo(
    () =>
      items
        .filter(isSelectableItem)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((i) => ({ value: i.id, label: itemOptionLabel(i) })),
    [items, isSelectableItem, itemOptionLabel]
  )

  const authorizedLinOptions = useMemo(
    () =>
      items
        .filter((i) => isLinContainer(i) && isSelectableItem(i))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((i) => ({ value: i.id, label: itemOptionLabel(i) })),
    [items, isSelectableItem, itemOptionLabel],
  )

  const pickLinkLin = useCallback((linId: string) => {
    setParentItemId(linId)
    const lin = items.find((i) => i.id === linId)
    if (lin?.location_id) setLocationId(lin.location_id)
  }, [items])

  const componentRoleOptions = useMemo(() => {
    if (!parentItemId) return [] as { value: string; label: string }[]
    const roles = new Set<string>()
    for (const i of items) {
      if (
        i.parent_item_id === parentItemId &&
        i.quantity_authorized != null &&
        i.nomenclature &&
        !i.deleted_at &&
        !i.turned_in_at
      ) {
        roles.add(i.nomenclature)
      }
    }
    return [...roles].sort((a, b) => a.localeCompare(b)).map((r) => ({ value: r, label: r }))
  }, [items, parentItemId])

  const linkFlow = !authActive && !authAddFlow && !editingIsLin && authorizedLinOptions.length > 0

  const pickRole = useCallback((role: string) => {
    setNomenclature(role)
    if (!role) return
    const auth = items.find(
      (i) =>
        i.parent_item_id === parentItemId &&
        i.nomenclature === role &&
        i.quantity_authorized != null &&
        !i.deleted_at &&
        !i.turned_in_at,
    )
    if (auth?.nsn) setNsn(auth.nsn)
  }, [items, parentItemId])

  const handleSave = useCallback(async () => {
    if (!name.trim() || !clinicId) return
    if ((isNewLin || editingIsLin) && !lin.trim()) return
    if (isCustomAdd && !quantityAuthorized.trim()) return
    setIsSaving(true)

    const minQuantity = authActive ? 0 : 1

    const sharedPayload = {
      name: name.trim(),
      nomenclature: nomenclature.trim() || null,
      nsn: nsn.trim() || null,
      lin: lin.trim() || null,
      condition_code: conditionCode,
      location_id: (authActive && !isCustom && !editingItem?.represents_location_id) ? null : (locationId || null),
      current_holder_id: holderId || null,
      parent_item_id: (parentItemId && parentItemId !== '__custom__') ? parentItemId : null,
      expiry_date: expiryDate || null,
      notes: notes.trim() || null,
      is_serialized: isSerialized,
      item_type: itemType,
      unit_of_issue: isSerialized ? null : ((unitOfIssue || null) as UnitOfIssue | null),
      pack_size: isSerialized ? null : (packSize.trim() ? Math.max(1, parseInt(packSize) || 1) : null),
      ...(authActive
        ? { quantity_authorized: quantityAuthorized.trim() ? Math.max(0, parseInt(quantityAuthorized) || 0) : null }
        : {}),
    }

    const photoPatch = !photoTouched ? {}
      : photoData
        ? await commitPropertyPhoto(photoData, 'property_items').then(f => ({ photo_ref: f.photo_ref ?? null, photo_url: f.photo_data ?? null }))
        : { photo_ref: null, photo_url: null }
    Object.assign(sharedPayload, photoPatch)

    try {
      if (editingIsLin && editingItem) {
        await editItem(editingItem.id, { name: name.trim(), lin: lin.trim() })
        if (editingItem.location_id) {
          const loc = locations.find((l) => l.id === editingItem.location_id)
          if (loc) await editLocation(loc.id, { name: name.trim() })
        }
        onClose()
      } else if (isNewLin) {
        await addItem({
          clinic_id: clinicId,
          sub_cluster_id: null,
          name: name.trim(),
          nomenclature: null,
          nsn: null,
          lin: lin.trim(),
          condition_code: 'serviceable',
          location_id: null,
          current_holder_id: null,
          parent_item_id: null,
          expiry_date: null,
          notes: null,
          is_serialized: false,
          item_type: 'DI',
          unit_of_issue: null,
          pack_size: null,
          quantity_authorized: null,
          serial_number: null,
          quantity: 0,
          location_tag_id: null,
          photo_url: null,
          visual_fingerprint: null,
        })
        onClose()
      } else if (isEdit && editingItem) {
        await editItem(editingItem.id, {
          ...sharedPayload,
          sub_cluster_id: editingItem.sub_cluster_id ?? null,
          serial_number: isSerialized ? (serialNumbers[0]?.trim() || null) : null,
          quantity: isSerialized ? 1 : Math.max(minQuantity, parseInt(quantity) || 0),
        })
        if (editingItem.represents_location_id) {
          const loc = locations.find((l) => l.id === editingItem.represents_location_id)
          if (loc && name.trim() && loc.name !== name.trim()) await editLocation(loc.id, { name: name.trim() })
        }
        onClose()
      } else if (!isSerialized) {
        const created = await addItem({
          clinic_id: clinicId,
          sub_cluster_id: null,
          ...sharedPayload,
          serial_number: null,
          quantity: Math.max(minQuantity, parseInt(quantity) || 0),
          location_tag_id: null,
          photo_url: (photoPatch as { photo_url?: string | null }).photo_url ?? null,
          visual_fingerprint: null,
        })
        if (created) onEnrollNew?.(created)
        onClose()
      } else {
        const validSerials = serialNumbers.map(s => s.trim()).filter(Boolean)

        if (validSerials.length <= 1) {
          const created = await addItem({
            clinic_id: clinicId,
            sub_cluster_id: null,
            ...sharedPayload,
            serial_number: validSerials[0] ?? null,
            quantity: 1,
            location_tag_id: null,
            photo_url: (photoPatch as { photo_url?: string | null }).photo_url ?? null,
            visual_fingerprint: null,
          })
          if (created) onEnrollNew?.(created)
          onClose()
        } else {
          for (const serial of validSerials) {
            await addItem({
              clinic_id: clinicId,
              sub_cluster_id: null,
              ...sharedPayload,
              serial_number: serial,
              quantity: 1,
              location_tag_id: null,
              photo_url: (photoPatch as { photo_url?: string | null }).photo_url ?? null,
              visual_fingerprint: null,
            })
          }
          onClose()
        }
      }
    } catch {
    } finally {
      setIsSaving(false)
    }
  }, [
    name, nomenclature, nsn, lin, serialNumbers, quantity,
    locationId, holderId, parentItemId, notes, expiryDate, isSerialized,
    itemType, unitOfIssue, packSize, authActive, quantityAuthorized, isNewLin, editingIsLin,
    isCustomAdd, isCustom,
    isEdit, editingItem, clinicId, addItem, editItem, editLocation, locations, onClose, onEnrollNew, conditionCode,
    photoData, photoTouched,
  ])

  useImperativeHandle(ref, () => ({ submit: handleSave }), [handleSave])

  useEffect(() => { onSavingChange?.(isSaving) }, [isSaving, onSavingChange])
  useEffect(() => () => onSavingChange?.(false), [onSavingChange])

  const hasLocations = locations.length > 0
  const hasParentItems = parentItemOptions.length > 0
  const filledSerialCount = serialNumbers.filter(s => s.trim()).length

  return (
    <div className="pb-8">
      {editingIsLin ? (
        <div className="flex items-stretch border-b border-primary/6">
          <div className="flex-1 min-w-0">
            <TextInput value={name} onChange={setName} placeholder="LIN name *" required />
          </div>
          <div className="flex-1 min-w-0 border-l border-primary/6">
            <TextInput value={lin} onChange={setLin} placeholder="LIN * (e.g. M30499)" required />
          </div>
        </div>
      ) : authAddFlow ? (
        <>
          {authorizedLinOptions.length === 0 && (
            <p className="px-4 py-3 text-[10pt] text-tertiary border-b border-primary/6">
              Build your hand receipt first — add a LIN you're signed for, then assign items to it.
              Or add a <span className="font-medium">Custom</span> item you want to keep stocked.
            </p>
          )}
          <PickerInput
            value={parentItemId}
            onChange={setParentItemId}
            options={[
              ...authorizedLinOptions,
              { value: '', label: '+ New LIN (top-level)' },
              { value: '__custom__', label: '+ Custom item (wishlist)' },
            ]}
            placeholder="Which LIN (hand receipt)"
          />
          {parentItemId === '' ? (
            <div className="flex items-stretch border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <TextInput value={name} onChange={setName} placeholder="Set name *" required />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TextInput value={lin} onChange={setLin} placeholder="LIN * (e.g. M30499)" required />
              </div>
            </div>
          ) : isCustomAdd ? (
            <>
              <TextInput value={name} onChange={setName} placeholder="Item name * (e.g. Zofran ODT)" required />
              <TextInput value={nomenclature} onChange={setNomenclature} placeholder="Category (optional, e.g. Antiemetic)" />
              <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN (optional)" />
            </>
          ) : (
            <>
              {componentRoleOptions.length > 0 && (
                <PickerInput
                  value={componentRoleOptions.some((o) => o.value === nomenclature) ? nomenclature : ''}
                  onChange={setNomenclature}
                  options={[{ value: '', label: 'New role…' }, ...componentRoleOptions]}
                  placeholder="Use existing role"
                />
              )}
              <TextInput value={nomenclature} onChange={setNomenclature} placeholder="Component role * (e.g. Tourniquet)" required />
              <TextInput value={name} onChange={setName} placeholder="Product name * (e.g. CAT)" required />
              <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN" />
            </>
          )}
        </>
      ) : linkFlow ? (
        <>
          <PickerInput
            value={parentItemId}
            onChange={pickLinkLin}
            options={[{ value: '', label: 'Not on a LIN (loose stock)' }, ...authorizedLinOptions]}
            placeholder="LIN (hand receipt) *"
            searchable
          />
          {parentItemId ? (
            <>
              {componentRoleOptions.length > 0 && (
                <PickerInput
                  value={componentRoleOptions.some((o) => o.value === nomenclature) ? nomenclature : ''}
                  onChange={pickRole}
                  options={[{ value: '', label: 'Other role…' }, ...componentRoleOptions]}
                  placeholder="Authorized item (role)"
                  searchable
                />
              )}
              <TextInput value={name} onChange={setName} placeholder="Item name *" required />
              <TextInput value={nomenclature} onChange={setNomenclature} placeholder="Nomenclature (role)" />
              <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN" />
            </>
          ) : (
            <>
              <TextInput value={name} onChange={setName} placeholder="Item name *" required />
              <TextInput value={nomenclature} onChange={setNomenclature} placeholder="Nomenclature" />
              <div className="flex items-stretch border-b border-primary/6">
                <div className="flex-1 min-w-0">
                  <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN" />
                </div>
                <div className="flex-1 min-w-0 border-l border-primary/6">
                  <TextInput value={lin} onChange={setLin} placeholder="LIN" />
                </div>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <TextInput value={name} onChange={setName} placeholder="Item name *" required />
          <TextInput value={nomenclature} onChange={setNomenclature} placeholder="Nomenclature" />
          {authActive ? (
            <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN" />
          ) : (
            <div className="flex items-stretch border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <TextInput value={nsn} onChange={setNsn} placeholder="Material/NSN" />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TextInput value={lin} onChange={setLin} placeholder="LIN" />
              </div>
            </div>
          )}
        </>
      )}

      {!isNewLin && !editingIsLin && (
        <>
          {authActive && (
            <TextInput
              type="number"
              inputMode="numeric"
              value={quantityAuthorized}
              onChange={setQuantityAuthorized}
              placeholder={isCustom ? 'Desired qty (par) *' : 'Authorized qty (BOM)'}
            />
          )}

          {!authActive && (
            <>
              <div className="flex items-stretch border-b border-primary/6">
                {ITEM_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setItemType(opt.value)}
                    className={`flex-1 min-w-0 px-2 py-3 text-[10pt] transition-all active:scale-95 border-l first:border-l-0 border-primary/6 ${
                      itemType === opt.value ? 'bg-themeblue3 text-white' : 'text-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={itemType === 'SI'}
                onClick={() => setIsSerialized((v) => !v)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left border-b border-primary/6 last:border-b-0 disabled:opacity-60"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-base md:text-sm text-primary">Track individually</span>
                  <span className="block text-[10pt] text-tertiary">
                    {itemType === 'SI' ? 'Sensitive items are always serialized' : 'One row per physical item, each with its own serial'}
                  </span>
                </span>
                <ToggleSwitch checked={isSerialized} />
              </button>
            </>
          )}

          {isSerialized ? (
            <div>
              {serialNumbers.map((sn, idx) => {
                const isLast = idx === serialNumbers.length - 1
                return (
                  <div key={idx} className="flex items-center border-b border-primary/6 last:border-b-0">
                    <div className="flex-1 min-w-0">
                      <TextInput
                        value={sn}
                        onChange={(v) => updateSerial(idx, v)}
                        placeholder={serialNumbers.length > 1 ? `Serial ${idx + 1}` : 'Serial number'}
                      />
                    </div>
                    {!isEdit && isLast ? (
                      <button
                        type="button"
                        onClick={addSerial}
                        className="shrink-0 w-8 h-8 mr-2 flex items-center justify-center rounded-full bg-themeblue3 text-white active:scale-95 transition-all"
                      >
                        <Plus size={14} />
                      </button>
                    ) : serialNumbers.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeSerial(idx)}
                        className="shrink-0 w-8 h-8 mr-2 flex items-center justify-center rounded-full text-tertiary hover:text-tertiary hover:bg-tertiary/10 active:scale-95 transition-all"
                      >
                        <X size={13} />
                      </button>
                    ) : null}
                  </div>
                )
              })}
              {filledSerialCount > 1 && (
                <p className="px-4 py-2 text-[9pt] text-tertiary border-b border-primary/6">
                  {filledSerialCount} items will be created
                </p>
              )}
            </div>
          ) : (
            <>
              {(!authActive || isCustom) && (
                <TextInput type="number" inputMode="numeric" value={quantity} onChange={setQuantity} placeholder={isCustom ? 'On hand now' : 'Quantity'} />
              )}
              <div className="flex items-stretch border-b border-primary/6">
                <div className="flex-1 min-w-0">
                  <PickerInput
                    value={unitOfIssue}
                    onChange={setUnitOfIssue}
                    options={[{ value: '', label: 'Unit of issue (EA)' }, ...UNIT_OF_ISSUE_OPTIONS]}
                    placeholder="Unit of issue (EA)"
                  />
                </div>
                <div className="flex-1 min-w-0 border-l border-primary/6">
                  <TextInput type="number" inputMode="numeric" value={packSize} onChange={setPackSize} placeholder="Per issue (e.g. PR = 2)" />
                </div>
              </div>
            </>
          )}

          {hasLocations && !authActive && (
            <LocationPicker
              locations={locations}
              value={locationId}
              onChange={setLocationId}
              placeholder="Location"
              hidden={hideLocation}
            />
          )}
          {roster.length > 0 && !authActive && (
            <PartyPicker
              members={roster}
              value={holderParty}
              onChange={onHolderChange}
              placeholder="Holder (unassigned)"
              title="Holder"
              allowExternal={false}
            />
          )}
          {hasParentItems && !authAddFlow && !linkFlow && (
            <PickerInput
              value={parentItemId}
              onChange={setParentItemId}
              options={parentItemOptions}
              placeholder="Parent item (top-level)"
              searchable
            />
          )}
          {!authActive && (
            <div className="flex items-center border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <DatePickerInput
                  value={expiryDate}
                  onChange={setExpiryDate}
                  placeholder="Expiry date"
                />
              </div>
              {expiryDate && (
                <button
                  type="button"
                  onClick={() => setExpiryDate('')}
                  className="shrink-0 w-8 h-8 mr-2 flex items-center justify-center rounded-full text-tertiary hover:text-tertiary active:scale-95 transition-all"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          <TextArea
            rows={2}
            value={notes}
            onChange={setNotes}
            placeholder="Notes"
          />

          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoPick} />
          {photoData ? (
            <AttachedDocRow
              name="Photo"
              thumb={photoData}
              onReplace={() => photoInputRef.current?.click()}
              onRemove={() => { setPhotoData(null); setPhotoTouched(true) }}
              removeLabel="Remove photo"
              divider
            />
          ) : (
            <ActionRow icon={Paperclip} label="Add photo" onClick={() => photoInputRef.current?.click()} divider />
          )}
        </>
      )}
    </div>
  )
})
