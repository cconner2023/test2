import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, MoreHorizontal, X, Check, ScanLine, IdCard } from 'lucide-react';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { ComponentCard } from '@/Components/primitives/ComponentCard'
import { PaneSurface, PaneCard } from '@/Components/primitives/PaneCard'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { AddFab } from '@/Components/primitives/AddFab'
import { PlayingCardsFan } from '../navIcons'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { useSwipeBack } from '../../Hooks/useSwipeBack'
import { useAuthStore } from '../../stores/useAuthStore'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useCalendarStore } from '../../stores/useCalendarStore'
import { SupervisorClinicFilterPanel, ClusterFilterPanel } from '../SupervisorClinicSwitcher'
import { useScopedSupervisingClinic } from '../../Hooks/useScopedSupervisingClinic'
import { useTrackingBoardData } from '../../Hooks/useTrackingBoardData'
import { useTrackingWrite } from '../../Hooks/useTrackingWrite'
import { useMapOverlayWrite } from '../../Hooks/useMapOverlayWrite'
import {
    TrackingBoardList, TrackingGrid, TrackingBoardSettings,
    TrackingCategoryBar, TrackingCardList, filterByCategory,
    filterEntries, type TrackingEntry, type TrackingCategory,
    TrackingEditForm, TrackingCheckInFields, TrackingSheetForm, CommentComposer,
    TrackingCheckInQueue, draftHasContent, discardDraftAttachments,
    draftFromEntry, draftIsValid, draftIsDirty, emptyDraft, type TrackingEditDraft, TrackingBoardScope,
} from './TrackingBoardPanel'
import {
    boardEntries, inClusterChain, CAC_BETA_ROOT, moveData, movePush, transitData, acuityData, draftData, newTrackingData, originUic, placeLabel,
    buildTrackingMenuItems,
    type TrackingTarget, type TrackingAcuity,
} from './trackingModel'
import { SearchResults } from '../SearchResults'
import { SyncNotice, useSyncNotice } from '../SyncNotice'
import type { SearchResultType } from '../../Types/CatTypes'
import { TrackingCardSheet } from './TrackingCardSheet'
import { buildAcuityReactions } from './acuity'
import { draftAcuity } from './noteAcuity'
import { BrnCacScanner } from './BrnCacScanner'
import { emitErrorToast } from '../../lib/errorFeedback'
import type { LinkedFeatureRef } from '../../Types/MissionTypes'

interface TrackingBoardDrawerProps {
    isVisible: boolean
    onClose: () => void
}

