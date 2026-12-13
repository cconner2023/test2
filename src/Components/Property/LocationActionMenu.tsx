import { useState, useCallback, useMemo, forwardRef, useImperativeHandle } from 'react'
import { Pencil, Package, FolderPlus, Trash2, Layers, Wrench, Route, ClipboardList, QrCode, Rows3, PackageMinus } from 'lucide-react'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { PmcsSheet } from './PmcsSheet'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { DispatchSheet } from './DispatchSheet'
import { DD1750Sheet } from './DD1750Sheet'
import { isStructuralZone } from './levelUtils'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../../Utilities/propertyAuthorized'
import { useDD1750Export } from '../../Hooks/useDD1750Export'
import { useZoneLabelExport } from '../../Hooks/useZoneLabelExport'
import type { DD1750Item } from '../../Utilities/DD1750Export'
import type { LabelItem } from '../../Utilities/PropertyLabelExport'
import type { LocalPropertyItem, LocalPropertyLocation } from '../../Types/PropertyTypes'
import { toDateKey } from '../../Utilities/dates'

const toDD1750Line = (it: LocalPropertyItem): DD1750Item => ({
  name: it.name,
  nomenclature: it.nomenclature,
  nsn: it.nsn,
  serial_number: it.serial_number,
  quantity: it.quantity,
  unit_of_issue: it.unit_of_issue,
})

function collectDD1750Lines(
  rootId: string,
  items: LocalPropertyItem[],
  locations: LocalPropertyLocation[],
): DD1750Item[] {
  const zoneIds = new Set<string>()
  const collectZones = (zoneId: string) => {
    if (zoneIds.has(zoneId)) return
    zoneIds.add(zoneId)
    for (const l of locations) if (l.parent_id === zoneId && !l.deleted_at) collectZones(l.id)
  }
  collectZones(rootId)
  const presentIds = new Set(
    items
      .filter(
        (it) =>
          it.location_id != null &&
          zoneIds.has(it.location_id) &&
          !it.deleted_at &&
          !it.turned_in_at &&
          !it.represents_location_id,
      )
      .map((it) => it.id),
  )
  const seen = new Set<string>()
  const walk = (zoneId: string): DD1750Item[] => {
    if (seen.has(zoneId)) return []
    seen.add(zoneId)
    const out: DD1750Item[] = []
    const contents = items.filter(
      (it) =>
        it.location_id === zoneId &&
        !it.deleted_at &&
        !it.turned_in_at &&
        !it.represents_location_id &&
        (it.parent_item_id === null || !presentIds.has(it.parent_item_id)),
    )
    out.push(...contents.map(toDD1750Line))
    const children = locations.filter((l) => l.parent_id === zoneId && !l.deleted_at)
    for (const child of children) {
      const shadow = items.find((it) => isZoneShadow(it) && it.represents_location_id === child.id)
      if (shadow) out.push(toDD1750Line(shadow))
      out.push(...walk(child.id))
    }
    return out
  }
  return walk(rootId)
}

