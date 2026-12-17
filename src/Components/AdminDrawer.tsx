import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { X, Plus, Inbox, Network, MapPin, MessageCircleQuestion, UserPlus, Building2, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { AddFab } from '@/Components/primitives/AddFab'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, type PaneHost } from '@/Components/primitives/paneHost'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { useStack } from '@/Components/primitives/useStack'
import { StackSheet, StackBodyPad, paneFooter } from '@/Components/primitives/PaneStack'
import { LayeredStackBody } from '@/Components/primitives/LayeredStackBody'
import { StackNavContext, type StackNav, type StackScreen } from '@/Components/stackNav'
import { ContentWrapper } from '@/Components/primitives/ContentWrapper'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useSwipeBack } from '../Hooks/useSwipeBack'
import { useIsMobile } from '../Hooks/useIsMobile'
import { useEscBackout } from '../Hooks/useEscBackout'
import { useHeldWhileOpen } from '../Hooks/useHeldWhileOpen'
import { usePageVisibility } from '../Hooks/usePageVisibility'
import { useAdminInbox } from '../Hooks/useAdminInbox'
import { useAdminSystemConversations } from '../Hooks/useAdminSystemConversations'
import { useAdminLists } from '../Hooks/useAdminLists'
import { useSystemInboxDrain } from '../Hooks/useSystemInboxDrain'
import { useAdminSearchResults } from '../Hooks/search/useAdminSearchResults'
import { listAllUsers, listClinics, listLocations } from '../lib/adminService'
import { adminUserName } from '../lib/adminModel'
import { useAuthStore } from '../stores/useAuthStore'
import { useNavigationStore, type AdminDrawerTarget } from '../stores/useNavigationStore'
import { useMessagingStore } from '../stores/useMessagingStore'
import { getDisplayName } from '../Utilities/nameUtils'
import { SearchResults } from './SearchResults'
import { AdminCabinet, type CabinetPeek } from './Admin/AdminCabinet'
import { AdminDirectory } from './Admin/AdminDirectory'
import { AdminInbox } from './Admin/AdminInbox'
import { AdminLocationsList } from './Admin/AdminLocationsList'
import { AdminFeatureVotesSection } from './Admin/AdminFeatureVotesSection'
import { AdminUserDetail } from './Admin/AdminUserDetail'
import { AdminClinicDetail } from './Admin/AdminClinicDetail'
import type { ClusterCreatePrefill } from './Admin/RelatedClustersSection'
import { AdminLocationDetail } from './Admin/AdminLocationDetail'
import { AdminSystemConversationView } from './Admin/AdminSystemConversationView'
import { RequestDetail } from './Admin/RequestDetail'
import { FeedbackDetail } from './Admin/FeedbackDetail'
import { SuggestionDetail } from './Admin/SuggestionDetail'
import {
    AdminPeopleFilterPanel, AdminPeopleList, EMPTY_PEOPLE_FILTER, filterTitle,
    isFilterActive, matchesFilter, onlyFlag, peopleFilterItems, type PeopleFilter,
} from './Admin/AdminPeopleFilter'
import { RailGroupLabel, RailRow } from './Admin/AdminRail'
import type { AdminUser, AdminClinic, AdminLocation } from '../lib/adminService'
import type { AccountRequest } from '../lib/accountRequestService'
import type { FeedbackRow } from '../lib/feedbackService'
import type { FeatureVoteSuggestion } from '../lib/featureVotingService'
import type { SearchResultType } from '../Types/CatTypes'

type Section = 'directory' | 'inbox'

const SECTIONS: { id: Section; title: string; icon: LucideIcon; search?: string }[] = [
    { id: 'directory', title: 'Directory', icon: Network, search: 'Search clusters and users...' },
    { id: 'inbox', title: 'Inbox', icon: Inbox, search: 'Search inbox...' },
]

type UserParams = { user: AdminUser | null; prefillClinicId?: string | null; notice?: string | null }
type ClinicParams = { clinic: AdminClinic | null; edit?: boolean; prefill?: ClusterCreatePrefill | null; notice?: string | null }
type LocationParams = { location: AdminLocation | null }
type PeopleParams = { clinicId: string | null }

