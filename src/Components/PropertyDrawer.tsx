import { useState, useCallback, useRef, useEffect } from 'react'
import { Pencil, X, Trash2, List, Plus } from 'lucide-react'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { Scrim } from '@/Components/primitives/Scrim'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { PropertyPanel, type PropertyView } from './Property/PropertyPanel'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { PropertyNavSheet, type PropertyNavSheetHandle } from './Property/PropertyNavSheet'
import { EnrollScanStep } from './Property/EnrollScanStep'
import { useIsMobile } from '../Hooks/useIsMobile'
import type { LocalPropertyItem } from '../Types/PropertyTypes'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { usePropertyStore } from '../stores/usePropertyStore'
import { useAuthStore } from '../stores/useAuthStore'
import { useFeatureGate } from '../lib/featureGate'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useShallow } from 'zustand/react/shallow'
import { exportPropertyCSV } from '../Utilities/PropertyCSV'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { usePropertyLabelExport } from '../Hooks/usePropertyLabelExport'
import type { LabelPresetKey } from '../Utilities/PropertyLabelExport'
import { usePropertyVault } from '../Hooks/usePropertyVault'

interface PropertyDrawerProps {
    isVisible: boolean
    onClose: () => void
}

export function PropertyDrawer({ isVisible, onClose }: PropertyDrawerProps) {
    const store = usePropertyStore(
        useShallow((s) => ({
            navigateToPath: s.navigateToPath,
            init: s.init,
            setEditingItem: s.setEditingItem,
            removeItem: s.removeItem,
            items: s.items,
            locations: s.locations,
            enrollFingerprint: s.enrollFingerprint,
        }))
    )
    const { navigateToPath, init, setEditingItem, removeItem, items, locations } = store
    const isSupervisorRole = useAuthStore(s => s.isSupervisorRole)
    // "New DA 2062" + "Shortages" FAB actions ride the staged rollout gate (dev →
    // single-cluster pilot → release), same as the custody surface in PropertyPanel.
    const showAccountability = useFeatureGate('propertyAccountability')
    const isMobile = useIsMobile()

    // Drain any property fan-outs queued while offline (re-resolves cross-cluster
    // targets on reconnect). Mirrors useCalendarVault's drain effect.
    usePropertyVault()

    const [view, setView] = useState<PropertyView>('property')

    const navSheetRef = useRef<PropertyNavSheetHandle>(null)

    const [selectedItem, setSelectedItem] = useState<LocalPropertyItem | null>(null)
    const [pendingDeleteItem, setPendingDeleteItem] = useState<LocalPropertyItem | null>(null)
    const [enrollingItem, setEnrollingItem] = useState<LocalPropertyItem | null>(null)
    const [enrollAutoStart, setEnrollAutoStart] = useState(false)
    const [pendingEnrollNew, setPendingEnrollNew] = useState<LocalPropertyItem | null>(null)
    const [showLabelSheet, setShowLabelSheet] = useState(false)
    const { exportLabels, labelPreview, downloadLabels, clearLabelPreview, status: labelExportStatus } = usePropertyLabelExport()
    const addItemTriggerRef = useRef<(() => void) | null>(null)
    const addLocationTriggerRef = useRef<(() => void) | null>(null)
    const openLocationsTriggerRef = useRef<(() => void) | null>(null)
    const newDA2062TriggerRef = useRef<(() => void) | null>(null)
    const importTriggerRef = useRef<(() => void) | null>(null)
    const navigateZoneTriggerRef = useRef<((zoneId: string) => void) | null>(null)
    const openCustodyTriggerRef = useRef<(() => void) | null>(null)
    const openShortagesTriggerRef = useRef<(() => void) | null>(null)
    const focusItemTriggerRef = useRef<((itemId: string) => void) | null>(null)
    const initRef = useRef(false)

    // Keep selectedItem fresh when store items update (e.g. after edit)
    useEffect(() => {
        if (selectedItem) {
            const fresh = items.find(i => i.id === selectedItem.id)
            if (fresh && fresh !== selectedItem) setSelectedItem(fresh)
            else if (!fresh) { setSelectedItem(null); setView('property') }
        }
    }, [items, selectedItem])

    // Init store on first open
    useEffect(() => {
        if (isVisible && !initRef.current) {
            initRef.current = true
            init()
        }
    }, [isVisible, init])

    // Deep-link: focus an item when navigated here with a focus id (e.g. tapping a
    // shared property card in a chat, a calendar equipment link, or a master-search
    // item result). Routes through the panel's focus-item trigger — the SAME path as
    // an in-drawer search-result tap — so the canvas navigates to the item's parent
    // zone first (breadcrumb points at the zone; mobile gets a real Back target).
    // Previously this opened the detail surface directly with no parent zone.
    // Waits for items to load + the panel to register its trigger, then defers a
    // frame so the canvas has mounted/measured before we focus.
    const propertyDrawerItemId = useNavigationStore(s => s.propertyDrawerItemId)
    const clearPropertyDrawerItemId = useNavigationStore(s => s.clearPropertyDrawerItemId)
    useEffect(() => {
        if (!isVisible || !propertyDrawerItemId) return
        if (!items.some(i => i.id === propertyDrawerItemId)) return
        const id = propertyDrawerItemId
        let raf2 = 0
        // Clear INSIDE the deferred callback — clearing synchronously would null the
        // dep, re-run this effect, and cancel the rAF we just scheduled.
        const raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(() => {
                focusItemTriggerRef.current?.(id)
                clearPropertyDrawerItemId()
            })
        })
        return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2) }
    }, [isVisible, propertyDrawerItemId, items, clearPropertyDrawerItemId])

    // Deep-link from global search → a zone: wait for locations to load + the
    // panel to register its navigate trigger, then defer a frame so the canvas
    // has mounted/measured before we pan to the zone.
    const propertyDrawerZoneId = useNavigationStore(s => s.propertyDrawerZoneId)
    const propertyDrawerCustody = useNavigationStore(s => s.propertyDrawerCustody)
    const clearPropertyDeepLink = useNavigationStore(s => s.clearPropertyDeepLink)
    useEffect(() => {
        if (!isVisible || !propertyDrawerZoneId) return
        if (!locations.some(l => l.id === propertyDrawerZoneId)) return
        const id = propertyDrawerZoneId
        let raf2 = 0
        // Clear INSIDE the deferred callback — clearing synchronously would null the
        // dep, re-run this effect, and cancel the rAF we just scheduled.
        const raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(() => {
                navigateZoneTriggerRef.current?.(id)
                clearPropertyDeepLink()
            })
        })
        return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2) }
    }, [isVisible, propertyDrawerZoneId, locations, clearPropertyDeepLink])

    // Deep-link from global search → the Custody / DA 2062 tab.
    useEffect(() => {
        if (!isVisible || !propertyDrawerCustody) return
        const raf = requestAnimationFrame(() => {
            openCustodyTriggerRef.current?.()
            clearPropertyDeepLink()
        })
        return () => cancelAnimationFrame(raf)
    }, [isVisible, propertyDrawerCustody, clearPropertyDeepLink])

    // Deep-link from the mission-overview property widget → the Shortages report.
    const propertyDrawerShortages = useNavigationStore(s => s.propertyDrawerShortages)
    useEffect(() => {
        if (!isVisible || !propertyDrawerShortages) return
        const raf = requestAnimationFrame(() => {
            openShortagesTriggerRef.current?.()
            clearPropertyDeepLink()
        })
        return () => cancelAnimationFrame(raf)
    }, [isVisible, propertyDrawerShortages, clearPropertyDeepLink])

    const handleSelectItem = useCallback((item: LocalPropertyItem) => {
        setSelectedItem(item)
        setView('property-detail')
    }, [])

    const handleEditItem = useCallback(() => {
        if (selectedItem) {
            setEditingItem(selectedItem)
            if (isMobile) {
                setSelectedItem(null)
                setView('property')
            } else {
                setView('property-form')
            }
        }
    }, [selectedItem, setEditingItem, isMobile])

    const handleDeleteItem = useCallback((item: LocalPropertyItem) => {
        setPendingDeleteItem(item)
    }, [])

    const handleConfirmDelete = useCallback(async () => {
        if (!pendingDeleteItem) return
        await removeItem(pendingDeleteItem.id)
        setPendingDeleteItem(null)
        setSelectedItem(null)
        if (view === 'property-detail') {
            setView('property')
        }
    }, [pendingDeleteItem, removeItem, view])

    const handleAddItem = useCallback(() => {
        if (!isMobile) {
            setView('property-form')
        }
    }, [isMobile])

    const handleBack = useCallback(() => {
        if (view === 'property-form') {
            // If we came from detail, go back to detail; otherwise go to list
            if (selectedItem) {
                setEditingItem(null)
                setView('property-detail')
            } else {
                setEditingItem(null)
                setView('property')
            }
        } else if (view === 'property-detail') {
            setSelectedItem(null)
            setView('property')
        }
    }, [view, selectedItem, setEditingItem])

    const handleClose = useCallback(() => {
        setView('property')
        setSelectedItem(null)
        setEditingItem(null)
        navigateToPath([])
        onClose()
    }, [onClose, navigateToPath, setEditingItem])

    const addItems: ContextMenuItem[] = [
        { key: 'item', label: 'New Item', onAction: () => addItemTriggerRef.current?.() },
        { key: 'location', label: 'New Location', onAction: () => addLocationTriggerRef.current?.() },
        ...(showAccountability ? [{ key: 'da2062', label: 'New DA 2062', onAction: () => newDA2062TriggerRef.current?.() }] : []),
    ]

    const dataItems: ContextMenuItem[] = [
        { key: 'import-csv', label: 'Import CSV', onAction: () => importTriggerRef.current?.() },
        { key: 'export-csv', label: 'Export CSV', onAction: () => exportPropertyCSV(items, store.locations) },
        { key: 'print-labels', label: 'Print labels', onAction: () => setShowLabelSheet(true) },
    ]

    const desktopHeader = {
        title: 'Property Book',
        rightContent: (
            <HeaderPill>
                <HeaderMenuPill icon={Plus} label="Add" items={addItems} />
                <HeaderMenuPill items={dataItems} />
                <PillButton icon={X} onClick={handleClose} label="Close" />
            </HeaderPill>
        ),
        hideDefaultClose: true,
    }

    const headerConfig = (() => {
        if (!isMobile) return desktopHeader
        switch (view) {
            case 'property':
                return {
                    title: '',
                    rightContent: (
                        <HeaderPill>
                            <HeaderMenuPill items={dataItems} />
                            <PillButton icon={List} onClick={() => openLocationsTriggerRef.current?.()} label="Locations" />
                        </HeaderPill>
                    ),
                    hideDefaultClose: true,
                }
            case 'property-detail':
                return {
                    title: selectedItem?.name ?? 'Item Detail',
                    showBack: true,
                    onBack: handleBack,
                    rightContent: (
                        <HeaderPill>
                            <PillButton icon={Pencil} iconSize={18} onClick={handleEditItem} label="Edit" />
                            {isSupervisorRole && <PillButton icon={Trash2} iconSize={18} variant="danger" onClick={() => selectedItem && handleDeleteItem(selectedItem)} label="Delete" />}
                        </HeaderPill>
                    ),
                }
            case 'property-form':
                return { title: selectedItem ? 'Edit Item' : 'Add Item', showBack: true, onBack: handleBack }
        }
    })()

    return (
        <BaseDrawer
            desktopPosition="left"
            isVisible={isVisible}
            onClose={handleClose}
            mobilePanel
            fullHeight="95dvh"
            header={headerConfig}
            glassHeader={isMobile}
            scrollDisabled
        >
            <div className="h-full relative">
                {isMobile ? (
                    <PropertyPanel
                        isMobile
                        view={view}
                        selectedItem={selectedItem}
                        onSelectItem={(item) => navSheetRef.current?.openItem(item)}
                        addItems={addItems}
                        onDeleteItem={isSupervisorRole ? handleDeleteItem : undefined}
                        onAddItem={handleAddItem}
                        onBack={handleBack}
                        onEnrollItem={(item) => setEnrollingItem(item)}
                        onEnrollNewItem={(item) => setPendingEnrollNew(item)}
                        onRegisterAddItem={(t) => { addItemTriggerRef.current = t }}
                        onRegisterAddLocation={(t) => { addLocationTriggerRef.current = t }}
                        onRegisterOpenLocations={(t) => { openLocationsTriggerRef.current = t }}
                        onRegisterNewDA2062={(t) => { newDA2062TriggerRef.current = t }}
                        onRegisterImport={(t) => { importTriggerRef.current = t }}
                        onRegisterNavigateZone={(t) => { navigateZoneTriggerRef.current = t }}
                        onRegisterOpenCustody={(t) => { openCustodyTriggerRef.current = t }}
                        onRegisterOpenShortages={(t) => { openShortagesTriggerRef.current = t }}
                        onRegisterFocusItem={(t) => { focusItemTriggerRef.current = t }}
                    />
                ) : (
                    <PropertyPanel
                        isMobile={false}
                        view={view}
                        selectedItem={selectedItem}
                        onSelectItem={handleSelectItem}
                        onDeleteItem={handleDeleteItem}
                        onAddItem={handleAddItem}
                        onBack={handleBack}
                        onEnrollItem={(item) => setEnrollingItem(item)}
                        onEnrollNewItem={(item) => setPendingEnrollNew(item)}
                        onRegisterAddItem={(t) => { addItemTriggerRef.current = t }}
                        onRegisterAddLocation={(t) => { addLocationTriggerRef.current = t }}
                        onRegisterNewDA2062={(t) => { newDA2062TriggerRef.current = t }}
                        onRegisterImport={(t) => { importTriggerRef.current = t }}
                        onRegisterNavigateZone={(t) => { navigateZoneTriggerRef.current = t }}
                        onRegisterOpenCustody={(t) => { openCustodyTriggerRef.current = t }}
                        onRegisterOpenShortages={(t) => { openShortagesTriggerRef.current = t }}
                        onRegisterFocusItem={(t) => { focusItemTriggerRef.current = t }}
                    />
                )}

                {/* Shared mobile nav sheet — location browse / item detail / form,
                    fed by both the map canvas and the location-select sheet. */}
                {isMobile && (
                    <PropertyNavSheet
                        ref={navSheetRef}
                        canDelete={isSupervisorRole}
                        onEnrollItem={(item) => setEnrollingItem(item)}
                        onEnrollNewItem={(item) => setPendingEnrollNew(item)}
                    />
                )}
            </div>

            <AnchoredMenu
                isOpen={showLabelSheet}
                anchorRect={null}
                centered
                header="Print labels — choose stock"
                direction="down"
                layout="list"
                items={[
                    { key: 'standard', label: 'Address (1" × 2⅝")', onAction: () => { setShowLabelSheet(false); exportLabels({ items: items.map(i => ({ id: i.id, name: i.name, nsn: i.nsn })), geometry: 'standard' as LabelPresetKey }) } },
                    { key: 'fileFolder', label: 'File folder (⅔" × 3‑7/16")', onAction: () => { setShowLabelSheet(false); exportLabels({ items: items.map(i => ({ id: i.id, name: i.name, nsn: i.nsn })), geometry: 'fileFolder' as LabelPresetKey }) } },
                ]}
                onClose={() => setShowLabelSheet(false)}
            />

            <PdfPreview
                preview={labelPreview}
                generating={labelExportStatus === 'generating'}
                onDownload={downloadLabels}
                onClose={clearLabelPreview}
                desktopZIndex={70}
            />

            <ConfirmDialog
                visible={!!pendingDeleteItem}
                title="Delete this item? This cannot be undone."
                confirmLabel="Delete"
                variant="danger"
                onConfirm={handleConfirmDelete}
                onCancel={() => setPendingDeleteItem(null)}
            />

            <ConfirmDialog
                visible={!!pendingEnrollNew}
                title="Enroll this item in Visual ID?"
                subtitle="Scan it now so you can identify it later by camera."
                confirmLabel="Enroll"
                cancelLabel="Skip"
                variant="primary"
                zIndex={1500}
                onConfirm={() => {
                    setEnrollingItem(pendingEnrollNew)
                    setEnrollAutoStart(true)
                    setPendingEnrollNew(null)
                }}
                onCancel={() => setPendingEnrollNew(null)}
            />

            {enrollingItem && (
                <div className="fixed inset-0 flex items-end justify-center pb-8" style={{ zIndex: 1500 }}>
                    <Scrim progress={1} position="absolute" interactive={false} />
                    {/* relative: the absolutely-positioned Scrim would otherwise
                        paint above this statically-positioned flex item. */}
                    <div className="relative w-full max-w-md bg-themewhite3 rounded-3xl surface-shadow p-6 mx-4">
                        <EnrollScanStep
                            itemId={enrollingItem.id}
                            itemName={enrollingItem.name}
                            autoStart={enrollAutoStart}
                            onEnrolled={async (fp) => {
                                await store.enrollFingerprint(enrollingItem.id, fp)
                                setEnrollingItem(null)
                                setEnrollAutoStart(false)
                            }}
                            onSkip={() => { setEnrollingItem(null); setEnrollAutoStart(false) }}
                        />
                    </div>
                </div>
            )}
        </BaseDrawer>
    )
}
