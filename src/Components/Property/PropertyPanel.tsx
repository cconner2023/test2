import { Fragment, useState, useEffect, useCallback, useRef, useMemo, memo, type CSSProperties, type ReactNode } from 'react'
import { MoreHorizontal, Check, ChevronLeft, History, Map as MapIcon, Camera, ClipboardList, Download, Package, Plus, Pencil, Rows3 } from 'lucide-react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AddFab } from '@/Components/primitives/AddFab'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import type { SliderStop } from '@/Components/primitives/SliderRail'
import { useRestingBottom, remeasureRestingBottoms } from '../../Hooks/useRestingBottom'
import { MAP_SHEET_VH, MAP_SHEET_BODY_PX, SHEET_LIFT_TRANSFORM } from '@/Components/primitives/mapSheet'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useShallow } from 'zustand/react/shallow'
import { PropertyLocationTree } from './PropertyLocationTree'
import { CustodyPanel, type PendingTurnIn } from './CustodyPanel'
import { PdfPreview, PdfPreviewBody, PdfSaveAction } from '@/Components/primitives/PdfPreview'
import { ItemScanner } from './ItemScanner'
import { useHandReceipts, type ReceiptItem } from '../../Hooks/useHandReceipts'
import { buildReprint2062Params, useHandReceiptActions } from '../../Hooks/useHandReceiptActions'
import type { AuditEvent } from '../../lib/auditTypes'
import { useFeatureGate } from '../../lib/featureGate'
import { useDA2062Export } from '../../Hooks/useDA2062Export'
import { useDA3161Export } from '../../Hooks/useDA3161Export'
import type { TurnInDoc } from '../../Types/PropertyTypes'
import { PropertyBreadcrumb } from './PropertyBreadcrumb'
import { PropertySearchOverlay } from './PropertySearchOverlay'
import { PropertyLocationForm, type PropertyLocationFormHandle, type PendingZoneTag } from './PropertyLocationForm'
import { PropertyLocationDetail } from './PropertyLocationDetail'
import { LocationActionMenu, type LocationActionMenuHandle } from './LocationActionMenu'
import { PropertyItemForm, type PropertyItemFormHandle } from './PropertyItemForm'
import { PropertyLocationMap, type MapNavHandle } from './PropertyLocationMap'
import { collectHolderZoneIds, itemIsMine } from '../../Utilities/subCluster'
import { Sheet } from '@/Components/primitives/Sheet'
import { useStack } from '@/Components/primitives/useStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { StackNavContext } from '@/Components/stackNav'
import { createSheetMorphStore, SheetMorphSlot } from '@/Components/primitives/sheetMorph'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { useClinicName } from '../../Hooks/useClinicNameResolver'
import type { LocalPropertyItem, LocalPropertyLocation, HandReceipt } from '../../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../../Types/PropertyTypes'
import { PropertyItemDetail, type PropertyItemDetailHandle } from './PropertyItemDetail'
import { ItemActionMenu, type ItemActionMenuHandle } from './ItemActionMenu'
import { Da2062Detail, da2062DetailSubtitle, type Da2062DetailHandle } from './Da2062Detail'
import { Da2062Editor, type Da2062EditorHandle } from './Da2062Editor'
import { PropertyRecordDetail, type PropertyRecordDetailHandle, type SelectedRecord } from './PropertyRecordDetail'
import { PropertyCSVImport, type PropertyCSVImportHandle } from './PropertyCSVImportDrawer'
import { PropertyShortagePanel, type PropertyShortageHandle } from './PropertyShortagePanel'
import { PropertyAuthorizedPanel } from './PropertyAuthorizedPanel'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../../Utilities/propertyAuthorized'
import { SignOutForm, type SignOutFormHandle } from './SignOutForm'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { PaneCard, PaneSlot, type PaneSide } from '@/Components/primitives/PaneCard'
import { useEscBackout } from '../../Hooks/useEscBackout'


export type PropertyView = 'property' | 'property-detail' | 'property-form'

interface PropertyPanelProps {
  view: PropertyView
  selectedItem?: LocalPropertyItem | null
  onSelectItem?: (item: LocalPropertyItem) => void
  onDeleteItem?: (item: LocalPropertyItem) => void
  onAddItem: () => void
  onBack: () => void
  isMobile?: boolean
  onRegisterAddLocation?: (trigger: () => void) => void
  onRegisterAddItem?: (trigger: () => void) => void
  onRegisterOpenLocations?: (trigger: () => void) => void
  onEnrollItem?: (item: LocalPropertyItem) => void
  onEnrollNewItem?: (item: LocalPropertyItem) => void
  addItems?: ContextMenuItem[]
  onRegisterNewDA2062?: (trigger: () => void) => void
  onRegisterImport?: (trigger: () => void) => void
  onRegisterNavigateZone?: (trigger: (zoneId: string) => void) => void
  onRegisterOpenCustody?: (trigger: () => void) => void
  onRegisterOpenShortages?: (trigger: () => void) => void
  onRegisterFocusItem?: (trigger: (itemId: string) => void) => void
}

type CardSpec = {
  key: string
  title: string
  eyebrow?: ReactNode
  onBack?: () => void
  leading?: ReactNode
  onClose: () => void
  actions?: ReactNode
  body: ReactNode
  footer?: ReactNode
}

function HistoryFooterAction({ onOpen }: { onOpen: () => void }) {
  return (
    <FooterPill>
      <ActionButton icon={History} label="History" onClick={onOpen} />
    </FooterPill>
  )
}

function MoreActionsPill({ onOpen }: { onOpen: (rect: DOMRect) => void }) {
  return (
    <HeaderPill>
      <span className="inline-flex" onClick={(e) => onOpen((e.currentTarget as HTMLElement).getBoundingClientRect())}>
        <PillButton icon={MoreHorizontal} iconSize={18} onClick={() => {}} label="More actions" />
      </span>
    </HeaderPill>
  )
}

function PropertyPaneCard({ spec, side, hidden, loading }: { spec: CardSpec | null; side: PaneSide; hidden: boolean; loading: boolean }) {
  return (
    <PaneCard
      isOpen={!!spec}
      onClose={spec?.onClose ?? (() => {})}
      title={spec?.title ?? ''}
      eyebrow={spec?.eyebrow}
      onBack={spec?.onBack}
      leading={spec?.leading}
      actions={spec?.actions}
      footer={spec?.footer}
      side={side}
      hidden={hidden}
      loading={loading}
      closeOnEsc={false}
    >
      {spec && <Fragment key={spec.key}>{spec.body}</Fragment>}
    </PaneCard>
  )
}

