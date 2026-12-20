import { useState, useMemo, forwardRef, useImperativeHandle } from 'react'
import { ScanLine, ArrowRightLeft, GitMerge, Check, MessageSquare, Pencil, Trash2, Wrench, PackageMinus, UserCheck, Users, Eye, Printer, Boxes, Package } from 'lucide-react'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { useRowDensity, ROW_META, INSET } from '@/Components/primitives/rowDensity'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { CounterInput } from '@/Components/primitives/FormInputs'
import { PillButton } from '@/Components/primitives/HeaderPill'
import type { LocalPropertyItem, LocalPropertyLocation } from '../../Types/PropertyTypes'
import type { LabelPresetKey } from '../../Utilities/PropertyLabelExport'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { usePropertyLabelExport } from '../../Hooks/usePropertyLabelExport'
import { useShareToChat } from '../Messages/ChatSendPicker'
import { PmcsSheet } from './PmcsSheet'
import { LocationPicker } from './LocationPicker'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'

export interface ItemActionMenuHandle {
  closeCardSheets: () => void
  openMenu: (item: LocalPropertyItem, anchor: DOMRect, opts?: { view?: boolean; align?: 'left' | 'right' }) => void
}

interface ItemActionMenuProps {
  items: LocalPropertyItem[]
  locations: LocalPropertyLocation[]
  cardHost?: CardMorphHost
  onView?: (item: LocalPropertyItem) => void
  onEdit?: (item: LocalPropertyItem) => void
  onDelete?: (item: LocalPropertyItem) => void
  canDelete?: boolean
  onEnroll?: (item: LocalPropertyItem) => void
  onStageTurnIn?: (item: LocalPropertyItem) => void
}

function QtyField({ value, onChange, total }: {
  value: number
  onChange: (n: number) => void
  total: number
}) {
  return (
    <div className={`${INSET} py-2.5 flex items-center justify-between gap-3 border-b border-primary/6`}>
      <span className="text-base md:text-sm text-primary">Quantity</span>
      <CounterInput value={value} onChange={onChange} min={1} max={total} ariaLabel="Quantity" editable />
    </div>
  )
}

