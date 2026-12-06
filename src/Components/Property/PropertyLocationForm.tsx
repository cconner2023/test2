import { useState, useMemo, useCallback, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { usePropertyPhotoUrl, commitPropertyPhoto, removePropertyPhoto } from '../../lib/propertyPhotoService'
import { Paperclip } from 'lucide-react'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { ActionRow } from '@/Components/primitives/ActionRow'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useShallow } from 'zustand/react/shallow'
import { fetchLocationTags, upsertLocationTags } from '../../lib/propertyService'
import { nextFreeCell } from '../../lib/propertyLayout'
import { isLinContainer } from '../../Utilities/propertyAuthorized'
import type { LocalPropertyLocation } from '../../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../../Types/PropertyTypes'

export interface PropertyLocationFormHandle {
  submit: () => void
}

export interface PendingZoneTag {
  canvasId: string
  x: number
  y: number
  width: number
  height: number
}

interface PropertyLocationFormProps {
  editingLocation?: LocalPropertyLocation | null
  defaultParentId?: string | null
  pendingTag?: PendingZoneTag | null
  onClose: () => void
  onSavingChange?: (saving: boolean) => void
}

export const PropertyLocationForm = forwardRef<PropertyLocationFormHandle, PropertyLocationFormProps>(
  function PropertyLocationForm({ editingLocation, defaultParentId = null, pendingTag = null, onClose, onSavingChange }, ref) {
  const store = usePropertyStore(
    useShallow((s) => ({
      locations: s.locations,
      items: s.items,
      clinicId: s.clinicId,
      rootLocationId: s.rootLocationId,
      addLocation: s.addLocation,
      editLocation: s.editLocation,
      addItem: s.addItem,
      editItem: s.editItem,
      removeItem: s.removeItem,
      bumpTagVersion: s.bumpTagVersion,
    })),
  )

  const isEdit = !!editingLocation
  const [name, setName] = useState(editingLocation?.name ?? '')
  const [parentId, setParentId] = useState<string>(editingLocation?.parent_id ?? defaultParentId ?? '')
  const [kind, setKind] = useState<'area' | 'vehicle'>(
    editingLocation?.kind === 'vehicle' ? 'vehicle' : 'area',
  )
  const existingShadow = useMemo(
    () =>
      editingLocation
        ? store.items.find((i) => i.represents_location_id === editingLocation.id) ??
          store.items.find((i) => i.location_id === editingLocation.id && isLinContainer(i)) ??
          null
        : null,
    [editingLocation, store.items],
  )
  const isLegacyHeader = !!existingShadow && isLinContainer(existingShadow)
  const [parentLin, setParentLin] = useState<string>(
    existingShadow?.parent_item_id ?? (isLegacyHeader ? '__self__' : ''),
  )
  const [role, setRole] = useState(existingShadow?.nomenclature ?? '')
  const [nsn, setNsn] = useState(existingShadow?.nsn ?? '')
  const parentLinOptions = useMemo(
    () =>
      store.items
        .filter((i) => isLinContainer(i) && i.id !== existingShadow?.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((i) => ({ value: i.id, label: i.lin ? `${i.name} · LIN ${i.lin}` : i.name })),
    [store.items, existingShadow?.id],
  )
  const roleOptions = useMemo(() => {
    if (!parentLin || parentLin === '__self__') return [] as { value: string; label: string }[]
    const roles = new Set<string>()
    for (const i of store.items) {
      if (i.parent_item_id === parentLin && i.quantity_authorized != null && i.nomenclature && !i.deleted_at && !i.turned_in_at) {
        roles.add(i.nomenclature)
      }
    }
    return [...roles].sort((a, b) => a.localeCompare(b)).map((r) => ({ value: r, label: r }))
  }, [store.items, parentLin])
  const pickRole = useCallback((r: string) => {
    setRole(r)
    if (!r) return
    const auth = store.items.find(
      (i) => i.parent_item_id === parentLin && i.nomenclature === r && i.quantity_authorized != null && !i.deleted_at && !i.turned_in_at,
    )
    if (auth?.nsn) setNsn(auth.nsn)
  }, [store.items, parentLin])
  const [isSaving, setIsSaving] = useState(false)
  const existingPhotoUrl = usePropertyPhotoUrl(editingLocation)
  const [photoData, setPhotoData] = useState<string | null>(editingLocation?.photo_data ?? null)
  const [photoTouched, setPhotoTouched] = useState(false)
  useEffect(() => { if (!photoTouched && existingPhotoUrl) setPhotoData(existingPhotoUrl) }, [existingPhotoUrl, photoTouched])
  const photoInputRef = useRef<HTMLInputElement>(null)
  const handlePhotoPick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      try {
        const { resizeImage } = await import('../../Utilities/imageUtils')
        setPhotoData(await resizeImage(file, 800, 0.7))
        setPhotoTouched(true)
      } catch {}
    }
    e.target.value = ''
  }, [])
  const isLevel = editingLocation?.kind === 'level'

  const parentOptions = useMemo(() => {
    const excluded = new Set<string>()
    if (editingLocation) {
      excluded.add(editingLocation.id)
      const childrenMap = new Map<string | null, string[]>()
      for (const l of store.locations) {
        const key = l.parent_id ?? null
        const arr = childrenMap.get(key)
        if (arr) arr.push(l.id)
        else childrenMap.set(key, [l.id])
      }
      const queue = [editingLocation.id]
      while (queue.length) {
        const cur = queue.pop()!
        for (const child of childrenMap.get(cur) ?? []) {
          if (!excluded.has(child)) { excluded.add(child); queue.push(child) }
        }
      }
    }
    const zones = store.locations
      .filter(
        (l) =>
          l.name !== ROOT_LOCATION_NAME &&
          !l.holder_user_id &&
          !l.is_turn_in_zone &&
          !excluded.has(l.id) &&
          !(isLevel && l.kind === 'level'),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((l) => ({ value: l.id, label: l.name }))
    return isLevel ? zones : [{ value: '', label: 'Top level' }, ...zones]
  }, [store.locations, editingLocation, isLevel])

    const syncShadow = async (zoneId: string, zoneName: string) => {
      if (!store.clinicId) return
      const shadow =
        store.items.find((i) => i.represents_location_id === zoneId) ??
        store.items.find((i) => i.location_id === zoneId && isLinContainer(i)) ??
        null
      if (parentLin === '') {
        if (shadow) {
          for (const comp of store.items.filter((i) => i.parent_item_id === shadow.id)) {
            await store.editItem(comp.id, { parent_item_id: null, quantity_authorized: null })
          }
          await store.removeItem(shadow.id)
        }
        return
      }
      if (parentLin === '__self__') return
      const roleVal = role.trim() || null
      const nsnVal = nsn.trim() || null
      const nsnKey = nsnVal?.toLowerCase()
      const fillsExisting =
        !!nsnKey &&
        store.items.some(
          (i) =>
            i.id !== shadow?.id &&
            i.parent_item_id === parentLin &&
            i.quantity_authorized != null &&
            !i.deleted_at &&
            !i.turned_in_at &&
            (i.nsn ?? '').trim().toLowerCase() === nsnKey,
        )
      const shadowAuthQty = fillsExisting ? null : 1
      if (shadow) {
        for (const comp of store.items.filter((i) => i.parent_item_id === shadow.id)) {
          await store.editItem(comp.id, { parent_item_id: parentLin })
        }
        await store.editItem(shadow.id, {
          name: zoneName,
          nomenclature: roleVal,
          nsn: nsnVal,
          parent_item_id: parentLin,
          quantity_authorized: shadowAuthQty,
          quantity: 1,
          location_id: zoneId,
          represents_location_id: zoneId,
        })
        return
      }
      await store.addItem({
        clinic_id: store.clinicId,
        sub_cluster_id: null,
        name: zoneName,
        nomenclature: roleVal,
        nsn: nsnVal,
        lin: null,
        condition_code: 'serviceable',
        location_id: zoneId,
        current_holder_id: null,
        parent_item_id: parentLin,
        represents_location_id: zoneId,
        expiry_date: null,
        notes: null,
        is_serialized: false,
        item_type: 'DI',
        unit_of_issue: null,
        pack_size: null,
        quantity_authorized: shadowAuthQty,
        serial_number: null,
        quantity: 1,
        location_tag_id: null,
        photo_url: null,
        visual_fingerprint: null,
      })
    }

  const handleSave = useCallback(async () => {
    const trimmed = name.trim()
    if (!trimmed || !store.clinicId) return
    setIsSaving(true)
    try {
      if (isEdit && editingLocation) {
        const photoPatch = !photoTouched
          ? (editingLocation.photo_data && !editingLocation.photo_ref
              ? await commitPropertyPhoto(editingLocation.photo_data, 'property_locations')
              : {})
          : photoData ? await commitPropertyPhoto(photoData, 'property_locations', editingLocation.photo_ref)
          : removePropertyPhoto(editingLocation.photo_ref)
        await store.editLocation(editingLocation.id, {
          name: trimmed,
          parent_id: parentId || null,
          ...(isLevel ? {} : { kind }),
          ...photoPatch,
        })
        await syncShadow(editingLocation.id, trimmed)
        onClose()
        return
      }
      const photoFields = photoData
        ? await commitPropertyPhoto(photoData, 'property_locations')
        : { photo_data: null, photo_ref: null }
      const result = await store.addLocation({
        clinic_id: store.clinicId,
        parent_id: parentId || null,
        name: trimmed,
        kind,
        photo_data: photoFields.photo_data ?? null,
        photo_ref: photoFields.photo_ref ?? null,
        holder_user_id: null,
        created_by: '',
      })
      if (result?.success && result.location) {
        const canvasId = (parentId || null) ?? store.rootLocationId
        const useDrawn = !!pendingTag && pendingTag.canvasId === canvasId
        if (canvasId) {
          const existingTags = await fetchLocationTags(canvasId)
          let placement: { x: number; y: number; width: number; height: number }
          if (useDrawn && pendingTag) {
            placement = { x: pendingTag.x, y: pendingTag.y, width: pendingTag.width, height: pendingTag.height }
          } else {
            const occupied = existingTags
              .filter((t) => t.target_type === 'location' && (t.width ?? 0) > 0)
              .map((t) => ({ x: t.x, y: t.y, width: t.width ?? 0, height: t.height ?? 0 }))
            placement = nextFreeCell(occupied, canvasId === store.rootLocationId)
          }
          await upsertLocationTags(canvasId, [
            ...existingTags,
            {
              id: crypto.randomUUID(),
              location_id: canvasId,
              target_type: 'location' as const,
              target_id: result.location.id,
              ...placement,
              label: trimmed,
            },
          ])
          store.bumpTagVersion()
        }
        await syncShadow(result.location.id, trimmed)
      }
      onClose()
    } finally {
      setIsSaving(false)
    }
  }, [name, parentId, kind, parentLin, role, nsn, isLevel, photoData, photoTouched, isEdit, editingLocation, pendingTag, store, onClose])

  useImperativeHandle(ref, () => ({ submit: handleSave }), [handleSave])

  useEffect(() => { onSavingChange?.(isSaving) }, [isSaving, onSavingChange])
  useEffect(() => () => onSavingChange?.(false), [onSavingChange])

  return (
    <div className="px-4 py-4">
      <div className="rounded-2xl overflow-hidden">
        <TextInput value={name} onChange={setName} placeholder="Location name *" required />
        {parentOptions.length > 0 && (
          <PickerInput
            value={parentId}
            onChange={setParentId}
            options={parentOptions}
            placeholder="Parent location"
          />
        )}
        {!isLevel && (
          <PickerInput
            value={kind}
            onChange={(v) => setKind(v as 'area' | 'vehicle')}
            options={[
              { value: 'area', label: 'Area' },
              { value: 'vehicle', label: 'Vehicle' },
            ]}
            placeholder="Type"
          />
        )}
        {!isLevel && (
          <>
            {parentLinOptions.length === 0 && !isLegacyHeader ? (
              <div className="px-4 py-3 text-[11pt] md:text-xs text-tertiary border-b border-primary/6 last:border-b-0">
                Build a LIN in the hand receipt first to sign this zone on as a component.
              </div>
            ) : (
              <PickerInput
                value={parentLin}
                onChange={setParentLin}
                options={[
                  { value: '', label: 'Not on hand receipt' },
                  ...(isLegacyHeader ? [{ value: '__self__', label: 'Its own LIN (legacy — pick a LIN to convert)' }] : []),
                  ...parentLinOptions,
                ]}
                placeholder="Component of LIN (optional)"
                searchable
              />
            )}
            {parentLin && parentLin !== '__self__' && (
              <>
                {roleOptions.length > 0 && (
                  <PickerInput
                    value={roleOptions.some((o) => o.value === role) ? role : ''}
                    onChange={pickRole}
                    options={[{ value: '', label: 'New role…' }, ...roleOptions]}
                    placeholder="Role (authorized component)"
                  />
                )}
                <TextInput value={role} onChange={setRole} placeholder="Role / nomenclature (e.g. Aid Bag)" />
                <TextInput value={nsn} onChange={setNsn} placeholder="NSN (optional)" />
              </>
            )}
          </>
        )}

        <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoPick} />
        {photoData ? (
          <div className="flex items-center gap-3 px-4 py-3 border-b border-primary/6 last:border-b-0">
            <img src={photoData} alt="" className="w-11 h-11 rounded-lg object-cover border border-tertiary/15 shrink-0" />
            <span className="flex-1 text-base md:text-sm text-primary truncate">Photo</span>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="text-[10pt] font-medium text-themeblue2 active:scale-95 transition-transform"
            >
              Change
            </button>
            <button
              type="button"
              onClick={() => { setPhotoData(null); setPhotoTouched(true) }}
              className="text-[10pt] font-medium text-themeredred active:scale-95 transition-transform"
            >
              Remove
            </button>
          </div>
        ) : (
          <ActionRow icon={Paperclip} label="Add photo" onClick={() => photoInputRef.current?.click()} divider />
        )}
      </div>
    </div>
  )
})