export function TrackingBoardDrawer({ isVisible, onClose }: TrackingBoardDrawerProps) {
    useScopedSupervisingClinic()
    const isMobile = useIsMobile()
    const { viewerId, origins, originFilter, net, events, links, setLink, relatedIds } = useTrackingBoardData(isVisible)
    const hydrated = useCalendarStore(s => s.hydrated)
    const syncNotice = useSyncNotice(isVisible)
    const trackingClusterFilter = useCalendarStore(s => s.trackingClusterFilter)
    const setTrackingClusterFilter = useCalendarStore(s => s.setTrackingClusterFilter)
    const now = useMemo(() => Date.now(), [isVisible, events]) // eslint-disable-line react-hooks/exhaustive-deps
    const { checkIn, updateEntry, deleteEntry: removeEntry } = useTrackingWrite()
    const { reconcileTargets } = useMapOverlayWrite()
    const canManageSharing = useAuthStore(s => s.isSupervisorRole || s.isDevRole)
    useEffect(() => {
        if (relatedIds && viewerId) void reconcileTargets(viewerId, relatedIds)
    }, [relatedIds, viewerId, reconcileTargets])
    const scope = useMemo(() => ({ net, viewerId }), [net, viewerId])
    const cacBeta = useMemo(() => inClusterChain(net.clusters, viewerId, CAC_BETA_ROOT), [net, viewerId])
    const board = useMemo(() => boardEntries(events, net, viewerId, now, originFilter), [events, net, viewerId, now, originFilter])
    const [query, setQuery] = useState('')
    const entries = board
    const searchHits = useMemo(
        () => (isMobile || !query.trim() ? [] : filterEntries(board, query)),
        [board, query, isMobile],
    )
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const selected = useMemo(() => board.find(e => e.id === selectedId) ?? null, [board, selectedId])
    const lastSelected = useRef<TrackingEntry | null>(null)
    if (selected) lastSelected.current = selected
    const [showSettings, setShowSettings] = useState(false)
    const [checkInDraft, setCheckInDraft] = useState<TrackingEditDraft | null>(null)
    const [checkInQueue, setCheckInQueue] = useState<TrackingEditDraft[]>([])
    const [checkInSeq, setCheckInSeq] = useState(0)
    const [showCacScan, setShowCacScan] = useState(false)
    const showCheckIn = !!checkInDraft
    const [category, setCategory] = useState<TrackingCategory>('all')
    const cards = useMemo(() => filterByCategory(entries, category, net, viewerId), [entries, category, net, viewerId])
    const [moreRect, setMoreRect] = useState<DOMRect | null>(null)
    const moreBtnRef = useRef<HTMLDivElement>(null)
    const [pendingDelete, setPendingDelete] = useState<TrackingEntry | null>(null)
    const [busy, setBusy] = useState(false)
    const [editDraft, setEditDraft] = useState<TrackingEditDraft | null>(null)
    const [confirmDiscard, setConfirmDiscard] = useState(false)

    const discardCheckIn = () => {
        for (const d of [...checkInQueue, ...(checkInDraft ? [checkInDraft] : [])]) discardDraftAttachments(d)
        setCheckInQueue([])
        setCheckInDraft(null)
        setShowCacScan(false)
    }

    const deleteEntry = (entry: TrackingEntry) => removeEntry(entry.id)

    const moveEntry = (entry: TrackingEntry, to: TrackingTarget, at = Date.now()) =>
        updateEntry(entry.id, d => moveData(d, to, at), movePush(entry, to))
    const transitEntry = (entry: TrackingEntry, to: LinkedFeatureRef | null, at = Date.now()) =>
        updateEntry(entry.id, d => transitData(d, to, me, at), to ? 'transit' : undefined)
    const acuityEntry = (entry: TrackingEntry, acuity: TrackingAcuity | null, at = Date.now()) =>
        updateEntry(entry.id, d => acuityData(d, acuity, me, at))

    const runAction = async (apply: () => Promise<void> | void, closeAfter = false) => {
        setBusy(true)
        try { await apply() } finally {
            if (closeAfter) { setSelectedId(null); setEditDraft(null) }
            setBusy(false)
        }
    }

    const searchResults = useMemo<SearchResultType[]>(
        () => searchHits.map(e => ({
            type: 'tracking-entry' as const,
            id: `trk:${e.id}`,
            icon: IdCard,
            text: e.brnLabel,
            data: { trackingEntryId: e.id, subtitle: placeLabel(net, e) },
        })),
        [searchHits, net],
    )
    const openEntry = (e: TrackingEntry) => {
        setSelectedId(e.id)
        setEditDraft(null)
        setMoreRect(null)
        setShowSettings(false)
        discardCheckIn()
    }
    const detailMenuItems = selected ? buildTrackingMenuItems(selected, {
        onMove: (e, to) => { void runAction(() => moveEntry(e, to)) },
        onTransit: (e, to) => { void runAction(() => transitEntry(e, to)) },
        onDelete: setPendingDelete,
        net,
        viewerId,
    }) : []
    const openMore = () => {
        const rect = moreBtnRef.current?.getBoundingClientRect()
        if (rect) setMoreRect(rect)
    }
    const moreButton = (
        <div ref={moreBtnRef}>
            <PillButton icon={MoreHorizontal} iconSize={18} onClick={openMore} label="More actions" />
        </div>
    )

    const ownRank = useAuthStore(s => s.profile?.rank) ?? ''
    const ownLast = useAuthStore(s => s.profile?.lastName) ?? ''
    const me = [ownRank, ownLast].filter(Boolean).join(' ') || 'Member'
    const saveEdit = () => {
        const d = editDraft
        if (!d || !selected || !draftIsValid(d)) return
        const id = selected.id
        void runAction(async () => {
            const acuity = await draftAcuity(d)
            const at = Date.now()
            await updateEntry(id, td => {
                const next = draftData(td, d, me, at)
                return acuity ? acuityData(next, acuity, me, at + 1) : next
            })
            setEditDraft(null)
        })
    }
    const userId = useAuthStore(s => s.user?.id) ?? ''
    const checkInDrafts = useMemo(
        () => [...checkInQueue, ...(checkInDraft && draftHasContent(checkInDraft) ? [checkInDraft] : [])],
        [checkInQueue, checkInDraft],
    )
    const checkInCanSave = checkInDrafts.length > 0 && checkInDrafts.every(draftIsValid)
    const stageCheckIn = () => {
        const d = checkInDraft
        if (!d || !draftIsValid(d)) return
        setCheckInQueue(q => [...q, d])
        setCheckInDraft(emptyDraft())
        setCheckInSeq(n => n + 1)
    }
    const editQueued = (i: number) => {
        const next = checkInQueue[i]
        if (!next) return
        const live = checkInDraft
        const keepLive = !!live && draftHasContent(live)
        setCheckInQueue(q => (keepLive ? q.map((d, j) => (j === i ? live! : d)) : q.filter((_, j) => j !== i)))
        setCheckInDraft(next)
        setCheckInSeq(n => n + 1)
    }
    const removeQueued = (i: number) => {
        const gone = checkInQueue[i]
        if (gone) discardDraftAttachments(gone)
        setCheckInQueue(q => q.filter((_, j) => j !== i))
    }
    const saveCheckIn = () => {
        if (!viewerId || !checkInCanSave) return
        const drafts = checkInDrafts
        const at = Date.now()
        setCheckInQueue([])
        setCheckInDraft(null)
        setShowCacScan(false)
        void Promise.all(drafts.map(async d => {
            const base = draftData(newTrackingData(d.brn, at), { ...d, comments: [] }, me, at)
            const acuity = await draftAcuity(d)
            return acuity ? acuityData(base, acuity, me, at + 1) : base
        })).then(payloads => checkIn(viewerId, payloads, userId)).then(failed => {
            if (failed.length === 0) return
            const which = failed.map(d => d.brn).filter(Boolean).join(', ')
            emitErrorToast(
                failed.length > 1 ? `Couldn’t post ${failed.length} items` : 'Couldn’t post',
                `${which || 'The item'} didn't post to the network. It's saved locally and will queue when you're connected.`,
            )
        })
    }

    const clear = () => { setSelectedId(null); setMoreRect(null); setEditDraft(null) }
    const handleClose = () => { clear(); setShowSettings(false); discardCheckIn(); onClose() }
    const openSettings = () => { clear(); discardCheckIn(); setShowSettings(true) }
    const sheetDirty = !!selected && !!editDraft && draftIsDirty(editDraft, selected)
    const requestClose = () => {
        if (busy) return
        if (sheetDirty) setConfirmDiscard(true)
        else clear()
    }
    useEscBackout(!isMobile && !!selected && !showSettings && !showCheckIn && !moreRect && !pendingDelete && !confirmDiscard && !busy, requestClose)
    const swipeBack = useSwipeBack(selected ? requestClose : handleClose, isMobile)

    useEffect(() => {
        if (!isVisible) { setSelectedId(null); setShowSettings(false); setCheckInDraft(null); setCheckInQueue([]); setShowCacScan(false); setMoreRect(null); setPendingDelete(null); setEditDraft(null); setConfirmDiscard(false) }
    }, [isVisible])

    const pendingEntry = useNavigationStore(s => s.trackingDrawerEntry)
    const clearPendingEntry = useNavigationStore(s => s.clearTrackingDrawerEntry)
    useEffect(() => {
        if (!isVisible || !pendingEntry) return
        const e = board.find(x => x.id === pendingEntry.id)
        if (!e) return
        clearPendingEntry()
        openEntry(e)
    }, [isVisible, pendingEntry, board]) // eslint-disable-line react-hooks/exhaustive-deps

    const pendingCheckIn = useNavigationStore(s => s.trackingDrawerCheckIn)
    const clearPendingCheckIn = useNavigationStore(s => s.clearTrackingDrawerCheckIn)
    useEffect(() => {
        if (!isVisible || !pendingCheckIn) return
        clearPendingCheckIn()
        setCheckInQueue([])
        setCheckInSeq(n => n + 1)
        setCheckInDraft(emptyDraft())
    }, [isVisible, pendingCheckIn, clearPendingCheckIn])

    const activeId = selected?.id ?? null

    const moreMenu = moreRect && selected && (
        <AnchoredMenu
            isOpen
            anchorRect={moreRect}
            onClose={() => setMoreRect(null)}
            layout="list"
            align={isMobile ? 'right' : 'left'}
            items={detailMenuItems}
            reactions={buildAcuityReactions(selected, (e, a) => { void runAction(() => acuityEntry(e, a)) })}
        />
    )

    const deleteConfirm = (
        <ConfirmDialog
            visible={!!pendingDelete}
            title={`Remove ${pendingDelete?.brnLabel ?? ''} from the board?`}
            confirmLabel="Delete"
            variant="danger"
            onConfirm={() => {
                const e = pendingDelete
                setPendingDelete(null)
                if (e) void runAction(() => deleteEntry(e), true)
            }}
            onCancel={() => setPendingDelete(null)}
        />
    )

    const discardConfirm = (
        <ConfirmDialog
            visible={confirmDiscard}
            title="Discard unsaved changes?"
            confirmLabel="Discard"
            cancelLabel="Keep editing"
            variant="danger"
            onConfirm={() => { setConfirmDiscard(false); clear() }}
            onCancel={() => setConfirmDiscard(false)}
        />
    )

    const originOptions = useMemo(() => origins.map(c => ({ id: c.id, name: c.label })), [origins])
    const clusterFilterPanel = <ClusterFilterPanel value={trackingClusterFilter} onChange={setTrackingClusterFilter} options={originOptions} />
    const settingsSurface = (
        <PaneSurface
            isOpen={showSettings}
            onClose={() => setShowSettings(false)}
            title="Tracking board settings"
        >
            {isMobile && (
                <div className="pb-2">
                    <SupervisorClinicFilterPanel />
                    {clusterFilterPanel}
                </div>
            )}
            <TrackingBoardSettings links={canManageSharing ? links : null} onSetLink={(id, next) => { void setLink(id, next) }} />
        </PaneSurface>
    )

    const closeCheckIn = () => { discardCheckIn() }
    const canStage = !!checkInDraft && draftIsValid(checkInDraft)
    const batch = checkInDrafts.length
    const checkInSurface = (
        <PaneStack
            isOpen={showCheckIn}
            onClose={closeCheckIn}
            maxHeight={80}
            zIndex={1200}
            initial={{ key: 'checkin' }}
            screens={{
                checkin: {
                    flush: true,
                    title: batch > 1 ? `Check in · ${batch}` : 'Check in',
                    footer: (
                        <FooterPill>
                            <ActionButton icon={ScanLine} label="Scan a CAC" onClick={() => setShowCacScan(true)} />
                            {canStage && <ActionButton icon={Plus} label="Add another BRN" onClick={stageCheckIn} />}
                        </FooterPill>
                    ),
                    headerActions: checkInCanSave ? (
                        <PillButton
                            icon={Check}
                            iconSize={18}
                            accent="success"
                            label={batch > 1 ? `Check in ${batch}` : 'Check in'}
                            onClick={saveCheckIn}
                        />
                    ) : undefined,
                    render: () => (
                        <div className="pt-1 pb-6">
                            <TrackingCheckInQueue drafts={checkInQueue} onEdit={editQueued} onRemove={removeQueued} />
                            {checkInDraft && <TrackingCheckInFields key={checkInSeq} draft={checkInDraft} onChange={setCheckInDraft} />}
                            <BrnCacScanner
                                isOpen={showCacScan}
                                onClose={() => setShowCacScan(false)}
                                onBrn={(brn, dodid) => setCheckInDraft(d => (d ? (cacBeta ? { ...d, brn, added: [{ text: dodid }, ...(d.added ?? []).filter(a => a.text !== dodid)] } : { ...d, brn }) : d))}
                            />
                        </div>
                    ),
                },
            }}
        />
    )

    const openCheckIn = () => { clear(); setShowSettings(false); setCheckInQueue([]); setCheckInSeq(n => n + 1); setCheckInDraft(emptyDraft()) }

    const emptyPane = (shown: number) => {
        if (!hydrated || syncNotice.isOpen || shown > 0) return null
        const narrowed = board.length > 0
        return (
            <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
                <EmptyState
                    variant="surface"
                    icon={<PlayingCardsFan className="w-6 h-6" />}
                    title={narrowed ? 'No matches' : 'No tracking board items'}
                    subtitle={narrowed ? undefined : 'Tap to check someone in'}
                    onTap={narrowed ? undefined : openCheckIn}
                    className={narrowed ? '' : 'pointer-events-auto'}
                />
            </div>
        )
    }

    const cardEntry = selected ?? lastSelected.current
    const liveDraft = editDraft ?? (selected ? draftFromEntry(selected) : null)
    const lastDraft = useRef<TrackingEditDraft | null>(null)
    if (liveDraft) lastDraft.current = liveDraft
    const sheetDraft = liveDraft ?? lastDraft.current
    const sheetCanSave = sheetDirty && !!editDraft && draftIsValid(editDraft)
    const noteOpen = useNavigationStore(s => !!s.importPreview) && isMobile
    const cardSheet = (
        <TrackingCardSheet
            entry={cardEntry}
            open={!!selected && !noteOpen}
            onClose={requestClose}
            loading={busy}
            headRight={busy || !selected ? undefined : (
                <HeaderPill>
                    {sheetCanSave && <PillButton icon={Check} iconSize={18} accent="success" onClick={saveEdit} label="Save" />}
                    {moreButton}
                    <PillButton icon={X} iconSize={18} onClick={requestClose} label="Close" />
                </HeaderPill>
            )}
            footer={cardEntry && sheetDraft && <CommentComposer draft={sheetDraft} onChange={setEditDraft} />}
            overlays={<>{deleteConfirm}{discardConfirm}</>}
        >
            {cardEntry && sheetDraft && <TrackingSheetForm entry={cardEntry} draft={sheetDraft} onChange={setEditDraft} />}
        </TrackingCardSheet>
    )

    const paneCard = (
        <PaneCard
            isOpen={!!selected}
            onClose={requestClose}
            title={selected ? [selected.brnLabel, originUic(scope.net.clusters, selected)].filter(Boolean).join(' · ') : ''}
            closeOnEsc={false}
            loading={busy}
            leading={!busy && selected ? <HeaderPill>{moreButton}</HeaderPill> : undefined}
            actions={sheetCanSave ? <PillButton icon={Check} iconSize={18} accent="success" onClick={saveEdit} label="Save" /> : undefined}
        >
            {selected && liveDraft && (
                <div className="pt-1 pb-5">
                    <TrackingEditForm entry={selected} draft={liveDraft} onChange={setEditDraft} />
                </div>
            )}
        </PaneCard>
    )

    if (isMobile) {
        return (
            <TrackingBoardScope value={scope}>
            <ComponentCard
                isVisible={isVisible}
                onClose={handleClose}
                title="Tracking Board"
                searchScope="tracking"
                actions={<PillButton icon={MoreHorizontal} iconSize={18} onClick={openSettings} label="Settings" />}
            >
            <div className="flex-1 min-h-0 relative isolate bg-themewhite" {...swipeBack}>
                <div className="h-full isolate">
                    <div
                        className="h-full overflow-y-auto overscroll-y-contain"
                        style={{ paddingTop: '0.25rem', paddingBottom: 'calc(5.5rem + var(--sab,0px))' }}
                    >
                        <div className="px-3 pb-3">
                            <TrackingCategoryBar entries={entries} value={category} onChange={setCategory} />
                        </div>
                        <TrackingCardList entries={cards} onSelect={openEntry} onMove={moveEntry} onTransit={transitEntry} onDelete={deleteEntry} onAcuity={acuityEntry} />
                    </div>
                </div>
                        {emptyPane(cards.length)}
                <div
                    className="absolute bottom-0 inset-x-0 z-10 flex justify-end px-6 pt-8 pointer-events-none"
                    style={{ paddingBottom: 'max(1.5rem, calc(var(--sab,0px) + 1.5rem))' }}
                >
                    <GlassBand edge="bottom" className="inset-0" />
                    <AddFab label="Check in" onClick={openCheckIn} />
                </div>
                {cardSheet}
                {moreMenu}
                <SyncNotice {...syncNotice} label="Syncing tracking board…" />
                {settingsSurface}
                {checkInSurface}
            </div>
            </ComponentCard>
            </TrackingBoardScope>
        )
    }

    return (
        <TrackingBoardScope value={scope}>
        <BaseDrawer
            isVisible={isVisible}
            onClose={handleClose}
            header={{
                title: 'Tracking Board',
                search: {
                    value: query,
                    onChange: setQuery,
                    placeholder: 'Search entries',
                    dropdown: (
                        <SearchResults
                            results={searchResults}
                            searchTerm={query}
                            onResultClick={(r) => {
                                const hit = searchHits.find(e => e.id === r.data?.trackingEntryId)
                                if (!hit) return
                                setQuery('')
                                openEntry(hit)
                            }}
                        />
                    ),
                },
                hideDefaultClose: true,
                rightContent: (
                    <HeaderPill>
                        <PillButton icon={Plus} onClick={openCheckIn} label="Check in" />
                        <HeaderMenuPill items={[{ key: 'settings', label: 'Tracking board settings', onAction: openSettings }]} />
                        <PillButton icon={X} onClick={handleClose} label="Close" />
                    </HeaderPill>
                ),
            }}
            scrollDisabled
        >
            <div className="relative h-full">
                <div className="flex absolute inset-0 overflow-hidden">
                    <DesktopRail>
                        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
                            <SupervisorClinicFilterPanel />
                            {clusterFilterPanel}
                            <TrackingBoardList
                                entries={entries}
                                now={now}
                                activeId={activeId}
                                onSelect={openEntry}
                                onMove={moveEntry}
                                onTransit={transitEntry}
                                onDelete={deleteEntry}
                                onAcuity={acuityEntry}
                            />
                        </div>
                    </DesktopRail>

                    <div className="relative flex-1 min-w-0 bg-themewhite">
                        <TrackingGrid entries={entries} now={now} activeId={activeId} onSelect={openEntry} onMove={moveEntry} onTransit={transitEntry} onDelete={deleteEntry} onAcuity={acuityEntry} />
                            {emptyPane(entries.length)}
                        {paneCard}
                        {checkInSurface}
                        {settingsSurface}
                    </div>
                </div>
            </div>
            {moreMenu}
            <SyncNotice {...syncNotice} label="Syncing tracking board…" />
            {deleteConfirm}
            {discardConfirm}
        </BaseDrawer>
        </TrackingBoardScope>
    )
}