function buildLocationMenuItems(opts: {
  location: LocalPropertyLocation
  canDelete: boolean
  onEdit: () => void
  onNewItem: () => void
  onEditItems?: () => void
  onNewArea: () => void
  onAddLevel?: () => void
  canAddLevel?: boolean
  onDelete: () => void
  onPmcs?: () => void
  onDispatch?: () => void
  onDD1750?: () => void
  onPrintLabel?: () => void
  onCompleteTurnIn?: () => void
  onRemoveTurnIn?: () => void
}): ContextMenuItem[] {
  const isVehicle = opts.location.kind === 'vehicle'
  if (opts.location.is_turn_in_zone) {
    return [
      ...(opts.onCompleteTurnIn
        ? [{ key: 'complete-turnin', label: 'Complete turn-in', icon: PackageMinus, onAction: opts.onCompleteTurnIn } as ContextMenuItem]
        : []),
      ...(opts.onDD1750
        ? [{ key: 'dd1750', label: 'DD 1750', icon: ClipboardList, onAction: opts.onDD1750 } as ContextMenuItem]
        : []),
      ...(opts.onRemoveTurnIn
        ? [{ key: 'remove-turnin', label: 'Delete', icon: Trash2, destructive: true, onAction: opts.onRemoveTurnIn } as ContextMenuItem]
        : []),
    ]
  }
  return [
    { key: 'edit', label: 'Edit', icon: Pencil, onAction: opts.onEdit },
    ...(isVehicle && opts.onPmcs
      ? [{ key: 'pmcs', label: 'PMCS', icon: Wrench, onAction: opts.onPmcs } as ContextMenuItem]
      : []),
    ...(isVehicle && opts.onDispatch
      ? [{ key: 'dispatch', label: 'Dispatch', icon: Route, onAction: opts.onDispatch } as ContextMenuItem]
      : []),
    ...(opts.onDD1750
      ? [{ key: 'dd1750', label: 'DD 1750', icon: ClipboardList, onAction: opts.onDD1750 } as ContextMenuItem]
      : []),
    ...(opts.onPrintLabel
      ? [{ key: 'print-label', label: 'Print label', icon: QrCode, onAction: opts.onPrintLabel } as ContextMenuItem]
      : []),
    { key: 'new-item', label: 'New item', icon: Package, onAction: opts.onNewItem },
    ...(opts.onEditItems
      ? [{ key: 'edit-items', label: 'Edit items', icon: Rows3, onAction: opts.onEditItems } as ContextMenuItem]
      : []),
    { key: 'new-area', label: 'New area', icon: FolderPlus, onAction: opts.onNewArea },
    ...(opts.canAddLevel && opts.onAddLevel
      ? [{ key: 'add-level', label: 'Add level', icon: Layers, onAction: opts.onAddLevel } as ContextMenuItem]
      : []),
    ...(opts.canDelete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: opts.onDelete } as ContextMenuItem] : []),
  ]
}

export interface LocationActionMenuHandle {
  closeCardSheets: () => void
  openMenu: (location: LocalPropertyLocation, anchor: DOMRect, opts?: { align?: 'left' | 'right' }) => void
}

interface LocationActionMenuProps {
  items: LocalPropertyItem[]
  locations: LocalPropertyLocation[]
  cardHost?: CardMorphHost
  onEdit: (loc: LocalPropertyLocation) => void
  onNewItem: (loc: LocalPropertyLocation) => void
  onNewArea: (loc: LocalPropertyLocation) => void
  onAddLevel: (loc: LocalPropertyLocation) => void
  onEditItems: (loc: LocalPropertyLocation) => void
  onDelete: (loc: LocalPropertyLocation) => void
  canDelete?: boolean
  onCompleteTurnIn?: () => void
  onRemoveTurnIn?: () => void
}