type Root =
    | { key: 'user'; params: UserParams }
    | { key: 'clinic'; params: ClinicParams }
    | { key: 'location'; params: LocationParams }
    | { key: 'request'; params: { request: AccountRequest } }
    | { key: 'feedback'; params: { feedback: FeedbackRow } }
    | { key: 'suggestion'; params: { suggestion: FeatureVoteSuggestion } }
    | { key: 'people'; params: PeopleParams }
    | { key: 'locations'; params?: undefined }
    | { key: 'votes'; params?: undefined }

const DETAIL_W = 420
const FAB_CLEARANCE = 80

type Framed<P> = P & { frame: number }

function entityId(r: Root): string | null {
    switch (r.key) {
        case 'user': return r.params.user?.id ?? null
        case 'clinic': return r.params.clinic?.id ?? null
        case 'location': return r.params.location?.id ?? null
        case 'request': return r.params.request.id
        case 'feedback': return r.params.feedback.id
        case 'suggestion': return r.params.suggestion.id
        default: return null
    }
}

const FEED_PREFIX: Partial<Record<Root['key'], string>> = { request: 'req', feedback: 'fb', suggestion: 'sug' }

async function resolveTarget(target: AdminDrawerTarget): Promise<Root | null> {
    switch (target.kind) {
        case 'user': {
            const user = (await listAllUsers()).find(u => u.id === target.id)
            return user ? { key: 'user', params: { user } } : null
        }
        case 'clinic': {
            const clinic = (await listClinics()).find(c => c.id === target.id)
            return clinic ? { key: 'clinic', params: { clinic } } : null
        }
        case 'location': {
            const location = (await listLocations()).find(l => l.id === target.id)
            return location ? { key: 'location', params: { location } } : null
        }
    }
}

interface AdminDrawerProps {
    isVisible: boolean
    onClose: () => void
}