export const ItemActionMenu = forwardRef<ItemActionMenuHandle, ItemActionMenuProps>(
  function ItemActionMenu({ items, locations, cardHost, onView, onEdit, onDelete, canDelete, onEnroll, onStageTurnIn }, ref) {
  const splitItem = usePropertyStore(s => s.splitItem)
  const mergeItems = usePropertyStore(s => s.mergeItems)
  const expendItem = usePropertyStore(s => s.expendItem)
  const editItem = usePropertyStore(s => s.editItem)
  const currentUserId = useAuthStore(s => s.user?.id ?? null)
  const isMobile = useIsMobile()
  const rowDensity = useRowDensity()

  const overlayZ = isMobile ? 1300 : undefined

  const [active, setActive] = useState<{ item: LocalPropertyItem; showView: boolean } | null>(null)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('right')
  const [showSplitSheet, setShowSplitSheet] = useState(false)
  const [showMergeSheet, setShowMergeSheet] = useState(false)
  const [showExpendSheet, setShowExpendSheet] = useState(false)
  const [showPmcs, setShowPmcs] = useState(false)
  const [showLabelStock, setShowLabelStock] = useState(false)
  const [splitQty, setSplitQty] = useState(1)
  const [expendQty, setExpendQty] = useState(1)
  const [splitTargetId, setSplitTargetId] = useState<string | null>(null)

  useImperativeHandle(ref, () => ({
    closeCardSheets: () => {
      setShowPmcs(false)
      setShowSplitSheet(false)
      setShowMergeSheet(false)
      setShowExpendSheet(false)
    },
    openMenu: (item, anchor, opts) => {
      setActive({ item, showView: !!opts?.view })
      setAnchorRect(anchor)
      setMenuAlign(opts?.align ?? 'right')
      setShowSplitSheet(false)
      setShowMergeSheet(false)
      setShowExpendSheet(false)
      setShowPmcs(false)
      setShowLabelStock(false)
    },
  }), [])

  const item = active ? (items.find(i => i.id === active.item.id) ?? active.item) : null

  const turnInZoneIds = useMemo(
    () => new Set(locations.filter(l => l.is_turn_in_zone).map(l => l.id)),
    [locations],
  )
  const stagedForTurnIn = !!item?.location_id && turnInZoneIds.has(item.location_id)

  const { exportLabels, labelPreview, downloadLabels, clearLabelPreview, status: labelExportStatus } = usePropertyLabelExport()
  const printLabel = (geometry: LabelPresetKey) => {
    if (!item) return
    setShowLabelStock(false)
    void exportLabels({ items: [{ id: item.id, name: item.name, nsn: item.nsn }], geometry })
  }

  const { share: shareToChat, picker: shareToChatPicker } = useShareToChat({ zIndex: 1300 })
  const handleShareToChat = () => {
    if (!item) return
    const qty = item.is_serialized ? (item.serial_number ? `SN ${item.serial_number}` : 'Serialized') : `Qty ${item.quantity}`
    shareToChat(
      {
        type: 'shared_ref',
        refKind: 'property-item',
        refId: item.id,
        label: item.name || item.nomenclature || 'Item',
        subLabel: item.nsn ? `${qty} · Material/NSN ${item.nsn}` : qty,
      },
      { kind: 'property-item', item },
    )
  }

  const mergeCandidates = useMemo(() =>
    item && !stagedForTurnIn
      ? items.filter(i =>
          i.id !== item.id &&
          !i.is_serialized &&
          !(i.location_id && turnInZoneIds.has(i.location_id)) &&
          i.name.toLowerCase() === item.name.toLowerCase()
        )
      : [],
    [items, item, stagedForTurnIn, turnInZoneIds]
  )

  const splitMergeTarget = useMemo(() =>
    item && splitTargetId
      ? items.find(i =>
          i.id !== item.id &&
          !i.is_serialized &&
          i.location_id === splitTargetId &&
          i.name.toLowerCase() === item.name.toLowerCase() &&
          (item.nsn ? i.nsn === item.nsn : !i.nsn)
        ) ?? null
      : null,
    [splitTargetId, items, item]
  )

  const handleSplit = async () => {
    if (!item || !splitTargetId) return
    setShowSplitSheet(false)
    await splitItem(item.id, splitQty, splitTargetId)
  }

  const handleMerge = async (sourceId: string) => {
    if (!item) return
    setShowMergeSheet(false)
    await mergeItems(sourceId, item.id)
  }

  const canExpend = !!item && expendQty >= 1 && expendQty <= item.quantity
  const handleExpend = async () => {
    if (!item || !canExpend) return
    setShowExpendSheet(false)
    await expendItem(item.id, expendQty)
  }

  const isMine = !!item && !!currentUserId && item.owner_user_id === currentUserId
  const toggleOwnership = () => {
    if (!item) return
    void editItem(item.id, { owner_user_id: isMine ? null : currentUserId })
  }


  if (!item) return null

  const splitTitle = item.quantity > 1 ? 'Split / Move' : 'Move to Location'
  const alreadyStaged = !!item.location_id && !!locations.find(l => l.id === item.location_id)?.is_turn_in_zone

  const mergeHint = splitMergeTarget ? (
    <p className={`${INSET} text-[10pt] text-secondary`}>
      Will merge into existing <span className="font-medium">{splitMergeTarget.name}</span> (×{splitMergeTarget.quantity}) at that location
    </p>
  ) : null

  const mergeIntro = (
    <p className="text-[10pt] text-secondary">
      Select an item to absorb into <span className="font-medium">{item.name}</span> (×{item.quantity}). The selected item will be deleted.
    </p>
  )

  const quantityChildren: ContextMenuItem[] = [
    ...(!item.is_serialized ? [{
      key: 'move',
      label: item.quantity > 1 ? 'Split / Move' : 'Move to location',
      icon: ArrowRightLeft,
      onAction: () => { setSplitQty(1); setSplitTargetId(null); setShowSplitSheet(true) },
    } as ContextMenuItem] : []),
    ...(!item.is_serialized && mergeCandidates.length > 0
      ? [{ key: 'merge', label: 'Merge like items', icon: GitMerge, onAction: () => setShowMergeSheet(true) } as ContextMenuItem]
      : []),
    ...(!item.is_serialized && item.quantity > 0
      ? [{ key: 'expend', label: 'Expend', icon: PackageMinus, onAction: () => { setExpendQty(1); setShowExpendSheet(true) } } as ContextMenuItem]
      : []),
  ]

  const logisticsChildren: ContextMenuItem[] = stagedForTurnIn ? [] : [
    ...(currentUserId ? [{
      key: 'ownership',
      label: isMine ? 'Mark as cluster property' : 'Mark as mine',
      icon: isMine ? Users : UserCheck,
      onAction: toggleOwnership,
    } as ContextMenuItem] : []),
    { key: 'print-label', label: 'Print label', icon: Printer, onAction: () => setShowLabelStock(true) },
    ...(onEnroll ? [{ key: 'enroll', label: item.visual_fingerprint ? 'Update Visual ID' : 'Enroll Visual ID', icon: ScanLine, onAction: () => onEnroll(item) } as ContextMenuItem] : []),
    ...(onStageTurnIn && !alreadyStaged ? [{ key: 'turnin', label: 'Stage for turn-in', icon: PackageMinus, onAction: () => onStageTurnIn(item) } as ContextMenuItem] : []),
  ]

  const mergeRows = mergeCandidates.map(candidate => {
    const candidateLoc = candidate.location_id ? locations.find(l => l.id === candidate.location_id) : null
    return (
      <ListItemRow
        key={candidate.id}
        onClick={() => handleMerge(candidate.id)}
        className={`${rowDensity.pad} border-b border-primary/6 last:border-b-0 active:bg-tertiary/5 transition-colors`}
        center={
          <>
            <p className={`${rowDensity.label} text-primary truncate`}>{candidate.name}</p>
            <p className={`${ROW_META} truncate`}>{candidateLoc?.name ?? 'Unplaced'}</p>
            {candidate.nsn && <p className={`${ROW_META} truncate`}>Material/NSN {candidate.nsn}</p>}
          </>
        }
        right={<span className="text-sm text-primary tabular-nums shrink-0">{candidate.quantity}</span>}
      />
    )
  })

  return (
    <>
      {anchorRect && (
        <AnchoredMenu
          isOpen
          anchorRect={anchorRect}
          onClose={() => setAnchorRect(null)}
          layout="list"
          align={menuAlign}
          items={[
            ...(onView && active?.showView ? [{ key: 'view', label: 'View', icon: Eye, onAction: () => onView(item) } as ContextMenuItem] : []),
            ...(onEdit ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEdit(item) } as ContextMenuItem] : []),
            ...(quantityChildren.length > 0 ? [{ key: 'quantity', label: 'Quantity', icon: Boxes, submenu: quantityChildren } as ContextMenuItem] : []),
            ...(!stagedForTurnIn ? [{ key: 'pmcs', label: 'PMCS', icon: Wrench, onAction: () => setShowPmcs(true) } as ContextMenuItem] : []),
            { key: 'share', label: 'Share to chat', icon: MessageSquare, onAction: handleShareToChat },
            ...(logisticsChildren.length > 0 ? [{ key: 'logistics', label: 'Logistics', icon: Package, submenu: logisticsChildren } as ContextMenuItem] : []),
            ...(onDelete && canDelete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDelete(item) } as ContextMenuItem] : []),
          ]}
        />
      )}

      <OverlayStack
        isOpen={showSplitSheet}
        onClose={() => setShowSplitSheet(false)}
        initial={{ key: 'split' }}
        zIndex={overlayZ}
        cardHost={cardHost}
        maxWidth={360}
        screens={{
          split: {
            title: splitTitle,
            flush: true,
            headerActions: splitTargetId ? (
              <PillButton
                icon={Check}
                accent="success"
                onClick={handleSplit}
                label={splitQty >= item.quantity ? 'Move all' : `Move ${splitQty}`}
              />
            ) : undefined,
            render: () => (
              <div className="py-3 space-y-3">
                {item.quantity > 1 && (
                  <QtyField value={splitQty} onChange={setSplitQty} total={item.quantity} />
                )}
                <LocationPicker
                  locations={locations}
                  value={splitTargetId ?? ''}
                  onChange={setSplitTargetId}
                  placeholder="Destination"
                  contextId={item.location_id}
                  hidden={(l) => !!l.is_turn_in_zone}
                  canPick={(v) => v !== item.location_id}
                />
                {mergeHint}
              </div>
            ),
          },
        }}
      />

      <OverlayStack
        isOpen={showMergeSheet}
        onClose={() => setShowMergeSheet(false)}
        initial={{ key: 'merge' }}
        zIndex={overlayZ}
        cardHost={cardHost}
        maxWidth={360}
        screens={{
          merge: {
            title: 'Merge Like Items',
            flush: true,
            render: () => (
              <div className="pb-1">
                <div className={`${INSET} py-3 border-b border-primary/6`}>{mergeIntro}</div>
                {mergeRows}
              </div>
            ),
          },
        }}
      />

      <OverlayStack
        isOpen={showExpendSheet}
        onClose={() => setShowExpendSheet(false)}
        initial={{ key: 'expend' }}
        zIndex={overlayZ}
        cardHost={cardHost}
        maxWidth={360}
        screens={{
          expend: {
            title: 'Expend',
            flush: true,
            headerActions: canExpend ? <PillButton icon={Check} accent="success" onClick={handleExpend} label="Expend" /> : undefined,
            render: () => (
              <div className="py-3">
                <QtyField value={expendQty} onChange={setExpendQty} total={item.quantity} />
              </div>
            ),
          },
        }}
      />

      <PmcsSheet
        isOpen={showPmcs}
        onClose={() => setShowPmcs(false)}
        subjectId={item.id}
        clinicId={item.clinic_id}
        zIndex={overlayZ}
        cardHost={cardHost}
      />

      <AnchoredMenu
        isOpen={showLabelStock}
        anchorRect={null}
        centered
        header="Print label — choose stock"
        direction="down"
        layout="list"
        items={[
          { key: 'standard', label: 'Address (1" × 2⅝")', onAction: () => printLabel('standard') },
          { key: 'fileFolder', label: 'File folder (⅔" × 3‑7/16")', onAction: () => printLabel('fileFolder') },
        ]}
        onClose={() => setShowLabelStock(false)}
      />

      <PdfPreview
        preview={labelPreview}
        generating={labelExportStatus === 'generating'}
        onDownload={downloadLabels}
        onClose={clearLabelPreview}
        cardHost={cardHost}
        zIndex={overlayZ}
        desktopZIndex={70}
      />

      {shareToChatPicker}
    </>
  )
})