export const PropertyPanel = memo(function PropertyPanel({
  view,
  selectedItem = null,
  onSelectItem,
  onDeleteItem,
  onAddItem,
  onBack,
  isMobile = true,
  onRegisterAddLocation,
  onRegisterAddItem,
  onRegisterOpenLocations,
  onEnrollItem,
  onEnrollNewItem,
  addItems,
  onRegisterNewDA2062,
  onRegisterImport,
  onRegisterNavigateZone,
  onRegisterOpenCustody,
  onRegisterOpenShortages,
  onRegisterFocusItem,
}: PropertyPanelProps) {
  const store = usePropertyStore(
    useShallow((s) => ({
      items: s.items,
      isLoading: s.isLoading,
      clinicId: s.clinicId,
      editingItem: s.editingItem,
      setEditingItem: s.setEditingItem,
      defaultLocationId: s.defaultLocationId,
      setDefaultLocationId: s.setDefaultLocationId,
      locations: s.locations,
      addLocation: s.addLocation,
      editLocation: s.editLocation,
      removeLocation: s.removeLocation,
      editItem: s.editItem,
      removeItem: s.removeItem,
      expendItem: s.expendItem,
      deletePmcsEntry: s.deletePmcsEntry,
      stageTurnIn: s.stageTurnIn,
      verifyTurnIn: s.verifyTurnIn,
      deleteTurnInDoc: s.deleteTurnInDoc,
      unstageTurnInItem: s.unstageTurnInItem,
      holders: s.holders,
      clinicMembers: s.clinicMembers,
      rootLocationId: s.rootLocationId,
      provision: s.provision,
      bumpTagVersion: s.bumpTagVersion,
    })),
  )

  const showAccountability = useFeatureGate('propertyAccountability')
  const currentUserId = useAuthStore(s => s.user?.id ?? null)
  const filterRowCls = (active: boolean) =>
    `w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
      active ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3' : 'hover:bg-secondary/5'
    }`
  const sectionHeader = (label: string) => (
    <div className="shrink-0 px-4 py-2 border-t border-primary/10">
      <p className="text-[10pt] font-medium text-tertiary uppercase tracking-wide">{label}</p>
    </div>
  )
  const {
    receipts,
    turnIns,
    itemsById: receiptItemsById,
    locationNameById: receiptLocationNameById,
    membersById: receiptMembersById,
    loading: receiptsLoading,
    refetch: refetchReceipts,
  } = useHandReceipts(showAccountability ? store.clinicId : null)

  const turnInItemIds = useMemo(() => new Set(turnIns.pending.map((e) => e.item_id)), [turnIns.pending])

  const turnInZone = useMemo(
    () => store.locations.find((l) => l.is_turn_in_zone) ?? null,
    [store.locations],
  )

  const pendingTurnIn = useMemo<PendingTurnIn | null>(() => {
    const entries = turnIns.pending.filter((e) => !!e.hand_receipt_id)
    if (entries.length === 0) return null
    return { docIds: [...new Set(entries.map((e) => e.hand_receipt_id!))], entries }
  }, [turnIns.pending])

  const handleStageTurnIn = useCallback((item: LocalPropertyItem) => { void store.stageTurnIn([item.id]) }, [store])

  const { exportDA3161, da3161Preview, downloadDA3161, clearDA3161Preview, status: da3161Status } = useDA3161Export()
  const handleViewTurnIn = useCallback((doc: TurnInDoc) => {
    const d = new Date(doc.recordedAt)
    const ymd = Number.isNaN(d.getTime())
      ? ''
      : `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    const fromHolder = receiptMembersById.get(doc.recordedBy) ?? {
      id: doc.recordedBy, rank: null, firstName: null, lastName: null, displayName: 'Turn-In',
    }
    const items = doc.entries.map((e) => {
      const it = receiptItemsById.get(e.item_id)
      return {
        name: it?.name ?? 'Item',
        nomenclature: it?.nomenclature ?? null,
        nsn: it?.nsn ?? null,
        serial_number: it?.serial_number ?? null,
        quantity: Math.max(1, e.quantity_delta ?? 1),
      }
    })
    void exportDA3161({ items, fromHolder, requestNo: `TI-${doc.turnInDocId.slice(0, 8).toUpperCase()}`, date: ymd })
  }, [exportDA3161, receiptMembersById, receiptItemsById])

  const { pendingDelete: pendingDeleteReceipt, setPendingDelete: setPendingDeleteReceipt, confirmDelete: confirmDeleteReceipt } =
    useHandReceiptActions({ clinicId: store.clinicId, itemsById: receiptItemsById, membersById: receiptMembersById, refetch: refetchReceipts })

  const { exportDA2062, da2062Preview, downloadDA2062, clearDA2062Preview } = useDA2062Export()
  const handleReprint = useCallback(
    (r: HandReceipt) => { void exportDA2062(buildReprint2062Params(r, receiptItemsById, receiptMembersById)) },
    [exportDA2062, receiptItemsById, receiptMembersById],
  )
  const saveReprint = useCallback(() => { downloadDA2062(); clearDA2062Preview() }, [downloadDA2062, clearDA2062Preview])

  const rosterLoaded = store.holders.size > 0
  const visibleLocations = store.locations.filter(l => {
    if (l.name === ROOT_LOCATION_NAME) return false
    if (rosterLoaded && l.holder_user_id && l.clinic_id === store.clinicId && !store.holders.has(l.holder_user_id)) return false
    return true
  })
  const hasData = visibleLocations.length > 0 || store.items.length > 0
  const firstLoad = store.isLoading && !hasData
  const physicalLocations = useMemo(() => visibleLocations.filter(l => !l.holder_user_id), [visibleLocations])

  const personnelZones = useMemo(() => {
    return visibleLocations
      .filter(l => !!l.holder_user_id)
      .slice()
      .sort((a, b) => {
        const an = store.holders.get(a.holder_user_id!)?.displayName || a.name
        const bn = store.holders.get(b.holder_user_id!)?.displayName || b.name
        return an.localeCompare(bn)
      })
  }, [visibleLocations, store.holders])

  const myZoneIds = useMemo(() => collectHolderZoneIds(store.locations, currentUserId), [store.locations, currentUserId])

  const bookItems = useMemo(
    () => store.items.filter(i => !isLinContainer(i) && !isAuthTarget(i) && !isZoneShadow(i)),
    [store.items],
  )

  const displayItems = useMemo(() => bookItems.filter(i => !i.turned_in_at), [bookItems])

  const mineIds = useMemo(() => {
    const out = new Set<string>()
    if (!currentUserId) return out
    for (const i of displayItems) if (itemIsMine(i, { currentUserId, myZoneIds })) out.add(i.id)
    return out
  }, [displayItems, currentUserId, myZoneIds])

  const treeLocations = useMemo(() => [...physicalLocations, ...personnelZones], [physicalLocations, personnelZones])
  const clinicName = useClinicName(store.clinicId) || 'Cluster'

  const mapRef = useRef<MapNavHandle>(null)
  const itemFormRef = useRef<PropertyItemFormHandle>(null)
  const locationFormRef = useRef<PropertyLocationFormHandle>(null)
  const signOutFormRef = useRef<SignOutFormHandle>(null)
  const itemActionRef = useRef<ItemActionMenuHandle>(null)
  const locationActionRef = useRef<LocationActionMenuHandle>(null)
  const da2062DetailRef = useRef<Da2062DetailHandle>(null)
  const da2062EditorRef = useRef<Da2062EditorHandle>(null)
  const recordDetailRef = useRef<PropertyRecordDetailHandle>(null)
  const itemDetailRef = useRef<PropertyItemDetailHandle>(null)
  const authDetailRef = useRef<PropertyItemDetailHandle>(null)
  const shortageRef = useRef<PropertyShortageHandle>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [cardMorphEl, setCardMorphEl] = useState<HTMLDivElement | null>(null)
  const [cardMorphActive, setCardMorphActive] = useState(false)
  const cardHost = useMemo(() => ({ el: cardMorphEl, onActiveChange: setCardMorphActive }), [cardMorphEl])
  const [sheetMorph] = useState(createSheetMorphStore)
  const [sheetMorphActive, setSheetMorphActive] = useState(false)
  const mobileRootRef = useRef<HTMLDivElement>(null)
  const fabRestRef = useRestingBottom<HTMLDivElement>()
  const fabElRef = useRef<HTMLDivElement | null>(null)
  const sheetPxRef = useRef(0)
  const sheetOverMapRef = useRef(false)
  const applySheetVars = useCallback(() => {
    const px = sheetPxRef.current
    fabElRef.current?.style.setProperty('--property-sheet-h', `${px}px`)
    const el = mobileRootRef.current
    if (!el) return
    el.style.setProperty('--property-sheet-h', `${px}px`)
    el.style.setProperty('--property-map-bottom-inset', `${sheetOverMapRef.current ? px : 0}px`)
  }, [])
  const fabLiftRef = useCallback((el: HTMLDivElement | null) => {
    fabElRef.current = el
    fabRestRef(el)
    el?.style.setProperty('--property-sheet-h', `${sheetPxRef.current}px`)
  }, [fabRestRef])
  const setSheetLift = useCallback((px: number) => {
    sheetPxRef.current = px
    remeasureRestingBottoms()
    applySheetVars()
  }, [applySheetVars])
  useEffect(() => { applySheetVars() })
  const sheetHost = useMemo(() => ({ el: null, onActiveChange: setSheetMorphActive, sheet: sheetMorph }), [sheetMorph])
  const pendingItemZoneRef = useRef<string | null>(null)
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null)
  const [mobileItem, setMobileItem] = useState<LocalPropertyItem | null>(null)
  const [mobileForm, setMobileForm] = useState<
    | { kind: 'item'; item: LocalPropertyItem | null; locationId: string | null }
    | { kind: 'location'; loc: LocalPropertyLocation | null; parentId: string | null; pendingTag?: PendingZoneTag | null }
    | null
  >(null)
  const [drawingZone, setDrawingZone] = useState(false)
  const [startMenuOpen, setStartMenuOpen] = useState(false)
  const startBtnRef = useRef<HTMLButtonElement>(null)
  const clusterLocations = useMemo(() => physicalLocations.filter(l => !l.is_turn_in_zone), [physicalLocations])
  const needsStart =
    !!store.clinicId && !store.isLoading && !drawingZone && clusterLocations.length === 0
  const startItems = useMemo(
    () =>
      addItems?.map((i) =>
        i.onAction
          ? { ...i, onAction: () => { const run = i.onAction!; setStartMenuOpen(false); void store.provision().then(() => run()) } }
          : i,
      ),
    [addItems, store],
  )
  const startEl = needsStart ? (
    <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
      <button
        ref={startBtnRef}
        type="button"
        onClick={() => setStartMenuOpen(true)}
        className="pointer-events-auto flex flex-col items-center gap-2 px-6 text-tertiary active:scale-95 transition-transform"
      >
        <Package className="w-6 h-6" />
        <p className="text-[10pt]">
          {bookItems.length === 0 ? 'No property added. Tap to start' : 'No zones yet. Tap to add one'}
        </p>
      </button>
      {startItems && (
        <AnchoredMenu
          isOpen={startMenuOpen}
          anchorRect={null}
          anchorRef={startBtnRef}
          items={startItems}
          onClose={() => setStartMenuOpen(false)}
          layout="list"
          header="Add"
          centered
        />
      )}
    </div>
  ) : null
  const [desktopSearch, setDesktopSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRowRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const closeSearch = useCallback(() => { setDesktopSearch(''); setSearchOpen(false); searchInputRef.current?.blur() }, [])
  useEffect(() => {
    if (!searchOpen) return
    const onDown = (e: PointerEvent) => {
      if (!searchRowRef.current?.contains(e.target as Node)) setSearchOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [searchOpen])
  const [propertyTab, setPropertyTab] = useState<'map' | 'custody'>('map')
  const [showLocations, setShowLocations] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  const [editLocationTarget, setEditLocationTarget] = useState<{ loc: LocalPropertyLocation | null; parentId: string | null; pendingTag?: PendingZoneTag | null } | null>(null)
  const [pendingDeleteItem, setPendingDeleteItem] = useState<LocalPropertyItem | null>(null)
  const [pendingDeleteLocId, setPendingDeleteLocId] = useState<string | null>(null)
  const [pendingDeleteTurnIn, setPendingDeleteTurnIn] = useState<TurnInDoc | null>(null)
  const [pendingCompleteTurnIn, setPendingCompleteTurnIn] = useState<PendingTurnIn | null>(null)
  const [pendingRemoveTurnIn, setPendingRemoveTurnIn] = useState<PendingTurnIn | null>(null)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [formSaving, setFormSaving] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importBulk, setImportBulk] = useState(false)
  const [importBulkLocationId, setImportBulkLocationId] = useState<string | null>(null)
  const [importEditItems, setImportEditItems] = useState<LocalPropertyItem[] | null>(null)
  const [importEditLocationId, setImportEditLocationId] = useState<string | null>(null)
  const [shortageOpen, setShortageOpen] = useState(false)
  const [authorizedOpen, setAuthorizedOpen] = useState(false)
  const [authForm, setAuthForm] = useState<{ item: LocalPropertyItem | null; parentId: string | null } | null>(null)
  const [authView, setAuthView] = useState<LocalPropertyItem | null>(null)
  const [authImport, setAuthImport] = useState(false)
  const authFormRef = useRef<PropertyItemFormHandle>(null)
  const csvImportRef = useRef<PropertyCSVImportHandle>(null)
  const [csvImportReady, setCsvImportReady] = useState(false)
  const [csvImportInPreview, setCsvImportInPreview] = useState(false)
  const openAuthAdd = useCallback(() => { setAuthImport(false); setAuthView(null); setAuthForm({ item: null, parentId: null }) }, [])
  const openAuthEdit = useCallback((item: LocalPropertyItem) => { setAuthImport(false); setAuthView(null); setAuthForm({ item, parentId: item.parent_item_id ?? null }) }, [])
  const openAuthView = useCallback((item: LocalPropertyItem) => { setAuthImport(false); setAuthForm(null); setAuthView(item) }, [])
  const openAuthAddChild = useCallback((linId: string) => { setAuthImport(false); setAuthView(null); setAuthForm({ item: null, parentId: linId }) }, [])
  const deauthorizeComponent = useCallback((item: LocalPropertyItem) => { void store.editItem(item.id, { quantity_authorized: null }) }, [store])
  const [authViewMenu, setAuthViewMenu] = useState<{ rect: DOMRect } | null>(null)
  const openAuthImport = useCallback(() => { setAuthForm(null); setAuthView(null); setAuthImport(true) }, [])
  const closeAuthMorph = useCallback(() => { setAuthForm(null); setAuthView(null); setAuthImport(false) }, [])
  useEffect(() => { if (!authorizedOpen) { setAuthForm(null); setAuthView(null); setAuthImport(false) } }, [authorizedOpen])
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null)
  const [receiptEditingId, setReceiptEditingId] = useState<string | null>(null)
  const [signInIntent, setSignInIntent] = useState<string | null>(null)
  const signInSeq = useRef(0)
  const [selectedRecord, setSelectedRecord] = useState<SelectedRecord | null>(null)

  const openMobileItemForm = useCallback((item: LocalPropertyItem | null, locationId: string | null) => {
    store.setEditingItem(item)
    store.setDefaultLocationId(locationId)
    setMobileForm({ kind: 'item', item, locationId })
  }, [store])
  const openMobileLocationForm = useCallback((loc: LocalPropertyLocation | null, parentId: string | null) => {
    setMobileForm({ kind: 'location', loc, parentId })
  }, [])
  const closeMobileForm = useCallback(() => { store.setEditingItem(null); setMobileForm(null) }, [store])

  useEffect(() => {
    onRegisterAddLocation?.(() => {
      if (isMobile) { setMobileItem(null); setMobileForm(null) }
      mapRef.current?.startDrawZone(null)
    })
  }, [onRegisterAddLocation, isMobile])

  useEffect(() => {
    onRegisterAddItem?.(() => {
      if (isMobile) { openMobileItemForm(null, null); return }
      store.setDefaultLocationId(null)
      store.setEditingItem(null)
      onAddItem()
    })
  }, [onRegisterAddItem])

  useEffect(() => {
    onRegisterOpenLocations?.(() => {
      setMobileItem(null); setMobileForm(null)
      setSelectedLocationId(null); mapRef.current?.clearSelection(); mapRef.current?.resetZoom()
      setPropertyTab('map')
      setShowLocations(true)
    })
  }, [onRegisterOpenLocations])

  useEffect(() => {
    onRegisterNavigateZone?.((zoneId) => {
      setPropertyTab('map')
      if (isMobile) { setMobileItem(null); setMobileForm(null); setShowLocations(false) }
      mapRef.current?.navigateToZone(zoneId)
    })
  }, [onRegisterNavigateZone, isMobile])

  useEffect(() => {
    onRegisterNewDA2062?.(() => {
      setMobileItem(null)
      setMobileForm(null)
      store.setEditingItem(null)
      setEditLocationTarget(null)
      setSelectedLocationId(null)
      mapRef.current?.clearSelection()
      setSignOutOpen(true)
    })
  }, [onRegisterNewDA2062, store])

  useEffect(() => {
    onRegisterImport?.(() => {
      setMobileItem(null)
      setMobileForm(null)
      store.setEditingItem(null)
      setEditLocationTarget(null)
      setSelectedLocationId(null)
      mapRef.current?.clearSelection()
      setSignOutOpen(false)
      setShortageOpen(false)
      setAuthorizedOpen(false)
      setImportBulk(false)
      setImportEditItems(null)
      setImportOpen(true)
    })
  }, [onRegisterImport, store])

  const openShortages = useCallback(() => {
    setMobileItem(null)
    setMobileForm(null)
    store.setEditingItem(null)
    setEditLocationTarget(null)
    setSelectedLocationId(null)
    mapRef.current?.clearSelection()
    setSignOutOpen(false)
    setImportOpen(false)
    setAuthorizedOpen(false)
    clearDA2062Preview()
    setShortageOpen(true)
  }, [store, clearDA2062Preview])
  useEffect(() => {
    onRegisterOpenShortages?.(() => openShortages())
  }, [onRegisterOpenShortages, openShortages])
  const openAuthorized = useCallback(() => {
    setMobileItem(null)
    setMobileForm(null)
    store.setEditingItem(null)
    setEditLocationTarget(null)
    setSelectedLocationId(null)
    mapRef.current?.clearSelection()
    setSignOutOpen(false)
    setImportOpen(false)
    setShortageOpen(false)
    clearDA2062Preview()
    setAuthorizedOpen(true)
  }, [store, clearDA2062Preview])

  const accountabilityNav = showAccountability ? (
    <div className="flex flex-col">
      <button className={filterRowCls(authorizedOpen)} onClick={openAuthorized}>
        <span className="text-[10pt] font-medium text-primary truncate flex-1">Cluster Hand Receipt</span>
      </button>
      <button className={filterRowCls(shortageOpen)} onClick={openShortages}>
        <span className="text-[10pt] font-medium text-primary truncate flex-1">Cluster Shortages</span>
      </button>
    </div>
  ) : null

  type CameraOp = { kind: 'item' | 'zone'; id: string } | { kind: 'reset' }
  const pendingCameraRef = useRef<CameraOp | null>(null)
  const runCamera = useCallback((c: CameraOp) => {
    if (c.kind === 'item') mapRef.current?.focusItem(c.id)
    else if (c.kind === 'zone') mapRef.current?.navigateToZone(c.id)
    else mapRef.current?.resetZoom()
  }, [])
  const cameraTo = useCallback((c: CameraOp) => {
    if (propertyTab === 'map' && mapRef.current) { runCamera(c); return }
    pendingCameraRef.current = c
    setPropertyTab('map')
  }, [propertyTab, runCamera])
  useEffect(() => {
    if (propertyTab === 'map' && pendingCameraRef.current) {
      const c = pendingCameraRef.current
      pendingCameraRef.current = null
      runCamera(c)
    }
  }, [propertyTab, runCamera])

  const handleSelectItem = useCallback((item: LocalPropertyItem) => {
    setAuthorizedOpen(false)
    setShortageOpen(false)
    setPropertyTab('map')
    const targetZone = item.location_id ?? null
    if (targetZone) {
      if (targetZone !== selectedLocationId) {
        pendingItemZoneRef.current = targetZone
        setTimeout(() => { pendingItemZoneRef.current = null }, 0)
      }
      cameraTo({ kind: 'item', id: item.id })
    }
    if (isMobile) { setMobileItem(item); return }
    onSelectItem?.(item)
  }, [isMobile, onSelectItem, selectedLocationId, cameraTo])

  useEffect(() => {
    onRegisterFocusItem?.((itemId) => {
      const it = store.items.find((i) => i.id === itemId)
      if (it) handleSelectItem(it)
    })
  }, [onRegisterFocusItem, store.items, handleSelectItem])

  const handleLocateReceiptItem = useCallback((receiptItem: ReceiptItem) => {
    setSelectedReceiptId(null)
    setSelectedRecord(null)
    const full = store.items.find(i => i.id === receiptItem.id)
    if (full) handleSelectItem(full)
    else if (receiptItem.location_id) cameraTo({ kind: 'zone', id: receiptItem.location_id })
  }, [store.items, handleSelectItem, cameraTo])

  const handleLocateSubject = useCallback((rec: SelectedRecord) => {
    setSelectedReceiptId(null)
    setSelectedRecord(null)
    if (rec.event.subjectType === 'location') { cameraTo({ kind: 'zone', id: rec.event.subjectId }); return }
    const full = store.items.find(i => i.id === rec.event.subjectId)
    if (full) handleSelectItem(full)
  }, [store.items, handleSelectItem, cameraTo])

  const closeLocationDetail = useCallback(() => {
    setSelectedLocationId(null)
    mapRef.current?.clearSelection()
  }, [])

  const handleSelectReceipt = useCallback((r: HandReceipt) => {
    setSelectedRecord(null)
    setMobileItem(null); setMobileForm(null)
    if (!isMobile && (view === 'property-detail' || view === 'property-form')) onBack()
    closeLocationDetail()
    setReceiptEditingId(null)
    setSignInIntent(null)
    setSelectedReceiptId(r.handReceiptId)
  }, [isMobile, view, onBack, closeLocationDetail])

  const handleEditReceipt = useCallback((r: HandReceipt) => {
    handleSelectReceipt(r)
    setReceiptEditingId(r.handReceiptId)
  }, [handleSelectReceipt])
  const handleSignInReceipt = useCallback((r: HandReceipt) => {
    handleSelectReceipt(r)
    signInSeq.current += 1
    setSignInIntent(`${r.handReceiptId}:${signInSeq.current}`)
  }, [handleSelectReceipt])

  const handleSelectRecord = useCallback((record: SelectedRecord) => {
    setSelectedReceiptId(null)
    setMobileItem(null); setMobileForm(null)
    if (!isMobile && (view === 'property-detail' || view === 'property-form')) onBack()
    closeLocationDetail()
    setSelectedRecord(record)
  }, [isMobile, view, onBack, closeLocationDetail])

  const handleSelectTurnIn = useCallback(() => {
    if (!turnInZone) return
    setSelectedReceiptId(null)
    setSelectedRecord(null)
    setMobileItem(null); setMobileForm(null)
    if (!isMobile && (view === 'property-detail' || view === 'property-form')) onBack()
    setSelectedLocationId(turnInZone.id)
    cameraTo({ kind: 'zone', id: turnInZone.id })
  }, [isMobile, view, onBack, cameraTo, turnInZone])

  const closeRosterDetail = useCallback(() => {
    setSelectedReceiptId(null)
    setReceiptEditingId(null)
    setSignInIntent(null)
    setSelectedRecord(null)
    setSelectedLocationId(null)
    mapRef.current?.clearSelection()
  }, [])

  const clearDetailSurfaces = useCallback(() => {
    setEditLocationTarget(null)
    setSignOutOpen(false)
    setImportOpen(false)
    setShortageOpen(false)
    setAuthorizedOpen(false)
    clearDA2062Preview()
    setSelectedReceiptId(null)
    setReceiptEditingId(null)
    setSignInIntent(null)
    setSelectedRecord(null)
  }, [clearDA2062Preview])

  const openCustody = useCallback(() => {
    setMobileItem(null)
    setMobileForm(null)
    setShowLocations(false)
    store.setEditingItem(null)
    closeLocationDetail()
    closeRosterDetail()
    clearDetailSurfaces()
    if (!isMobile && (view === 'property-detail' || view === 'property-form')) onBack()
    setPropertyTab('custody')
  }, [store, isMobile, view, onBack, closeLocationDetail, closeRosterDetail, clearDetailSurfaces])

  useEffect(() => {
    onRegisterOpenCustody?.(openCustody)
  }, [onRegisterOpenCustody, openCustody])

  useEffect(() => {
    if (selectedReceiptId && !receipts.some(r => r.handReceiptId === selectedReceiptId)) {
      setSelectedReceiptId(null)
      setReceiptEditingId(null)
    }
  }, [receipts, selectedReceiptId])

  const selectedReceipt = selectedReceiptId
    ? receipts.find(r => r.handReceiptId === selectedReceiptId) ?? null
    : null

  const da2062Editing =
    !!selectedReceipt && selectedReceipt.status !== 'returned' && receiptEditingId === selectedReceipt.handReceiptId

  const handleRemoveTurnIn = useCallback(async (turnIn: PendingTurnIn) => {
    for (const e of turnIn.entries) {
      if (e.hand_receipt_id) await store.unstageTurnInItem(e.hand_receipt_id, e.item_id)
    }
  }, [store])

  const handleConfirmCompleteTurnIn = useCallback(async () => {
    if (!pendingCompleteTurnIn) return
    const docIds = pendingCompleteTurnIn.docIds
    setPendingCompleteTurnIn(null)
    for (const docId of docIds) await store.verifyTurnIn(docId)
    if (turnInZone && selectedLocationId === turnInZone.id) closeLocationDetail()
  }, [pendingCompleteTurnIn, store, turnInZone, selectedLocationId, closeLocationDetail])

  const handleConfirmRemoveTurnIn = useCallback(async () => {
    if (!pendingRemoveTurnIn) return
    const turnIn = pendingRemoveTurnIn
    setPendingRemoveTurnIn(null)
    await handleRemoveTurnIn(turnIn)
    if (turnInZone && selectedLocationId === turnInZone.id) closeLocationDetail()
  }, [pendingRemoveTurnIn, handleRemoveTurnIn, turnInZone, selectedLocationId, closeLocationDetail])

  const handleScanLocate = useCallback((itemId: string) => {
    setShowScanner(false)
    const full = store.items.find(i => i.id === itemId)
    if (full) handleSelectItem(full)
    setPropertyTab('map')
  }, [store.items, handleSelectItem])

  const handleScanExpend = useCallback((itemId: string, quantity: number) => {
    setShowScanner(false)
    store.expendItem(itemId, quantity)
  }, [store])

  const handleScanLocateZone = useCallback((zoneId: string) => {
    setShowScanner(false)
    cameraTo({ kind: 'zone', id: zoneId })
  }, [cameraTo])

  const scannerEl = showScanner ? (
    <ItemScanner
      items={store.items}
      onLocate={handleScanLocate}
      onLocateZone={handleScanLocateZone}
      onMatch={handleScanExpend}
      onClose={() => setShowScanner(false)}
    />
  ) : null

  useEffect(() => {
    if (!mobileItem) return
    const fresh = store.items.find(i => i.id === mobileItem.id)
    if (fresh && fresh !== mobileItem) setMobileItem(fresh)
    else if (!fresh) setMobileItem(null)
  }, [store.items, mobileItem])

  const handleEditLocation = useCallback((loc: LocalPropertyLocation) => {
    if (isMobile) { openMobileLocationForm(loc, null); return }
    clearDetailSurfaces()
    setEditLocationTarget({ loc, parentId: null })
  }, [isMobile, openMobileLocationForm, clearDetailSurfaces])

  const handleAddChildLocation = useCallback((parentId: string | null) => {
    if (isMobile) { setMobileItem(null); setMobileForm(null) }
    mapRef.current?.startDrawZone(parentId)
  }, [isMobile])

  const handleZoneDrawn = useCallback((rect: { x: number; y: number; width: number; height: number }, canvasId: string) => {
    const parentId = canvasId === store.rootLocationId ? null : canvasId
    const pendingTag: PendingZoneTag = { canvasId, ...rect }
    if (isMobile) { setMobileForm({ kind: 'location', loc: null, parentId, pendingTag }); return }
    clearDetailSurfaces()
    setEditLocationTarget({ loc: null, parentId, pendingTag })
  }, [isMobile, store.rootLocationId, clearDetailSurfaces])

  const handleEditItemRow = useCallback((item: LocalPropertyItem) => {
    if (isMobile) { openMobileItemForm(item, item.location_id ?? null); return }
    clearDetailSurfaces()
    store.setEditingItem(item)
    store.setDefaultLocationId(item.location_id ?? null)
    onAddItem()
  }, [isMobile, openMobileItemForm, store, onAddItem, clearDetailSurfaces])

  const handleAddItemAtLocation = useCallback((locationId: string | null) => {
    if (isMobile) { openMobileItemForm(null, locationId); return }
    clearDetailSurfaces()
    store.setDefaultLocationId(locationId)
    store.setEditingItem(null)
    onAddItem()
  }, [store, isMobile, onAddItem, openMobileItemForm, clearDetailSurfaces])

  const openBulkAdd = useCallback(() => {
    setImportBulkLocationId(store.defaultLocationId ?? null)
    store.setEditingItem(null)
    if (isMobile) closeMobileForm()
    else onBack()
    setImportBulk(true)
    setImportEditItems(null)
    setImportOpen(true)
  }, [store, isMobile, closeMobileForm, onBack])

  const zoneEditItems = useCallback((locId: string) =>
    store.items.filter(i =>
      i.location_id === locId && !i.deleted_at && !i.turned_in_at &&
      !isLinContainer(i) && !isAuthTarget(i) && !isZoneShadow(i)
    ), [store.items])

  const openEditItems = useCallback((locId: string) => {
    const editItems = zoneEditItems(locId)
    if (!editItems.length) return
    setMobileItem(null)
    setMobileForm(null)
    store.setEditingItem(null)
    setEditLocationTarget(null)
    setSelectedLocationId(null)
    mapRef.current?.clearSelection()
    setSignOutOpen(false)
    setShortageOpen(false)
    setAuthorizedOpen(false)
    setImportBulk(false)
    setImportEditItems(editItems)
    setImportEditLocationId(locId)
    setImportOpen(true)
  }, [store, zoneEditItems])

  const handleImportBack = useCallback(() => {
    if (importEditItems) {
      const loc = importEditLocationId
      setImportOpen(false)
      setImportEditItems(null)
      setImportEditLocationId(null)
      if (loc) {
        setSelectedLocationId(loc)
        cameraTo({ kind: 'zone', id: loc })
      }
      return
    }
    csvImportRef.current?.back()
  }, [importEditItems, importEditLocationId, cameraTo])

  const handleSelectLocationDesktop = useCallback((loc: LocalPropertyLocation) => {
    if (propertyTab === 'map' && selectedLocationId === loc.id) mapRef.current?.resetZoom()
    else cameraTo({ kind: 'zone', id: loc.id })
  }, [propertyTab, selectedLocationId, cameraTo])

  const openLocationMenu = useCallback((loc: LocalPropertyLocation, rect: DOMRect, opts?: { align?: 'left' | 'right' }) => {
    locationActionRef.current?.openMenu(loc, rect, opts)
  }, [])

  const handleBreadcrumbNavigate = useCallback((id: string | null) => {
    if (isMobile) {
      setMobileItem(null); closeMobileForm()
      if (id) {
        mapRef.current?.navigateToZone(id)
      } else {
        closeLocationDetail(); mapRef.current?.resetZoom(); setShowLocations(true)
      }
      return
    }
    if (view === 'property-detail' || view === 'property-form') onBack()
    if (id) mapRef.current?.navigateToZone(id)
    else mapRef.current?.resetZoom()
  }, [isMobile, view, onBack, closeMobileForm, closeLocationDetail])

  const handleConfirmDeleteItem = useCallback(async () => {
    if (!pendingDeleteItem) return
    await store.removeItem(pendingDeleteItem.id)
    setPendingDeleteItem(null)
  }, [pendingDeleteItem, store])

  const handleConfirmDeleteTurnIn = useCallback(async () => {
    if (!pendingDeleteTurnIn) return
    await store.deleteTurnInDoc(pendingDeleteTurnIn.turnInDocId)
    setPendingDeleteTurnIn(null)
  }, [pendingDeleteTurnIn, store])

  const openItemMenu = useCallback(
    (item: LocalPropertyItem, rect: DOMRect, opts?: { view?: boolean; align?: 'left' | 'right' }) =>
      itemActionRef.current?.openMenu(item, rect, opts),
    [],
  )
  const resolveStoreItem = useCallback(
    (ri: ReceiptItem) => store.items.find((i) => i.id === ri.id) ?? null,
    [store.items],
  )
  const openReceiptItemMenu = useCallback((ri: ReceiptItem, rect: DOMRect) => {
    const full = resolveStoreItem(ri)
    if (full) openItemMenu(full, rect, { view: true })
  }, [resolveStoreItem, openItemMenu])

  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<AuditEvent | null>(null)
  const handleConfirmDeleteRecord = useCallback(async () => {
    const ev = pendingDeleteRecord
    setPendingDeleteRecord(null)
    if (!ev) return
    await store.deletePmcsEntry(ev.id)
    if (selectedRecord?.event.id === ev.id) closeRosterDetail()
  }, [pendingDeleteRecord, store, selectedRecord, closeRosterDetail])

  const handleConfirmDeleteLocation = useCallback(async () => {
    if (!pendingDeleteLocId) return
    await store.removeLocation(pendingDeleteLocId)
    if (pendingDeleteLocId === selectedLocationId) {
      setSelectedLocationId(null)
      mapRef.current?.clearSelection()
    }
    setPendingDeleteLocId(null)
  }, [pendingDeleteLocId, store, selectedLocationId])

  const mapEl = store.clinicId ? (
    <PropertyLocationMap
      ref={mapRef}
      clinicId={store.clinicId}
      clinicName={clinicName}
      locations={visibleLocations}
      items={displayItems}
      mineIds={mineIds}
      onCreateLocation={store.addLocation}
      onDeleteLocation={store.removeLocation}
      onEditItem={(id, updates) => store.editItem(id, updates)}
      onUpdateLocation={(id, updates) => store.editLocation(id, updates)}
      onSelectItem={handleSelectItem}
      selectedItem={isMobile ? mobileItem : ((view === 'property-detail' || view === 'property-form') ? selectedItem : null)}
      onCreateItem={() => handleAddItemAtLocation(null)}
      onSelectZone={(id) => {
        setSelectedLocationId(id)
        if (id) { setAuthorizedOpen(false); setShortageOpen(false) }
        if (id && id === pendingItemZoneRef.current) return
        setMobileItem(null); setMobileForm(null)
        if (!isMobile && (view === 'property-detail' || view === 'property-form')) onBack()
      }}
      onZoneDrawn={handleZoneDrawn}
      onDrawingChange={setDrawingZone}
    />
  ) : null

  const selectedLocation = selectedLocationId ? visibleLocations.find(l => l.id === selectedLocationId) ?? null : null

  const islandFab = addItems ? (
    <div
      ref={fabLiftRef}
      className="absolute right-4 transition-transform duration-300 ease-out"
      style={{ transform: SHEET_LIFT_TRANSFORM('--property-sheet-h') }}
    >
      <AddFab label="Add" items={addItems} />
    </div>
  ) : null

  const itemActionMenuEl = (
    <>
      <ItemActionMenu
        ref={itemActionRef}
        items={store.items}
        locations={visibleLocations}
        cardHost={isMobile ? sheetHost : cardHost}
        onView={handleSelectItem}
        onEdit={handleEditItemRow}
        onDelete={onDeleteItem ? (it) => setPendingDeleteItem(it) : undefined}
        canDelete={!!onDeleteItem}
        onEnroll={onEnrollItem ? (it) => onEnrollItem(it) : undefined}
        onStageTurnIn={onDeleteItem ? (it) => handleStageTurnIn(it) : undefined}
      />
    </>
  )

  const turnIn3161PreviewEl = (
    <PdfPreview
      preview={da3161Preview}
      generating={da3161Status === 'generating'}
      onDownload={downloadDA3161}
      onClose={clearDA3161Preview}
      cardHost={isMobile ? sheetHost : cardHost}
      zIndex={1600}
      desktopZIndex={70}
      title="DA 3161"
    />
  )

  const locationActionMenuEl = (
    <LocationActionMenu
      ref={locationActionRef}
      items={store.items}
      locations={visibleLocations}
      cardHost={isMobile ? sheetHost : cardHost}
      onEdit={handleEditLocation}
      onNewItem={(loc) => handleAddItemAtLocation(loc.id)}
      onNewArea={(loc) => handleAddChildLocation(loc.id)}
      onAddLevel={(loc) => mapRef.current?.addFloorTo(loc.id)}
      onEditItems={(loc) => openEditItems(loc.id)}
      onDelete={(loc) => setPendingDeleteLocId(loc.id)}
      canDelete={!!onDeleteItem}
      onCompleteTurnIn={onDeleteItem && pendingTurnIn ? () => setPendingCompleteTurnIn(pendingTurnIn) : undefined}
      onRemoveTurnIn={onDeleteItem && pendingTurnIn ? () => setPendingRemoveTurnIn(pendingTurnIn) : undefined}
    />
  )

  const tabStops: SliderStop[] = [
    { id: 'map', title: 'Map', icon: <MapIcon className="w-5 h-5" /> },
    { id: 'camera', title: 'Camera', icon: <Camera className="w-5 h-5" />, momentary: true },
    ...(showAccountability
      ? [{ id: 'custody', title: 'Sign-outs', icon: <ClipboardList className="w-5 h-5" /> }]
      : []),
  ]

  const selectTab = (id: string) => {
    if (id === 'camera') { setShowScanner(true); return }
    if (id === 'custody') { openCustody(); return }
    closeRosterDetail()
    setPropertyTab('map')
  }

  const custodyPanelEl = store.clinicId ? (
    <CustodyPanel
      clinicId={store.clinicId}
      receipts={receipts}
      itemsById={receiptItemsById}
      locationNameById={receiptLocationNameById}
      membersById={receiptMembersById}
      loading={receiptsLoading}
      onLocateItem={handleLocateReceiptItem}
      onSelectReceipt={handleSelectReceipt}
      onSelectRecord={handleSelectRecord}
      onOpenItemMenu={openReceiptItemMenu}
      onEditReceipt={onDeleteItem ? handleEditReceipt : undefined}
      onSignInReceipt={onDeleteItem ? handleSignInReceipt : undefined}
      onPrintReceipt={handleReprint}
      onDeleteReceipt={onDeleteItem ? setPendingDeleteReceipt : undefined}
      onDeleteRecord={onDeleteItem ? setPendingDeleteRecord : undefined}
      turnIns={turnIns}
      onSelectTurnIn={onDeleteItem ? handleSelectTurnIn : undefined}
      onCompleteTurnIn={onDeleteItem ? setPendingCompleteTurnIn : undefined}
      onRemoveTurnIn={onDeleteItem ? setPendingRemoveTurnIn : undefined}
      onViewTurnIn={handleViewTurnIn}
      onDeleteTurnIn={onDeleteItem ? setPendingDeleteTurnIn : undefined}
      turnInZoneOpen={!!turnInZone && selectedLocationId === turnInZone.id}
      selectedReceiptId={selectedReceiptId}
      selectedRecordId={selectedRecord?.event.id ?? null}
    />
  ) : null

  const activeForm =
    da2062Editing && selectedReceipt ? (
      <Da2062Editor
        ref={da2062EditorRef}
        receipt={selectedReceipt}
        clinicId={store.clinicId!}
        itemsById={receiptItemsById}
        membersById={receiptMembersById}
        refetch={refetchReceipts}
        receipts={receipts}
        onDone={() => setReceiptEditingId(null)}
        onSavingChange={setFormSaving}
      />
    ) : authorizedOpen && authForm ? (
      <PropertyItemForm
        ref={authFormRef}
        editingItem={authForm.item}
        showAuthorized
        initialParentId={authForm.parentId}
        onClose={closeAuthMorph}
        onSavingChange={setFormSaving}
      />
    ) : signOutOpen ? (
      <SignOutForm ref={signOutFormRef} onClose={() => setSignOutOpen(false)} onSavingChange={setFormSaving} cardHost={isMobile ? sheetHost : cardHost} />
    ) : mobileForm?.kind === 'item' ? (
      <PropertyItemForm
        ref={itemFormRef}
        editingItem={store.editingItem}
        onClose={closeMobileForm}
        onEnrollNew={onEnrollNewItem}
        onSavingChange={setFormSaving}
      />
    ) : mobileForm?.kind === 'location' ? (
      <PropertyLocationForm
        ref={locationFormRef}
        editingLocation={mobileForm.loc}
        defaultParentId={mobileForm.parentId}
        pendingTag={mobileForm.pendingTag}
        onClose={() => setMobileForm(null)}
        onSavingChange={setFormSaving}
      />
    ) : null
  const formKey =
    da2062Editing && selectedReceipt ? `2062-edit:${selectedReceipt.handReceiptId}`
    : authorizedOpen && authForm ? `auth:${authForm.item?.id ?? 'new'}:${authForm.parentId ?? ''}`
    : signOutOpen ? 'signout'
    : mobileForm?.kind === 'item' ? `item:${store.editingItem?.id ?? 'new'}`
    : mobileForm?.kind === 'location' ? `location:${mobileForm.loc?.id ?? 'new'}`
    : 'none'
  const formStack = useStack({
    isOpen: activeForm != null,
    initial: { key: formKey },
    screens: { [formKey]: { render: () => activeForm } },
  })
  const formDrilled = activeForm != null && formStack.canBack
  const formBody = (
    <StackNavContext.Provider value={formStack.nav}>
      <LayeredStackBody frames={formStack.frames} searchPlaceholder={formStack.searchPlaceholder} />
    </StackNavContext.Provider>
  )

  useEffect(() => {
    itemActionRef.current?.closeCardSheets()
    locationActionRef.current?.closeCardSheets()
  }, [isMobile, selectedLocationId, selectedItem?.id, mobileItem?.id])

  const detailCardOpen = view === 'property-form' || view === 'property-detail' || !!editLocationTarget || !!selectedLocation || signOutOpen || importOpen || shortageOpen || authorizedOpen || !!da2062Preview || !!selectedReceipt || !!selectedRecord
  useEscBackout(!isMobile && detailCardOpen, () => {
    if (cardMorphActive) return
    if (importOpen) { setImportOpen(false); return }
    if (shortageOpen) { setShortageOpen(false); return }
    if (authorizedOpen) { setAuthorizedOpen(false); return }
    if (da2062Preview) { clearDA2062Preview(); return }
    if (editLocationTarget) { setEditLocationTarget(null); return }
    if (signOutOpen) { setSignOutOpen(false); return }
    if (da2062Editing) { setReceiptEditingId(null); return }
    if (selectedReceipt || selectedRecord) { closeRosterDetail(); return }
    if (view === 'property-form') { store.setEditingItem(null); onBack(); return }
    if (view === 'property-detail') { onBack(); closeLocationDetail(); return }
    if (selectedLocation) { closeLocationDetail(); return }
  })

  if (!isMobile) {
    const desktopSearching = desktopSearch.trim().length > 0


    const baseCard: CardSpec | null = editLocationTarget ? {
      key: `location-form:${editLocationTarget.loc?.id ?? 'new'}`,
      title: editLocationTarget.loc ? 'Edit Location' : 'New Location',
      onClose: () => setEditLocationTarget(null),
      actions: <PillButton icon={Check} iconSize={18} accent="success" onClick={() => locationFormRef.current?.submit()} label="Save" />,
      body: (
        <PropertyLocationForm
          ref={locationFormRef}
          editingLocation={editLocationTarget.loc}
          defaultParentId={editLocationTarget.parentId}
          pendingTag={editLocationTarget.pendingTag}
          onClose={() => setEditLocationTarget(null)}
          onSavingChange={setFormSaving}
        />
      ),
    } : signOutOpen ? {
      key: 'sign-out',
      title: 'New DA 2062',
      onClose: () => setSignOutOpen(false),
      actions: <PillButton icon={Check} iconSize={18} accent="success" onClick={() => signOutFormRef.current?.submit()} label="Sign out" />,
      body: <SignOutForm ref={signOutFormRef} onClose={() => setSignOutOpen(false)} onSavingChange={setFormSaving} cardHost={isMobile ? sheetHost : cardHost} />,
    } : selectedReceipt ? {
      key: `receipt:${selectedReceipt.handReceiptId}`,
      eyebrow: da2062DetailSubtitle(selectedReceipt),
      title: selectedReceipt.recipientLabel,
      onClose: da2062Editing ? () => setReceiptEditingId(null) : closeRosterDetail,
      leading: da2062Editing ? undefined : <MoreActionsPill onOpen={(rect) => da2062DetailRef.current?.openMenu(rect)} />,
      actions: da2062Editing
        ? <PillButton icon={Check} iconSize={18} accent="success" onClick={() => da2062EditorRef.current?.submit()} label="Save" />
        : undefined,
      body: da2062Editing ? (
        <Da2062Editor
          ref={da2062EditorRef}
          receipt={selectedReceipt}
          clinicId={store.clinicId!}
          itemsById={receiptItemsById}
          membersById={receiptMembersById}
          refetch={refetchReceipts}
          receipts={receipts}
          onDone={() => setReceiptEditingId(null)}
          onSavingChange={setFormSaving}
        />
      ) : (
        <Da2062Detail
          ref={da2062DetailRef}
          receipt={selectedReceipt}
          clinicId={store.clinicId!}
          itemsById={receiptItemsById}
          locationNameById={receiptLocationNameById}
          membersById={receiptMembersById}
          refetch={refetchReceipts}
          onLocateItem={handleLocateReceiptItem}
          onReprint={handleReprint}
          onEdit={() => setReceiptEditingId(selectedReceipt.handReceiptId)}
          drawerRef={panelRef}
          signInIntent={signInIntent?.startsWith(`${selectedReceipt.handReceiptId}:`) ? signInIntent : null}
        />
      ),
    } : selectedRecord ? {
      key: `record:${selectedRecord.event.id}`,
      title: selectedRecord.title,
      eyebrow: (
        <button
          type="button"
          onClick={() => handleLocateSubject(selectedRecord)}
          className="block max-w-full truncate text-left hover:text-primary active:scale-95 transition-all"
        >
          {selectedRecord.label}
        </button>
      ),
      onClose: closeRosterDetail,
      leading: <MoreActionsPill onOpen={(rect) => recordDetailRef.current?.openMenu(rect)} />,
      body: (
        <PropertyRecordDetail
          ref={recordDetailRef}
          record={selectedRecord}
          onDeleted={closeRosterDetail}
          onEdited={closeRosterDetail}
          containerRef={panelRef}
        />
      ),
    } : view === 'property-detail' && selectedItem ? {
      key: `item:${selectedItem.id}`,
      eyebrow: (
        <PropertyBreadcrumb
          parentId={selectedItem.location_id ?? null}
          locations={visibleLocations}
          rootLabel={clinicName}
          onNavigate={handleBreadcrumbNavigate}
        />
      ),
      title: selectedItem.name,
      onClose: () => { onBack(); closeLocationDetail() },
      leading: <MoreActionsPill onOpen={(rect) => openItemMenu(selectedItem, rect, { align: 'left' })} />,
      body: (
        <PropertyItemDetail
          ref={itemDetailRef}
          item={selectedItem}
          locations={visibleLocations}
          holders={store.holders}
          items={store.items}
          onLocateFiller={handleSelectItem}
          cardHost={isMobile ? sheetHost : cardHost}
        />
      ),
      footer: <HistoryFooterAction onOpen={() => itemDetailRef.current?.openHistory()} />,
    } : view === 'property-form' ? {
      key: 'item-form',
      title: store.editingItem ? 'Edit Item' : 'New Item',
      onClose: () => { store.setEditingItem(null); onBack() },
      actions: (
        <>
          {!store.editingItem && <PillButton icon={Rows3} iconSize={18} onClick={openBulkAdd} label="Add multiple" />}
          <PillButton icon={Check} iconSize={18} accent="success" onClick={() => itemFormRef.current?.submit()} label="Save" />
        </>
      ),
      body: (
        <PropertyItemForm
          ref={itemFormRef}
          editingItem={store.editingItem}
          onClose={() => { store.setEditingItem(null); onBack() }}
          onEnrollNew={onEnrollNewItem}
          onSavingChange={setFormSaving}
        />
      ),
    } : view === 'property' && selectedLocation ? {
      key: `zone:${selectedLocation.id}`,
      eyebrow: (
        <PropertyBreadcrumb
          parentId={selectedLocation.parent_id ?? null}
          locations={visibleLocations}
          rootLabel={clinicName}
          onNavigate={handleBreadcrumbNavigate}
        />
      ),
      title: selectedLocation.name,
      onClose: closeLocationDetail,
      leading: <MoreActionsPill onOpen={(rect) => openLocationMenu(selectedLocation, rect, { align: 'left' })} />,
      body: (
        <PropertyLocationDetail
          location={selectedLocation}
          locations={visibleLocations}
          items={store.items}
          holders={store.holders}
          onNavigateZone={(id) => mapRef.current?.navigateToZone(id)}
          onSelectItem={handleSelectItem}
          onOpenItemMenu={openItemMenu}
          onOpenLocationMenu={openLocationMenu}
          cardHost={isMobile ? sheetHost : cardHost}
        />
      ),
    } : propertyTab === 'custody' && custodyPanelEl ? {
      key: 'custody',
      title: 'Sign-outs',
      onClose: () => selectTab('map'),
      body: custodyPanelEl,
    } : null

    const overlayOpen = !!(da2062Preview || authorizedOpen || shortageOpen || importOpen)
    const overlayCard: CardSpec | null = da2062Preview ? {
      key: 'reprint',
      title: da2062Preview.filename,
      onClose: clearDA2062Preview,
      actions: <PdfSaveAction preview={da2062Preview} onSave={saveReprint} />,
      body: <PdfPreviewBody preview={da2062Preview} />,
    } : authorizedOpen ? {
      key: 'authorized',
      ...(authForm || authView || authImport ? {
        onBack: authImport ? () => csvImportRef.current?.back() : closeAuthMorph,
        leading: authImport && csvImportInPreview
          ? <HeaderPill><PillButton icon={MoreHorizontal} iconSize={18} onClick={() => csvImportRef.current?.openMenu()} label="Import actions" /></HeaderPill>
          : authView
            ? <MoreActionsPill onOpen={(rect) => setAuthViewMenu({ rect })} />
            : undefined,
        title: authForm ? (authForm.item ? 'Edit authorized item' : 'Add authorized item') : authView ? authView.name : 'Import Property CSV',
        actions: (
          <>
            {authForm && <PillButton icon={Check} iconSize={18} accent="success" onClick={() => authFormRef.current?.submit()} label="Save" />}
            {authImport && csvImportReady && <PillButton icon={Check} iconSize={18} accent="success" onClick={() => csvImportRef.current?.apply()} label="Import" />}
          </>
        ),
      } : {
        leading: (
          <HeaderPill>
            <PillButton icon={Download} iconSize={18} onClick={openAuthImport} label="Import from CSV" />
          </HeaderPill>
        ),
        title: 'Authorized items',
        actions: <PillButton icon={Plus} iconSize={18} onClick={openAuthAdd} label="Add authorized item" />,
      }),
      onClose: () => setAuthorizedOpen(false),
      body: authForm ? (
        <PropertyItemForm
          ref={authFormRef}
          editingItem={authForm.item}
          showAuthorized
          initialParentId={authForm.parentId}
          onClose={closeAuthMorph}
          onSavingChange={setFormSaving}
        />
      ) : (
        <div className="px-4 py-4 pb-8">
          {authView ? (
            <PropertyItemDetail
              ref={authDetailRef}
              item={authView}
              locations={visibleLocations}
              holders={store.holders}
              items={store.items}
              onViewComponent={openAuthView}
              onEditComponent={openAuthEdit}
              onDeleteComponent={deauthorizeComponent}
              onLocateFiller={handleSelectItem}
              cardHost={isMobile ? sheetHost : cardHost}
            />
          ) : authImport ? (
            <PropertyCSVImport ref={csvImportRef} onReadyChange={setCsvImportReady} onInPreviewChange={setCsvImportInPreview} onClose={closeAuthMorph} />
          ) : (
            <PropertyAuthorizedPanel
              onClose={() => setAuthorizedOpen(false)}
              onEdit={openAuthEdit}
              onView={openAuthView}
            />
          )}
        </div>
      ),
      footer: authView && !authForm
        ? <HistoryFooterAction onOpen={() => authDetailRef.current?.openHistory()} />
        : undefined,
    } : shortageOpen ? {
      key: 'shortages',
      title: 'Shortages',
      onClose: () => setShortageOpen(false),
      actions: <PillButton icon={Download} iconSize={18} onClick={() => shortageRef.current?.exportAnnex()} label="DA 2062 shortage annex" />,
      body: (
        <div className="px-4 py-4 pb-8">
          <PropertyShortagePanel ref={shortageRef} onClose={() => setShortageOpen(false)} stagedTurnInIds={turnInItemIds} onLocate={handleSelectItem} cardHost={isMobile ? sheetHost : cardHost} />
        </div>
      ),
    } : importOpen ? {
      key: 'import',
      title: importEditItems ? 'Edit items' : importBulk ? 'Add items' : 'Import Property CSV',
      onBack: csvImportInPreview ? handleImportBack : undefined,
      onClose: () => setImportOpen(false),
      actions: csvImportReady
        ? <PillButton icon={Check} iconSize={18} accent="success" onClick={() => csvImportRef.current?.apply()} label={importEditItems ? 'Save' : importBulk ? 'Add' : 'Import'} />
        : undefined,
      body: (
        <div className="px-4 py-4 pb-8">
          <PropertyCSVImport ref={csvImportRef} bulk={importBulk} defaultLocationId={importBulkLocationId} editItems={importEditItems ?? undefined} onReadyChange={setCsvImportReady} onInPreviewChange={setCsvImportInPreview} onClose={() => setImportOpen(false)} />
        </div>
      ),
    } : null

    const cardSide = propertyTab === 'custody' ? 'right' : 'left'
    const slotHidden = drawingZone && !cardMorphActive

    return (
      <>
        <div ref={panelRef} className="flex h-full relative">
          <DesktopRail>
            <RailSearchRow
              rowRef={searchRowRef}
              inputRef={searchInputRef}
              value={desktopSearch}
              onChange={(v) => { setDesktopSearch(v); setSearchOpen(true) }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setSearchOpen(false); searchInputRef.current?.blur() } }}
              placeholder="Search items, serials, locations"
              onCancel={searchOpen || desktopSearching ? closeSearch : undefined}
              dropdown={searchOpen && desktopSearching ? (
                <PropertySearchOverlay
                  isVisible
                  value={desktopSearch}
                  items={store.items}
                  locations={visibleLocations}
                  holders={store.holders}
                  receipts={receipts}
                  receiptItemsById={receiptItemsById}
                  showReceipts={showAccountability}
                  onSelectItem={(item) => { closeSearch(); clearDetailSurfaces(); handleSelectItem(item) }}
                  onOpenLocation={(loc) => { closeSearch(); clearDetailSurfaces(); mapRef.current?.navigateToZone(loc.id) }}
                  onSelectReceiptItem={(item) => { closeSearch(); clearDetailSurfaces(); handleLocateReceiptItem(item) }}
                />
              ) : null}
            />
            <div className="flex-1 min-h-0 overflow-y-auto">
              {accountabilityNav}
              {sectionHeader('Zones')}
              {firstLoad ? (
                <SkeletonRows count={5} variant="icon" divided={false} />
              ) : (
                <PropertyLocationTree
                  locations={treeLocations}
                  items={displayItems}
                  clinicName={clinicName}
                  holders={store.holders}
                  searchQuery=""
                  hoverActions
                  currentUserId={currentUserId}
                  activeLocationId={selectedLocationId}
                  onSelectLocation={(loc) => { clearDetailSurfaces(); handleSelectLocationDesktop(loc) }}
                  onSelectItem={(item) => { clearDetailSurfaces(); handleSelectItem(item) }}
                  onSelectAll={() => { clearDetailSurfaces(); cameraTo({ kind: 'reset' }) }}
                  allSelected={!selectedLocationId}
                  onOpenItemMenu={openItemMenu}
                  onOpenLocationMenu={openLocationMenu}
                />
              )}
            </div>
          </DesktopRail>

          <div className="flex-1 min-w-0 relative" style={{ '--property-map-left-inset': '372px' } as CSSProperties}>
            {mapEl}
            {startEl}
            {!drawingZone && (
              <BottomIsland
                glass
                z="z-20"
                ariaLabel="Property views"
                activeId={propertyTab}
                onSelect={selectTab}
                stops={tabStops}
              />
            )}
            <PropertyPaneCard spec={baseCard} side={cardSide} hidden={slotHidden || cardMorphActive || overlayOpen} loading={formSaving} />
            <PropertyPaneCard spec={overlayCard} side={cardSide} hidden={slotHidden || cardMorphActive} loading={formSaving} />
            <PaneSlot side={cardSide} hidden={slotHidden}>
              <div ref={setCardMorphEl} />
            </PaneSlot>
          </div>
        </div>

        {locationActionMenuEl}
        {turnIn3161PreviewEl}
        {authViewMenu && authView && (
          <AnchoredMenu
            isOpen
            anchorRect={authViewMenu.rect}
            onClose={() => setAuthViewMenu(null)}
            layout="list"
            align="left"
            items={
              isLinContainer(authView)
                ? [
                    { key: 'add', label: 'Add item', icon: Plus, onAction: () => openAuthAddChild(authView.id) },
                    { key: 'edit', label: 'Edit LIN', icon: Pencil, onAction: () => openAuthEdit(authView) },
                  ]
                : [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => openAuthEdit(authView) }]
            }
          />
        )}
        {itemActionMenuEl}

        <ConfirmDialog
          visible={!!pendingDeleteItem}
          title="Delete this item? This cannot be undone."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleConfirmDeleteItem}
          onCancel={() => setPendingDeleteItem(null)}
        />
        <ConfirmDialog
          visible={!!pendingDeleteLocId}
          title="Delete this location and reassign its items? This cannot be undone."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleConfirmDeleteLocation}
          onCancel={() => setPendingDeleteLocId(null)}
        />
        <ConfirmDialog
          visible={!!pendingDeleteReceipt}
          title="Delete this hand receipt? The items return to the property book."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={confirmDeleteReceipt}
          onCancel={() => setPendingDeleteReceipt(null)}
        />
        <ConfirmDialog
          visible={!!pendingDeleteTurnIn}
          title="Delete this DA 3161? The record is removed; the turned-in equipment is not restored."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleConfirmDeleteTurnIn}
          onCancel={() => setPendingDeleteTurnIn(null)}
        />
        <ConfirmDialog
          visible={!!pendingCompleteTurnIn}
          title="Complete this turn-in?"
          subtitle="Marks every item as turned in to the depot."
          confirmLabel="Complete"
          variant="success"
          onConfirm={handleConfirmCompleteTurnIn}
          onCancel={() => setPendingCompleteTurnIn(null)}
        />
        <ConfirmDialog
          visible={!!pendingRemoveTurnIn}
          title="Delete this pending turn-in?"
          subtitle="Un-stages every item back to where it came from."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleConfirmRemoveTurnIn}
          onCancel={() => setPendingRemoveTurnIn(null)}
        />
        <ConfirmDialog
          visible={!!pendingDeleteRecord}
          title="Delete this record? This cannot be undone."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleConfirmDeleteRecord}
          onCancel={() => setPendingDeleteRecord(null)}
        />
        {scannerEl}
      </>
    )
  }

  const detailOpen =
    !!selectedLocation || !!mobileItem || !!mobileForm || !!selectedReceipt ||
    !!selectedRecord || signOutOpen || importOpen ||
    shortageOpen || authorizedOpen || !!da2062Preview
  const treeStep = showLocations && !detailOpen
  const custodyStep = propertyTab === 'custody' && !!store.clinicId && !showLocations && !detailOpen
  const recordStep = custodyStep || !!selectedReceipt || !!selectedRecord
    || (!!selectedLocation && !!turnInZone && selectedLocation.id === turnInZone.id)
  const sheetOverMap = (showLocations || detailOpen) && !drawingZone && !recordStep && !sheetMorphActive
    && !(da2062Preview || signOutOpen || importOpen || shortageOpen || authorizedOpen)
  const sheetItemDetailRef =
    da2062Preview || importOpen || shortageOpen ? null
      : authorizedOpen ? (!authForm && authView ? authDetailRef : null)
      : signOutOpen || da2062Editing || selectedReceipt || selectedRecord || mobileForm ? null
      : mobileItem ? itemDetailRef
      : null
  sheetOverMapRef.current = sheetOverMap
  return (
    <>
      <div
        ref={mobileRootRef}
        className="h-full relative"
      >
        {mapEl}
        {startEl}
        {!drawingZone && (
          <BottomIsland
            glass
            z="z-20"
            fab={islandFab}
            ariaLabel="Property views"
            activeId={propertyTab}
            onSelect={selectTab}
            stops={tabStops}
          />
        )}
      </div>

      <Sheet
        loading={formSaving}
        isOpen={((showLocations || detailOpen || custodyStep) && !drawingZone) || sheetMorphActive}
        onClose={() => { sheetMorph.get()?.onClose(); closeMobileForm(); setMobileItem(null); closeLocationDetail(); closeRosterDetail(); setSignOutOpen(false); setImportOpen(false); setShortageOpen(false); setAuthorizedOpen(false); clearDA2062Preview(); setShowLocations(false); setPropertyTab('map') }}
        title={
          sheetMorphActive
            ? undefined
            : formDrilled
            ? formStack.title
            : treeStep
            ? 'Locations'
            : custodyStep
            ? 'Sign-outs'
            : da2062Preview
            ? da2062Preview.filename
            : importOpen
            ? (importEditItems ? 'Edit items' : importBulk ? 'Add items' : 'Import Property CSV')
            : shortageOpen
            ? 'Shortages'
            : authorizedOpen
            ? (authForm ? (authForm.item ? 'Edit authorized item' : 'Add authorized item') : authView ? authView.name : authImport ? 'Import Property CSV' : 'Authorized items')
            : signOutOpen
            ? 'New DA 2062'
            : selectedReceipt
            ? selectedReceipt.recipientLabel
            : selectedRecord
            ? selectedRecord.title
            : mobileForm
              ? (mobileForm.kind === 'item'
                  ? (store.editingItem ? 'Edit Item' : 'New Item')
                  : (mobileForm.loc ? 'Edit Location' : 'New Location'))
              : mobileItem ? mobileItem.name : (selectedLocation?.name ?? '')
        }
        titleNode={
          sheetMorphActive ? <SheetMorphSlot store={sheetMorph} part="title" /> :
          formDrilled ? undefined :
          selectedReceipt ? (
            <div className="min-w-0">
              <span className="block text-[9pt] text-tertiary mb-0.5">{da2062DetailSubtitle(selectedReceipt)}</span>
              <span className="block truncate text-[13pt] font-semibold text-primary">{selectedReceipt.recipientLabel}</span>
            </div>
          ) : selectedRecord ? (
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => handleLocateSubject(selectedRecord)}
                className="block max-w-full truncate text-left text-[10pt] text-tertiary hover:text-primary active:scale-95 transition-all mb-0.5"
              >
                {selectedRecord.label}
              </button>
              <span className="block truncate text-[13pt] font-semibold text-primary">{selectedRecord.title}</span>
            </div>
          ) : !mobileForm && (mobileItem || selectedLocation) ? (
            <div className="min-w-0">
              <PropertyBreadcrumb
                parentId={mobileItem ? (mobileItem.location_id ?? null) : (selectedLocation?.parent_id ?? null)}
                locations={visibleLocations}
                rootLabel={clinicName}
                onNavigate={handleBreadcrumbNavigate}
                className="mb-0.5"
              />
              <span className="block truncate text-[13pt] font-semibold text-primary">
                {mobileItem ? mobileItem.name : selectedLocation?.name}
              </span>
            </div>
          ) : undefined
        }
        height="fit"
        maxHeight={sheetOverMap ? MAP_SHEET_VH : sheetMorphActive ? 90 : formDrilled ? 85 : authorizedOpen ? (authForm ? 60 : authView ? 50 : 60) : shortageOpen ? 60 : da2062Preview || signOutOpen || importOpen ? 85 : recordStep ? 90 : 50}
        maxBodyHeight={sheetOverMap ? MAP_SHEET_BODY_PX : undefined}
        onHeightChange={setSheetLift}
        backdrop={da2062Preview || signOutOpen || importOpen || shortageOpen || authorizedOpen ? 'block' : 'none'}
        zIndex={1200}
        draggable={!formDrilled && !sheetMorphActive}
        leftContent={
          sheetMorphActive ? (
            <SheetMorphSlot store={sheetMorph} part="back" />
          ) : formDrilled ? (
            <button onClick={formStack.onBack} aria-label="Back" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
              <ChevronLeft size={20} />
            </button>
          ) : da2062Editing ? (
            <button onClick={() => setReceiptEditingId(null)} aria-label="Cancel" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
              <ChevronLeft size={20} />
            </button>
          ) : mobileForm ? (
            <button onClick={closeMobileForm} aria-label="Cancel" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
              <ChevronLeft size={20} />
            </button>
          ) : importOpen ? (
            csvImportInPreview ? (
              <button onClick={handleImportBack} aria-label="Back" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
                <ChevronLeft size={20} />
              </button>
            ) : undefined
          ) : authorizedOpen ? (
            (authForm || authView || authImport) ? (
              authImport ? (
                <div className="flex items-center gap-1">
                  <button onClick={() => csvImportRef.current?.back()} aria-label="Back" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
                    <ChevronLeft size={20} />
                  </button>
                  {csvImportInPreview && (
                    <HeaderPill>
                      <PillButton icon={MoreHorizontal} iconSize={18} onClick={() => csvImportRef.current?.openMenu()} label="Import actions" />
                    </HeaderPill>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <button onClick={closeAuthMorph} aria-label="Back" className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all">
                    <ChevronLeft size={20} />
                  </button>
                  {!authForm && authView && <MoreActionsPill onOpen={(rect) => setAuthViewMenu({ rect })} />}
                </div>
              )
            ) : (
              <HeaderPill>
                <PillButton icon={Download} iconSize={18} onClick={openAuthImport} label="Import from CSV" />
              </HeaderPill>
            )
          ) : (mobileItem || selectedLocation || selectedReceipt || selectedRecord) ? (
            <HeaderPill>
              <span
                className="inline-flex"
                onClick={
                  selectedReceipt
                    ? (e) => da2062DetailRef.current?.openMenu((e.currentTarget as HTMLElement).getBoundingClientRect())
                    : selectedRecord
                    ? (e) => recordDetailRef.current?.openMenu((e.currentTarget as HTMLElement).getBoundingClientRect())
                    : mobileItem
                    ? (e) => openItemMenu(mobileItem, (e.currentTarget as HTMLElement).getBoundingClientRect(), { align: 'left' })
                    : selectedLocation
                    ? (e) => openLocationMenu(selectedLocation, (e.currentTarget as HTMLElement).getBoundingClientRect(), { align: 'left' })
                    : undefined
                }
              >
                <PillButton icon={MoreHorizontal} iconSize={18} onClick={() => {}} label="More actions" />
              </span>
            </HeaderPill>
          ) : undefined
        }
        rightContent={sheetMorphActive ? <SheetMorphSlot store={sheetMorph} part="right" /> : undefined}
        actions={
          sheetMorphActive ? (
            <SheetMorphSlot store={sheetMorph} part="actions" />
          ) : formDrilled ? (
            formStack.rightFooter ?? undefined
          ) : da2062Editing ? (
            <PillButton icon={Check} iconSize={18} accent="success" onClick={() => da2062EditorRef.current?.submit()} label="Save" />
          ) : da2062Preview ? (
            <PdfSaveAction preview={da2062Preview} onSave={saveReprint} />
          ) : shortageOpen ? (
            <PillButton icon={Download} iconSize={18} onClick={() => shortageRef.current?.exportAnnex()} label="DA 2062 shortage annex" />
          ) : signOutOpen ? (
            <PillButton icon={Check} iconSize={18} accent="success" onClick={() => signOutFormRef.current?.submit()} label="Sign out" />
          ) : importOpen ? (
            csvImportReady ? <PillButton icon={Check} iconSize={18} accent="success" onClick={() => csvImportRef.current?.apply()} label={importEditItems ? 'Save' : importBulk ? 'Add' : 'Import'} /> : undefined
          ) : authorizedOpen ? (
            authForm ? (
              <PillButton icon={Check} iconSize={18} accent="success" onClick={() => authFormRef.current?.submit()} label="Save" />
            ) : authImport ? (
              csvImportReady ? <PillButton icon={Check} iconSize={18} accent="success" onClick={() => csvImportRef.current?.apply()} label="Import" /> : undefined
            ) : authView ? (
              undefined
            ) : (
              <PillButton icon={Plus} iconSize={18} onClick={openAuthAdd} label="Add authorized item" />
            )
          ) : mobileForm ? (
            mobileForm.kind === 'item' && !store.editingItem ? (
              <>
                <PillButton icon={Rows3} iconSize={18} onClick={openBulkAdd} label="Add multiple" />
                <PillButton icon={Check} iconSize={18} accent="success" onClick={() => itemFormRef.current?.submit()} label="Save" />
              </>
            ) : (
              <PillButton
                icon={Check}
                iconSize={18}
                accent="success"
                onClick={() => (mobileForm.kind === 'item' ? itemFormRef.current : locationFormRef.current)?.submit()}
                label="Save"
              />
            )
          ) : undefined
        }
        footer={
          sheetMorphActive ? (
            <SheetMorphSlot store={sheetMorph} part="footer" />
          ) : sheetItemDetailRef ? (
            <HistoryFooterAction onOpen={() => sheetItemDetailRef.current?.openHistory()} />
          ) : undefined
        }
      >
        <div className={sheetMorphActive ? 'hidden' : 'contents'}>
        {treeStep ? (
          <>
            {accountabilityNav}
            {sectionHeader('Zones')}
            {firstLoad ? (
              <SkeletonRows count={6} />
            ) : (
              <PropertyLocationTree
                locations={treeLocations}
                items={displayItems}
                clinicName={clinicName}
                currentUserId={currentUserId}
                activeLocationId={selectedLocationId}
                allSelected={!selectedLocationId}
                onSelectAll={() => cameraTo({ kind: 'reset' })}
                onSelectLocation={(loc) => cameraTo({ kind: 'zone', id: loc.id })}
                onSelectItem={(item) => handleSelectItem(item)}
                onOpenItemMenu={openItemMenu}
                onOpenLocationMenu={openLocationMenu}
              />
            )}
          </>
        ) : custodyStep ? (
          custodyPanelEl
        ) : da2062Preview ? (
          <PdfPreviewBody preview={da2062Preview} />
        ) : importOpen ? (
          <div className="px-4 py-4 pb-8">
            <PropertyCSVImport ref={csvImportRef} bulk={importBulk} defaultLocationId={importBulkLocationId} editItems={importEditItems ?? undefined} onReadyChange={setCsvImportReady} onInPreviewChange={setCsvImportInPreview} onClose={() => setImportOpen(false)} />
          </div>
        ) : shortageOpen ? (
          <PropertyShortagePanel ref={shortageRef} onClose={() => setShortageOpen(false)} stagedTurnInIds={turnInItemIds} onLocate={handleSelectItem} cardHost={isMobile ? sheetHost : cardHost} />
        ) : authorizedOpen ? (
          authForm ? (
            formBody
          ) : authView ? (
            <PropertyItemDetail
              ref={authDetailRef}
              item={authView}
              locations={visibleLocations}
              holders={store.holders}
              items={store.items}
              onViewComponent={openAuthView}
              onEditComponent={openAuthEdit}
              onDeleteComponent={deauthorizeComponent}
              onLocateFiller={handleSelectItem}
              cardHost={isMobile ? sheetHost : cardHost}
            />
          ) : authImport ? (
            <div className="px-4 py-4 pb-8">
              <PropertyCSVImport ref={csvImportRef} onReadyChange={setCsvImportReady} onInPreviewChange={setCsvImportInPreview} onClose={closeAuthMorph} />
            </div>
          ) : (
            <PropertyAuthorizedPanel
              onClose={() => setAuthorizedOpen(false)}
              onEdit={openAuthEdit}
              onView={openAuthView}
            />
          )
        ) : signOutOpen ? (
          formBody
        ) : da2062Editing ? (
          formBody
        ) : selectedReceipt ? (
          <Da2062Detail
            ref={da2062DetailRef}
            receipt={selectedReceipt}
            clinicId={store.clinicId!}
            itemsById={receiptItemsById}
            locationNameById={receiptLocationNameById}
            membersById={receiptMembersById}
            refetch={refetchReceipts}
            onLocateItem={handleLocateReceiptItem}
            onReprint={handleReprint}
            onEdit={() => setReceiptEditingId(selectedReceipt.handReceiptId)}
            drawerRef={panelRef}
            signInIntent={signInIntent?.startsWith(`${selectedReceipt.handReceiptId}:`) ? signInIntent : null}
          />
        ) : selectedRecord ? (
          <PropertyRecordDetail
            ref={recordDetailRef}
            record={selectedRecord}
            onDeleted={closeRosterDetail}
            onEdited={closeRosterDetail}
          />
        ) : mobileForm?.kind === 'item' ? (
          formBody
        ) : mobileForm?.kind === 'location' ? (
          formBody
        ) : mobileItem ? (
          <PropertyItemDetail
            ref={itemDetailRef}
            item={mobileItem}
            locations={visibleLocations}
            holders={store.holders}
            items={store.items}
            onLocateFiller={handleSelectItem}
            cardHost={isMobile ? sheetHost : cardHost}
          />
        ) : selectedLocation ? (
          <PropertyLocationDetail
            location={selectedLocation}
            locations={visibleLocations}
            items={store.items}
            holders={store.holders}
            onNavigateZone={(id) => mapRef.current?.navigateToZone(id)}
            onSelectItem={handleSelectItem}
            onOpenItemMenu={openItemMenu}
            onOpenLocationMenu={openLocationMenu}
            cardHost={isMobile ? sheetHost : cardHost}
          />
        ) : null}
        </div>
        {sheetMorphActive && <SheetMorphSlot store={sheetMorph} part="body" />}
      </Sheet>

      {locationActionMenuEl}
      {turnIn3161PreviewEl}
      {authViewMenu && authView && (
        <AnchoredMenu
          isOpen
          anchorRect={authViewMenu.rect}
          onClose={() => setAuthViewMenu(null)}
          layout="list"
          align="left"
          items={
            isLinContainer(authView)
              ? [
                  { key: 'add', label: 'Add item', icon: Plus, onAction: () => openAuthAddChild(authView.id) },
                  { key: 'edit', label: 'Edit LIN', icon: Pencil, onAction: () => openAuthEdit(authView) },
                ]
              : [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => openAuthEdit(authView) }]
          }
        />
      )}
      {itemActionMenuEl}

      <ConfirmDialog
        visible={!!pendingDeleteItem}
        title="Delete this item? This cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={handleConfirmDeleteItem}
        onCancel={() => setPendingDeleteItem(null)}
      />
      <ConfirmDialog
        visible={!!pendingDeleteLocId}
        title="Delete this location and reassign its items? This cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={handleConfirmDeleteLocation}
        onCancel={() => setPendingDeleteLocId(null)}
      />
      <ConfirmDialog
        visible={!!pendingDeleteReceipt}
        title="Delete this hand receipt? The items return to the property book."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={confirmDeleteReceipt}
        onCancel={() => setPendingDeleteReceipt(null)}
      />
      <ConfirmDialog
        visible={!!pendingDeleteTurnIn}
        title="Delete this DA 3161? The record is removed; the turned-in equipment is not restored."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={handleConfirmDeleteTurnIn}
        onCancel={() => setPendingDeleteTurnIn(null)}
      />
      <ConfirmDialog
        visible={!!pendingCompleteTurnIn}
        title="Complete this turn-in?"
        subtitle="Marks every item as turned in to the depot."
        confirmLabel="Complete"
        variant="success"
        zIndex={1500}
        onConfirm={handleConfirmCompleteTurnIn}
        onCancel={() => setPendingCompleteTurnIn(null)}
      />
      <ConfirmDialog
        visible={!!pendingRemoveTurnIn}
        title="Delete this pending turn-in?"
        subtitle="Un-stages every item back to where it came from."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={handleConfirmRemoveTurnIn}
        onCancel={() => setPendingRemoveTurnIn(null)}
      />
      <ConfirmDialog
        visible={!!pendingDeleteRecord}
        title="Delete this record? This cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        zIndex={1500}
        onConfirm={handleConfirmDeleteRecord}
        onCancel={() => setPendingDeleteRecord(null)}
      />
      {scannerEl}
    </>
  )
})