export function AdminDrawer({ isVisible, onClose }: AdminDrawerProps) {
    const isMobile = useIsMobile()
    const isPageVisible = usePageVisibility()
    const isDevRole = useAuthStore(s => s.isDevRole)
    const peerProfiles = useMessagingStore(s => s.peerProfiles)
    const adminDrawerTarget = useNavigationStore(s => s.adminDrawerTarget)
    const clearAdminDrawerTarget = useNavigationStore(s => s.clearAdminDrawerTarget)

    const [section, setSection] = useState<Section>('directory')
    const [queries, setQueries] = useState<Partial<Record<Section, string>>>({})
    const [root, setRoot] = useState<Root | null>(null)
    const [threadPeer, setThreadPeer] = useState<string | null>(null)
    const [actions, setActions] = useState<Record<string, ReactNode>>({})
    const [threadActions, setThreadActions] = useState<ReactNode>(null)
    const navRef = useRef<StackNav | null>(null)
    const frameSeq = useRef(0)
    const framesRef = useRef<{ frame: number; id: string | null }[]>([])
    const [dirtyFrames, setDirtyFrames] = useState<ReadonlySet<number>>(new Set())
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    const pendingNav = useRef<(() => void) | null>(null)
    const [scopeClinicId, setScopeClinicId] = useState<string | null>(null)
    const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>(EMPTY_PEOPLE_FILTER)
    const [topId, setTopId] = useState<string | null>(null)
    const peekRef = useRef<CabinetPeek | null>(null)
    const [addMenuRect, setAddMenuRect] = useState<DOMRect | null>(null)
    const [nestedPaneStore] = useState(createPaneHostStore)
    const [detailCovered, setDetailCovered] = useState(false)
    const nestedPaneHost = useMemo<PaneHost>(() => ({
        store: nestedPaneStore,
        onActiveChange: setDetailCovered,
    }), [nestedPaneStore])

    const inbox = useAdminInbox(isVisible && isDevRole)
    const threads = useAdminSystemConversations()
    const lists = useAdminLists(isVisible && isDevRole)
    useSystemInboxDrain(isVisible && isPageVisible ? 'drawer' : null)

    const guard = useCallback((action: () => void, dirty: boolean = dirtyFrames.size > 0) => {
        if (!dirty) { action(); return }
        pendingNav.current = action
        setConfirmDiscard(true)
    }, [dirtyFrames])

    const frameBinders = useRef(new Map<number, { actions: (node: ReactNode) => void; dirty: (dirty: boolean) => void }>())
    const bindFrame = (frame: number) => {
        let bound = frameBinders.current.get(frame)
        if (!bound) {
            bound = {
                actions: node => setActions(m => ({ ...m, [frame]: node })),
                dirty: dirty => {
                    if (dirty && !framesRef.current.some(f => f.frame === frame)) return
                    setDirtyFrames(prev => {
                        if (prev.has(frame) === dirty) return prev
                        const next = new Set(prev)
                        if (dirty) next.add(frame)
                        else next.delete(frame)
                        return next
                    })
                },
            }
            frameBinders.current.set(frame, bound)
        }
        return bound
    }

    const stamp = useCallback((r: Root): Root => {
        const frame = ++frameSeq.current
        framesRef.current = [...framesRef.current, { frame, id: entityId(r) }]
        setTopId(entityId(r))
        return { key: r.key, params: { ...r.params, frame } } as Root
    }, [])

    const clearFrames = useCallback(() => {
        framesRef.current = []
        setTopId(null)
        setActions({})
        setDirtyFrames(new Set())
    }, [])

    const clearDetail = useCallback(() => {
        clearFrames()
        setRoot(null)
        setThreadPeer(null)
        setPeopleFilter(EMPTY_PEOPLE_FILTER)
    }, [clearFrames])

    const applyRoot = useCallback((next: Root) => {
        clearFrames()
        const stamped = stamp(next)
        if (root?.key === next.key) {
            navRef.current?.reset()
            navRef.current?.replace(stamped.key, stamped.params)
        }
        setRoot(stamped)
    }, [root, clearFrames, stamp])

    const open = useCallback((next: Root) => guard(() => { setThreadPeer(null); applyRoot(next) }), [guard, applyRoot])

    const hop = useCallback((next: Root) => {
        const stamped = stamp(next)
        navRef.current?.push(stamped.key, stamped.params)
    }, [stamp])

    const pop = useCallback(() => {
        if (framesRef.current.length <= 1) { clearDetail(); return }
        const top = framesRef.current[framesRef.current.length - 1]
        framesRef.current = framesRef.current.slice(0, -1)
        setTopId(framesRef.current[framesRef.current.length - 1].id)
        navRef.current?.pop()
        setDirtyFrames(prev => new Set([...prev].filter(f => f !== top.frame)))
    }, [clearDetail])

    const back = useCallback(() => {
        const frames = framesRef.current
        if ((navRef.current?.depth ?? 1) > frames.length) { navRef.current?.pop(); return }
        guard(pop, frames.length > 0 && dirtyFrames.has(frames[frames.length - 1].frame))
    }, [guard, pop, dirtyFrames])
    const dismiss = useCallback(() => guard(clearDetail), [guard, clearDetail])

    const isTop = (frame: number) => framesRef.current[framesRef.current.length - 1]?.frame === frame

    const replaceFrame = (frame: number, next: Root | null) => {
        if (!isTop(frame)) return
        if (!next) { pop(); return }
        if (framesRef.current.length === 1) { applyRoot(next); return }
        bindFrame(frame).dirty(false)
        framesRef.current = framesRef.current.slice(0, -1)
        const stamped = stamp(next)
        navRef.current?.replace(stamped.key, stamped.params)
    }

    const onRemoved = useCallback((id: string) => {
        setScopeClinicId(scope => (scope === id ? null : scope))
        const frames = framesRef.current
        const hits = frames.filter(f => f.id === id)
        if (hits.length === 0) return
        if (hits.length === 1 && hits[0] === frames[frames.length - 1]) pop()
        else clearDetail()
    }, [pop, clearDetail])

    const live = <T extends { id: string }>(list: T[], entity: T | null): T | null =>
        entity && (list.find(e => e.id === entity.id) ?? entity)

    const switchSection = useCallback((id: string) => guard(() => {
        setSection(id as Section)
        clearDetail()
    }), [guard, clearDetail])

    const handleClose = useCallback(() => guard(() => {
        clearDetail()
        setSection('directory')
        setQueries({})
        setScopeClinicId(null)
        onClose()
    }), [guard, clearDetail, onClose])

    const openTargetRef = useRef<(next: Root) => void>(() => {})
    useEffect(() => {
        openTargetRef.current = (next) => {
            setSection('directory')
            setScopeClinicId(null)
            open(next)
        }
    }, [open])

    useEffect(() => {
        if (!isVisible || !adminDrawerTarget) return
        const target = adminDrawerTarget
        clearAdminDrawerTarget()
        if (!isDevRole) return
        void resolveTarget(target).then(next => { if (next) openTargetRef.current(next) })
    }, [isVisible, isDevRole, adminDrawerTarget, clearAdminDrawerTarget])

    const closeThread = useCallback(() => setThreadPeer(null), [])
    useEscBackout(!isMobile && !!root && !threadPeer && !detailCovered, back)
    useEscBackout(!isMobile && !!threadPeer && !detailCovered, closeThread)
    useEscBackout(!isMobile && isVisible && section === 'directory' && !root && !threadPeer && !!scopeClinicId, () => setScopeClinicId(null))
    const isMobileThread = isMobile && !!threadPeer
    const swipeHandlers = useSwipeBack(isMobileThread ? closeThread : undefined, isMobileThread)

    const onClinicCreated = async (frame: number, id: string, notice: string | null) => {
        const clinic = (await listClinics()).find(c => c.id === id)
        replaceFrame(frame, clinic ? { key: 'clinic', params: { clinic, notice } } : null)
    }

    const onLocationCreated = async (frame: number, id: string) => {
        const location = (await listLocations()).find(l => l.id === id)
        replaceFrame(frame, location ? { key: 'location', params: { location } } : null)
    }

    const openThreadCb = useCallback((peerId: string) => {
        if (isMobile) guard(() => { setDirtyFrames(new Set()); setThreadPeer(peerId) })
        else setThreadPeer(peerId)
    }, [guard, isMobile])
    const openThread = isDevRole ? openThreadCb : undefined
    const peerName = (id: string) => (peerProfiles[id] ? getDisplayName(peerProfiles[id]) : 'System thread')

    const pad = (node: ReactNode) => <div className="pt-1 pb-8">{node}</div>

    const frameActions = (p: Framed<object>) => actions[p.frame]

    const openUser = (user: AdminUser) => open({ key: 'user', params: { user } })
    const editClinic = (clinic: AdminClinic) => open({ key: 'clinic', params: { clinic, edit: true } })
    const createClinic = () => open({ key: 'clinic', params: { clinic: null } })
    const hopClinic = (clinic: AdminClinic) => hop({ key: 'clinic', params: { clinic } })
    const hopLocation = (location: AdminLocation | null) => hop({ key: 'location', params: { location } })

    const openDrawer = (clinicId: string | null) => guard(() => {
        clearDetail()
        setScopeClinicId(clinicId)
    })
    const applyFilter = (next: PeopleFilter) => guard(() => {
        if (!isFilterActive(next)) { clearDetail(); return }
        setThreadPeer(null)
        setScopeClinicId(null)
        setPeopleFilter(next)
        applyRoot({ key: 'people', params: { clinicId: null } })
    })
    const peopleOf = (p: PeopleParams) => {
        const now = Date.now()
        return lists.users.filter(u => (p.clinicId ? u.clinic_id === p.clinicId : matchesFilter(u, peopleFilter, now)))
    }

    const screens: Record<string, StackScreen> = {
        people: {
            title: (p: PeopleParams) =>
                (p.clinicId ? lists.clinics.find(c => c.id === p.clinicId)?.name : filterTitle(peopleFilter)) ?? 'Users',
            flush: true,
            render: (p: PeopleParams) => pad(
                <AdminPeopleList
                    users={peopleOf(p)}
                    showCluster={!p.clinicId}
                    onSelect={user => hop({ key: 'user', params: { user } })}
                    onPeek={user => peekRef.current?.(user?.clinic_id ?? null, user?.id ?? null)}
                />,
            ),
        },
        user: {
            title: (p: UserParams) => (p.user ? adminUserName(live(lists.users, p.user)) : 'New user'),
            headerActions: frameActions,
            flush: true,
            render: (p: Framed<UserParams>) => pad(
                <AdminUserDetail
                    key={p.frame}
                    user={live(lists.users, p.user)}
                    notice={p.notice}
                    prefillClinicId={p.prefillClinicId}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onDirtyChange={bindFrame(p.frame).dirty}
                    onCreated={(user, notice) => replaceFrame(p.frame, { key: 'user', params: { user, notice } })}
                    onSelectClinic={hopClinic}
                    onDeleted={onRemoved}
                    onOpenConversation={openThread}
                />,
            ),
        },
        clinic: {
            title: (p: ClinicParams) => live(lists.clinics, p.clinic)?.name || 'New cluster',
            headerActions: frameActions,
            flush: true,
            render: (p: Framed<ClinicParams>) => pad(
                <AdminClinicDetail
                    key={p.frame}
                    clinic={live(lists.clinics, p.clinic)}
                    startEditing={p.edit}
                    notice={p.notice}
                    createPrefill={p.prefill}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onDirtyChange={bindFrame(p.frame).dirty}
                    onSelectUser={user => hop({ key: 'user', params: { user } })}
                    onSelectClinic={hopClinic}
                    onSelectRequest={request => hop({ key: 'request', params: { request } })}
                    onCreateRelatedCluster={prefill => hop({ key: 'clinic', params: { clinic: null, prefill } })}
                    onCreateUserInCluster={clinicId => hop({ key: 'user', params: { user: null, prefillClinicId: clinicId } })}
                    onCreated={(id, notice) => void onClinicCreated(p.frame, id, notice)}
                    onDeleted={onRemoved}
                />,
            ),
        },
        location: {
            title: (p: LocationParams) => live(lists.locations, p.location)?.display_name || 'New location',
            headerActions: frameActions,
            flush: true,
            render: (p: Framed<LocationParams>) => pad(
                <AdminLocationDetail
                    key={p.frame}
                    location={live(lists.locations, p.location)}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onDirtyChange={bindFrame(p.frame).dirty}
                    onSelectClinic={hopClinic}
                    onCreated={id => void onLocationCreated(p.frame, id)}
                    onArchived={onRemoved}
                />,
            ),
        },
        request: {
            title: (p: { request: AccountRequest }) =>
                p.request.request_type === 'support' ? 'Support request' : 'Approve request',
            headerActions: frameActions,
            flush: true,
            render: (p: Framed<{ request: AccountRequest }>) => pad(
                <RequestDetail
                    key={p.frame}
                    request={p.request}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onDirtyChange={bindFrame(p.frame).dirty}
                    onApproved={user => replaceFrame(p.frame, { key: 'user', params: { user } })}
                    onClose={() => onRemoved(p.request.id)}
                />,
            ),
        },
        feedback: {
            title: 'User feedback',
            headerActions: frameActions,
            render: (p: Framed<{ feedback: FeedbackRow }>) => pad(
                <FeedbackDetail
                    key={p.frame}
                    feedback={p.feedback}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onClose={() => onRemoved(p.feedback.id)}
                    onOpenConversation={openThread}
                />,
            ),
        },
        suggestion: {
            title: 'Feature suggestion',
            headerActions: frameActions,
            render: (p: Framed<{ suggestion: FeatureVoteSuggestion }>) => pad(
                <SuggestionDetail
                    key={p.frame}
                    suggestion={p.suggestion}
                    onHeaderActions={bindFrame(p.frame).actions}
                    onClose={() => onRemoved(p.suggestion.id)}
                />,
            ),
        },
        locations: {
            title: 'Locations',
            searchPlaceholder: 'Search by post, country, or code...',
            flush: true,
            headerActions: () => (
                <HeaderPill>
                    <PillButton icon={Plus} label="New location" onClick={() => hopLocation(null)} />
                </HeaderPill>
            ),
            render: (_p: unknown, _nav: StackNav, filter: string) => (
                <AdminLocationsList searchQuery={filter} onSelect={hopLocation} onCreate={() => hopLocation(null)} />
            ),
        },
        votes: {
            title: 'Feature votes',
            flush: true,
            render: () => pad(<AdminFeatureVotesSection />),
        },
    }

    const stack = useStack({ isOpen: !!root, initial: root ?? { key: '__none' }, screens, navRef })
    const heldStack = useHeldWhileOpen(!!root, { ...stack, onBack: stack.onBack ? back : undefined })
    const stackBody = (
        <StackNavContext.Provider value={heldStack.nav}>
            <LayeredStackBody frames={heldStack.frames} searchPlaceholder={heldStack.searchPlaceholder} />
        </StackNavContext.Provider>
    )

    const query = queries[section] ?? ''
    const setQuery = (q: string) => setQueries(prev => ({ ...prev, [section]: q }))
    const activeKey = threadPeer ? `sys-${threadPeer}` : root ? `${FEED_PREFIX[root.key] ?? root.key}-${entityId(root)}` : null

    const goDirectory = () => {
        if (section === 'directory') setScopeClinicId(null)
        else guard(() => { setSection('directory'); setScopeClinicId(null); clearDetail() })
    }
    const viewClinic = (clinic: AdminClinic) => open({ key: 'clinic', params: { clinic } })

    const searchable = !isMobile && isVisible && section === 'directory'
    const searchResults = useAdminSearchResults(searchable ? query : '')

    const activeUserId = topId && lists.users.some(u => u.id === topId) ? topId : null

    const openResult = (result: SearchResultType) => {
        const id = result.data?.adminId
        const user = result.type === 'admin-user' && lists.users.find(u => u.id === id)
        const clinic = result.type === 'admin-clinic' && lists.clinics.find(c => c.id === id)
        const location = result.type === 'admin-location' && lists.locations.find(l => l.id === id)
        if (user) openUser(user)
        else if (clinic) viewClinic(clinic)
        else if (location) open({ key: 'location', params: { location } })
        else return
        setQuery('')
    }

    const inboxList = (
        <AdminInbox
            inbox={inbox}
            threads={threads}
            searchQuery={query}
            activeKey={activeKey}
            onOpenRequest={request => open({ key: 'request', params: { request } })}
            onOpenFeedback={feedback => open({ key: 'feedback', params: { feedback } })}
            onOpenSuggestion={suggestion => open({ key: 'suggestion', params: { suggestion } })}
            onOpenThread={peerId => openThreadCb(peerId)}
        />
    )

    const cabinet = (
        <AdminCabinet
            users={lists.users}
            clinics={lists.clinics}
            loaded={lists.loaded}
            filter={peopleFilter}
            openClinicId={scopeClinicId}
            activeUserId={activeUserId}
            foot={isMobile ? FAB_CLEARANCE : 14}
            peekRef={peekRef}
            onOpen={openDrawer}
            onShut={() => openDrawer(null)}
            onUser={id => { const user = lists.users.find(u => u.id === id); if (user) openUser(user) }}
            onCluster={id => { const clinic = lists.clinics.find(c => c.id === id); if (clinic) viewClinic(clinic) }}
            onMembers={id => open({ key: 'people', params: { clinicId: id } })}
            onTray={() => applyFilter(onlyFlag('unassigned'))}
            onBackdrop={() => (root || threadPeer ? dismiss() : openDrawer(null))}
        />
    )

    const inboxNeedsAttention = inbox.items.some(i => i.kind === 'request' && i.data.status === 'pending')
        || threads.some(t => t.unreadCount > 0)

    const fab =
        section === 'directory' ? <AddFab
            label="Add new"
            items={[
                { key: 'user', label: 'New User', onAction: () => open({ key: 'user', params: { user: null } }) },
                { key: 'clinic', label: 'New Cluster', onAction: createClinic },
            ]}
            className="absolute right-4"
        />
        : null

    const island = (
        <BottomIsland
            ariaLabel="Admin sections"
            glass
            activeId={section}
            onSelect={switchSection}
            fab={fab}
            stops={SECTIONS.map(({ id, title, icon: Icon }) => ({
                id,
                title,
                icon: id === 'inbox' && inboxNeedsAttention ? (
                    <span className="relative">
                        <Icon size={18} />
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-themeredred" />
                    </span>
                ) : <Icon size={18} />,
            }))}
        />
    )

    const searchPlaceholder = SECTIONS.find(s => s.id === section)?.search
    const listPane = (
        <div className="relative h-full flex flex-col">
            {section === 'directory' ? (
                <div className="flex-1 min-h-0 flex flex-col pt-[var(--drawer-header-h,3.5rem)]">
                    <div className="relative flex-1 min-h-0">{cabinet}</div>
                </div>
            ) : (
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-24 pt-[var(--drawer-header-h,3.5rem)]">{inboxList}</div>
            )}
            {!(isMobile && (root || threadPeer)) && island}
        </div>
    )

    const threadView = threadPeer ? (
        <AdminSystemConversationView
            onHeaderActions={setThreadActions}
            peerId={threadPeer}
            onBack={isMobile ? closeThread : undefined}
            onDeleted={closeThread}
        />
    ) : null

    const desktopAdd = isMobile || section !== 'directory' ? null
        : <PillButton icon={Plus} onClick={e => setAddMenuRect(e.currentTarget.getBoundingClientRect())} label="Add new" />

    const panelMenu: ContextMenuItem[] = [
        { key: 'locations', label: 'Locations', icon: MapPin, onAction: () => open({ key: 'locations' }) },
        { key: 'votes', label: 'Feature votes', icon: MessageCircleQuestion, onAction: () => open({ key: 'votes' }) },
    ]

    const header = isMobileThread
        ? { title: peerName(threadPeer!), showBack: true, onBack: closeThread, rightContent: threadActions }
        : {
            title: 'Admin Panel',
            search: {
                value: query,
                onChange: setQuery,
                placeholder: section === 'directory' ? 'Search people...' : searchPlaceholder ?? 'Search...',
                dropdown: searchable ? (
                    <SearchResults results={searchResults} searchTerm={query} onResultClick={openResult} isSearching={!lists.loaded} />
                ) : undefined,
            },
            rightContent: (
                <HeaderPill>
                    {desktopAdd}
                    {isMobile && section === 'directory' && (
                        <HeaderMenuPill
                            icon={SlidersHorizontal}
                            label="Filter users"
                            items={peopleFilterItems(lists.users, peopleFilter, applyFilter)}
                        />
                    )}
                    <HeaderMenuPill items={panelMenu} label="Locations and feature votes" />
                    {!isMobile && <PillButton icon={X} onClick={handleClose} label="Close" />}
                </HeaderPill>
            ),
            hideDefaultClose: true,
        }

    const navRow = (id: Section, active: boolean, onClick: () => void, trailing?: ReactNode) => {
        const { title, icon } = SECTIONS.find(x => x.id === id)!
        return <RailRow key={id} icon={icon} label={title} active={active} current onClick={onClick} trailing={trailing} />
    }

    const rail = (
        <DesktopRail>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4">
                {navRow('directory', section === 'directory' && !scopeClinicId, goDirectory)}
                {navRow('inbox', section === 'inbox', () => switchSection('inbox'),
                    inboxNeedsAttention ? <span className="w-2 h-2 rounded-full bg-themeredred shrink-0" aria-label="Needs attention" /> : undefined)}
                {section === 'directory' && (
                    <>
                        <AdminPeopleFilterPanel value={peopleFilter} onChange={applyFilter} />
                        <RailGroupLabel>Clusters</RailGroupLabel>
                        <AdminDirectory
                            activeClinicId={scopeClinicId}
                            onOpenDrawer={clinic => openDrawer(clinic.id)}
                            onViewClinic={viewClinic}
                            onEditClinic={editClinic}
                            onCreateClinic={createClinic}
                            onDeleted={onRemoved}
                            onPeek={id => peekRef.current?.(id, null)}
                        />
                    </>
                )}
            </div>
        </DesktopRail>
    )

    const main = section === 'directory' ? cabinet : (
        <div className="h-full overflow-y-auto overscroll-y-contain pt-2 pb-6">{inboxList}</div>
    )

    const detailPane = !isMobile && (
        <>
            <PaneCard
                isOpen={!!root}
                onClose={dismiss}
                title={heldStack.title ?? ''}
                onBack={heldStack.onBack}
                leading={heldStack.headerLeft}
                rightContent={heldStack.headerActions}
                footer={paneFooter(heldStack)}
                width={DETAIL_W}
                closeOnEsc={false}
                hidden={detailCovered || !!threadPeer}
            >
                <PaneHostContext.Provider value={nestedPaneHost}><StackBodyPad>{stackBody}</StackBodyPad></PaneHostContext.Provider>
            </PaneCard>
            <PaneCard
                isOpen={!!threadPeer}
                onClose={closeThread}
                title={threadPeer ? peerName(threadPeer) : ''}
                onBack={closeThread}
                rightContent={threadActions}
                width={DETAIL_W}
                fill
                closeOnEsc={false}
                hidden={detailCovered}
            >
                <div className="h-full">{threadView}</div>
            </PaneCard>
            <HostedPaneCard
                store={nestedPaneStore}
                fallback={{ isOpen: false, onClose: () => {}, title: '', children: null }}
            />
        </>
    )

    return (
        <>
            <BaseDrawer
                desktopPosition="left"
                isVisible={isVisible}
                onClose={handleClose}
                fullHeight="95dvh"
                mobilePanel
                searchScope="admin"
                header={header}
                scrollDisabled
                glassHeader={isMobile}
                >
                {!isMobile ? (
                    <div className="flex h-full">
                        {rail}
                        <div className="relative flex-1 min-w-0 bg-themewhite">
                            {main}
                            {detailPane}
                        </div>
                    </div>
                ) : threadPeer ? (
                    <ContentWrapper slideDirection="left" swipeHandlers={swipeHandlers}>
                        <div key={threadPeer} className="h-full pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
                            {threadView}
                        </div>
                    </ContentWrapper>
                ) : listPane}

                {addMenuRect && (
                    <AnchoredMenu
                        isOpen
                        anchorRect={addMenuRect}
                        layout="list"
                        align="right"
                        items={[
                            { key: 'user', label: 'New user', icon: UserPlus, onAction: () => open({ key: 'user', params: { user: null, prefillClinicId: scopeClinicId } }) },
                            { key: 'clinic', label: 'New cluster', icon: Building2, onAction: createClinic },
                        ]}
                        onClose={() => setAddMenuRect(null)}
                    />
                )}
            </BaseDrawer>

            {isMobile && !isMobileThread && (
                <StackSheet
                    stack={heldStack}
                    isOpen={!!root}
                    onClose={dismiss}
                    maxHeight={88}
                    zIndex={1200}
                >
                    {stackBody}
                </StackSheet>
            )}

            <ConfirmDialog
                visible={confirmDiscard}
                title="Discard changes?"
                subtitle="Your unsaved changes will be lost."
                confirmLabel="Discard"
                variant="danger"
                onConfirm={() => {
                    setConfirmDiscard(false)
                    pendingNav.current?.()
                    pendingNav.current = null
                }}
                onCancel={() => {
                    setConfirmDiscard(false)
                    pendingNav.current = null
                }}
                zIndex={1300}
            />
        </>
    )
}