export const LocationActionMenu = forwardRef<LocationActionMenuHandle, LocationActionMenuProps>(
  function LocationActionMenu({ items, locations, cardHost, onEdit, onNewItem, onNewArea, onAddLevel, onEditItems, onDelete, canDelete, onCompleteTurnIn, onRemoveTurnIn }, ref) {
  const [active, setActive] = useState<LocalPropertyLocation | null>(null)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('right')
  const [showPmcs, setShowPmcs] = useState(false)
  const [showDispatch, setShowDispatch] = useState(false)
  const [showDD1750, setShowDD1750] = useState(false)

  const { exportDD1750, dd1750Preview, downloadDD1750, clearDD1750Preview, status: dd1750Status } = useDD1750Export()
  const { exportZoneLabels, zoneLabelPreview, downloadZoneLabels, clearZoneLabelPreview, status: zoneLabelStatus } = useZoneLabelExport()

  useImperativeHandle(ref, () => ({
    closeCardSheets: () => { setShowPmcs(false); setShowDispatch(false); setShowDD1750(false) },
    openMenu: (location, anchor, opts) => {
      setActive(location)
      setAnchorRect(anchor)
      setMenuAlign(opts?.align ?? 'right')
      setShowPmcs(false)
      setShowDispatch(false)
      setShowDD1750(false)
    },
  }), [])

  const location = active ? (locations.find(l => l.id === active.id) ?? active) : null

  const hasEditableItems = useMemo(() =>
    !!location && items.some(i =>
      i.location_id === location.id && !i.deleted_at && !i.turned_in_at &&
      !isLinContainer(i) && !isAuthTarget(i) && !isZoneShadow(i)
    ), [items, location])

  const hasStagedStock = useMemo(() =>
    !!location?.is_turn_in_zone && items.some(i =>
      i.location_id === location.id && !i.deleted_at && !i.turned_in_at
    ), [items, location])

  const handleDD1750Create = useCallback((opts: { packedBy?: string; reviewedBy?: string }) => {
    if (!location) return
    const lines = collectDD1750Lines(location.id, items, locations)
    const date = toDateKey(new Date())
    void exportDD1750({ zoneName: location.name, packedBy: opts.packedBy, reviewedBy: opts.reviewedBy, date, items: lines })
    setShowDD1750(false)
  }, [items, locations, location, exportDD1750])

  const handlePrintLabel = useCallback(() => {
    if (!location) return
    const label: LabelItem = { id: location.id, name: location.name, nsn: null }
    void exportZoneLabels({ items: [label], geometry: 'standard' })
  }, [location, exportZoneLabels])

  if (!location) return null

  const isVehicle = location.kind === 'vehicle'

  return (
    <>
      {anchorRect && (
        <AnchoredMenu
          isOpen
          anchorRect={anchorRect}
          onClose={() => setAnchorRect(null)}
          layout="list"
          align={menuAlign}
          items={buildLocationMenuItems({
            location,
            canDelete: !!canDelete,
            onEdit: () => onEdit(location),
            onNewItem: () => onNewItem(location),
            onEditItems: hasEditableItems ? () => onEditItems(location) : undefined,
            onNewArea: () => onNewArea(location),
            canAddLevel: isStructuralZone(location),
            onAddLevel: () => onAddLevel(location),
            onDelete: () => onDelete(location),
            onPmcs: () => setShowPmcs(true),
            onDispatch: () => setShowDispatch(true),
            onDD1750: () => setShowDD1750(true),
            onPrintLabel: handlePrintLabel,
            onCompleteTurnIn: hasStagedStock ? onCompleteTurnIn : undefined,
            onRemoveTurnIn: hasStagedStock ? onRemoveTurnIn : undefined,
          })}
        />
      )}

      {isVehicle && (
        <PmcsSheet
          isOpen={showPmcs}
          onClose={() => setShowPmcs(false)}
          subjectType="location"
          subjectId={location.id}
          clinicId={location.clinic_id}
          cardHost={cardHost}
        />
      )}

      {isVehicle && (
        <DispatchSheet
          isOpen={showDispatch}
          onClose={() => setShowDispatch(false)}
          subjectId={location.id}
          clinicId={location.clinic_id}
          cardHost={cardHost}
        />
      )}

      <DD1750Sheet
        isOpen={showDD1750}
        onClose={() => setShowDD1750(false)}
        onCreate={handleDD1750Create}
        cardHost={cardHost}
      />

      <PdfPreview
        preview={dd1750Preview}
        generating={dd1750Status === 'generating'}
        onDownload={downloadDD1750}
        onClose={clearDD1750Preview}
        cardHost={cardHost}
        zIndex={1600}
        desktopZIndex={70}
      />

      <PdfPreview
        preview={zoneLabelPreview}
        generating={zoneLabelStatus === 'generating'}
        onDownload={downloadZoneLabels}
        onClose={clearZoneLabelPreview}
        cardHost={cardHost}
        zIndex={1600}
        desktopZIndex={70}
      />
    </>
  )
})
