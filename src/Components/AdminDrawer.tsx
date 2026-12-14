import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { X, Plus, Inbox, Network, MapPin, MessageCircleQuestion, UserPlus, Building2, type LucideIcon, User } from 'lucide-react';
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
import { listAllUsers, listClinics, listLocations } from '../lib/adminService'
import { drainSystemInbox } from '../lib/signal/systemIdentity'
import { useAuthStore } from '../stores/useAuthStore'
import { useNavigationStore, type AdminDrawerTarget } from '../stores/useNavigationStore'
import { useMessagingStore } from '../stores/useMessagingStore'
import { invalidate, useInvalidation } from '../stores/useInvalidationStore'
import { getDisplayName } from '../Utilities/nameUtils'
import { createLogger } from '../Utilities/Logger'
import { SearchResults } from './SearchResults'
import { AdminDirectory } from './Admin/AdminDirectory'
import { AdminInbox } from './Admin/AdminInbox'
import { AdminLocationsList } from './Admin/AdminLocationsList'
import { AdminFeatureVotesSection } from './Admin/AdminFeatureVotesSection'
import { AdminUserDetail } from './Admin/AdminUserDetail'
import { AdminClinicDetail, type ClusterCreatePrefill } from './Admin/AdminClinicDetail'
import { AdminLocationDetail } from './Admin/AdminLocationDetail'
import { AdminSystemConversationView } from './Admin/AdminSystemConversationView'
import { RequestDetail } from './Admin/RequestDetail'
import { FeedbackDetail } from './Admin/FeedbackDetail'
import { SuggestionDetail } from './Admin/SuggestionDetail'
import { AdminPeopleTable, AdminPeopleFilterPanel, RailGroupLabel, EMPTY_PEOPLE_FILTER, type PeopleFilter } from './Admin/AdminPeopleTable'
import type { AdminUser, AdminClinic, AdminLocation } from '../lib/adminService'
import type { AccountRequest } from '../lib/accountRequestService'
import type { FeedbackRow } from '../lib/feedbackService'
import type { FeatureVoteSuggestion } from '../lib/featureVotingService'
import type { SearchResultType } from '../Types/CatTypes'

const logger = createLogger('AdminSystemInbox')


type Section = 'directory' | 'inbox'

const SECTIONS: { id: Section; title: string; icon: LucideIcon; search?: string }[] = [
    { id: 'directory', title: 'Directory', icon: Network, search: 'Search clusters and users...' },
    { id: 'inbox', title: 'Inbox', icon: Inbox, search: 'Search inbox...' },
]

type UserParams = { user: AdminUser | null; edit?: boolean; prefillClinicId?: string | null }
type ClinicParams = { clinic: AdminClinic | null; edit?: boolean; prefill?: ClusterCreatePrefill | null }
type LocationParams = { location: AdminLocation | null }

type Root =
    | { key: 'user'; params: UserParams }
    | { key: 'clinic'; params: ClinicParams }
    | { key: 'location'; params: LocationParams }
    | { key: 'request'; params: { request: AccountRequest } }
    | { key: 'feedback'; params: { feedback: FeedbackRow } }
    | { key: 'suggestion'; params: { suggestion: FeatureVoteSuggestion } }
    | { key: 'locations'; params?: undefined }
    | { key: 'votes'; params?: undefined }

const DETAIL_W = 420

function rootIdent(r: Root): string {
    switch (r.key) {
        case 'user': return `user:${r.params.user?.id ?? 'new'}`
        case 'clinic': return `clinic:${r.params.clinic?.id ?? 'new'}`
        case 'location': return `location:${r.params.location?.id ?? 'new'}`
        case 'request': return `req-${r.params.request.id}`
        case 'feedback': return `fb-${r.params.feedback.id}`
        case 'suggestion': return `sug-${r.params.suggestion.id}`
        default: return r.key
    }
}

function userFromRequest(id: string, r: AccountRequest, roles: string[], clinicId: string | null): AdminUser {
    return {
        id,
        email: r.email,
        first_name: r.first_name,
        last_name: r.last_name,
        middle_initial: r.middle_initial ?? null,
        credential: r.credential ?? null,
        component: r.component ?? null,
        rank: r.rank ?? null,
        uic: r.uic ?? null,
        roles,
        clinic_id: clinicId,
        clinic_name: null,
        sub_cluster_id: null,
        surrogate_clinic_id: null,
        surrogate_clinic_name: null,
        created_at: new Date().toISOString(),
        last_active_at: null,
        avatar_id: null,
        supervisor_created: false,
    }
}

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

type AdminHit =
    | { kind: 'user'; user: AdminUser }
    | { kind: 'clinic'; clinic: AdminClinic }
    | { kind: 'location'; location: AdminLocation }

interface AdminLists {
    users: AdminUser[]
    clinics: AdminClinic[]
    locations: AdminLocation[]
}

const EMPTY_LISTS: AdminLists = { users: [], clinics: [], locations: [] }

const MAX_HITS = 20

const hitId = (h: AdminHit) =>
    h.kind === 'user' ? h.user.id : h.kind === 'clinic' ? h.clinic.id : h.location.id

const fullName = (u: AdminUser) => [u.first_name, u.last_name].filter(Boolean).join(' ') || u.email || 'User'

const userMatches = (u: AdminUser, q: string) =>
    [`${u.first_name ?? ''} ${u.last_name ?? ''}`, u.email, u.rank, u.uic, u.clinic_name, u.credential]
        .some(f => (f ?? '').toLowerCase().includes(q))

const locationMatches = (l: AdminLocation, q: string) =>
    [l.display_name, l.installation, l.sub_area, l.command, l.country_code]
        .some(f => (f ?? '').toLowerCase().includes(q))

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
    const [patched, setPatched] = useState<Record<string, AdminUser | AdminClinic | AdminLocation>>({})
    const navRef = useRef<StackNav | null>(null)
    const setterCache = useRef(new Map<string, (node: ReactNode) => void>())
    const [dirty, setDirty] = useState(false)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    const pendingNav = useRef<(() => void) | null>(null)
    const [scopeClinicId, setScopeClinicId] = useState<string | null>(null)
    const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>(EMPTY_PEOPLE_FILTER)
    const [addMenuRect, setAddMenuRect] = useState<DOMRect | null>(null)
    const [nestedPaneStore] = useState(createPaneHostStore)
    const [detailCovered, setDetailCovered] = useState(false)
    const nestedPaneHost = useMemo<PaneHost>(() => ({
        store: nestedPaneStore,
        onActiveChange: setDetailCovered,
    }), [nestedPaneStore])

    const inbox = useAdminInbox(isVisible && isDevRole)
    const threads = useAdminSystemConversations()

    useEffect(() => {
        if (!isVisible || !isDevRole || !isPageVisible) return
        drainSystemInbox().catch(e => logger.warn('admin drawer drain failed:', e instanceof Error ? e.message : e))
    }, [isVisible, isDevRole, isPageVisible])

    const guard = useCallback((action: () => void) => {
        if (!dirty) { action(); return }
        pendingNav.current = action
        setConfirmDiscard(true)
    }, [dirty])

    const clearDetail = useCallback(() => {
        setRoot(null)
        setThreadPeer(null)
        setActions({})
        setPatched({})
        setDirty(false)
    }, [])

    const applyRoot = useCallback((next: Root) => {
        if (root?.key === next.key) {
            navRef.current?.reset()
            navRef.current?.replace(next.key, next.params)
        }
        setRoot(next)
        setActions({})
        setPatched({})
        setDirty(false)
    }, [root])

    const open = useCallback((next: Root) => guard(() => applyRoot(next)), [guard, applyRoot])

    const hop = useCallback((next: Root) => guard(() => {
        navRef.current?.push(next.key, next.params)
        setDirty(false)
    }), [guard])

    const pop = useCallback(() => {
        if ((navRef.current?.depth ?? 1) > 1) {
            navRef.current?.pop()
            setDirty(false)
        } else clearDetail()
    }, [clearDetail])
    const back = useCallback(() => guard(pop), [guard, pop])
    const dismiss = useCallback(() => guard(clearDetail), [guard, clearDetail])

    const live = useCallback(<T extends AdminUser | AdminClinic | AdminLocation>(e: T | null): T | null =>
        (e ? ((patched[e.id] as T | undefined) ?? e) : null), [patched])
    const onPatched = useCallback((e: AdminUser | AdminClinic | AdminLocation) =>
        setPatched(m => ({ ...m, [e.id]: e })), [])
    const actionSetter = useCallback((id: string) => {
        let fn = setterCache.current.get(id)
        if (!fn) {
            fn = (node: ReactNode) => setActions(m => ({ ...m, [id]: node }))
            setterCache.current.set(id, fn)
        }
        return fn
    }, [])

    const switchSection = useCallback((id: string) => guard(() => {
        setSection(id as Section)
        clearDetail()
    }), [guard, clearDetail])

    const handleClose = useCallback(() => guard(() => {
        clearDetail()
        setSection('directory')
        setQueries({})
        setScopeClinicId(null)
        setPeopleFilter(EMPTY_PEOPLE_FILTER)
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
    const isMobileThread = isMobile && !!threadPeer
    const swipeHandlers = useSwipeBack(isMobileThread ? closeThread : undefined, isMobileThread)

    const onUserCreated = useCallback((u: AdminUser) => {
        navRef.current?.replace('user', { user: u })
        setDirty(false)
        invalidate('users')
    }, [])

    const onClinicCreated = useCallback(async (id: string) => {
        invalidate('clinics')
        const clinic = (await listClinics()).find(c => c.id === id)
        setDirty(false)
        if (clinic) navRef.current?.replace('clinic', { clinic })
        else pop()
    }, [pop])

    const onLocationCreated = useCallback(async (id: string) => {
        const location = (await listLocations()).find(l => l.id === id)
        setDirty(false)
        if (location) navRef.current?.replace('location', { location })
        else pop()
    }, [pop])

    const onRequestApproved = useCallback((
        userId: string,
        request: AccountRequest,
        configured: { roles: string[]; clinicId: string | null; warnings: string[] },
    ) => {
        navRef.current?.replace('user', {
            user: userFromRequest(userId, request, configured.roles, configured.clinicId),
            edit: configured.warnings.length > 0,
        })
        setDirty(false)
        invalidate('requests', 'users')
    }, [])

    const openThreadCb = useCallback((peerId: string) => guard(() => setThreadPeer(peerId)), [guard])
    const openThread = isDevRole ? openThreadCb : undefined
    const peerName = (id: string) => (peerProfiles[id] ? getDisplayName(peerProfiles[id]) : 'System thread')

    const pad = (node: ReactNode) => <div className="pt-1 pb-8">{node}</div>

    const screens: Record<string, StackScreen> = {
        user: {
            title: (p: UserParams) => {
                const u = live(p.user)
                return u ? [u.first_name, u.last_name].filter(Boolean).join(' ') || 'User' : 'New user'
            },
            headerActions: (p: UserParams) => actions[`user:${p.user?.id ?? 'new'}`],
            flush: true,
            render: (p: UserParams) => pad(
                <AdminUserDetail
                    onHeaderActions={actionSetter(`user:${p.user?.id ?? 'new'}`)}
                    user={live(p.user)}
                    startEditing={p.edit}
                    prefillClinicId={p.prefillClinicId}
                    onUserUpdated={onPatched}
                    onCreated={onUserCreated}
                    onSelectClinic={clinic => hop({ key: 'clinic', params: { clinic } })}
                    onDirtyChange={setDirty}
                    onDeleted={pop}
                    onOpenConversation={openThread}
                />,
            ),
        },
        clinic: {
            title: (p: ClinicParams) => live(p.clinic)?.name || 'New cluster',
            headerActions: (p: ClinicParams) => actions[`clinic:${p.clinic?.id ?? 'new'}`],
            flush: true,
            render: (p: ClinicParams) => pad(
                <AdminClinicDetail
                    onHeaderActions={actionSetter(`clinic:${p.clinic?.id ?? 'new'}`)}
                    clinic={live(p.clinic)}
                    startEditing={p.edit}
                    createPrefill={p.prefill}
                    onClinicUpdated={onPatched}
                    onSelectUser={user => hop({ key: 'user', params: { user } })}
                    onEditUser={user => hop({ key: 'user', params: { user, edit: true } })}
                    onSelectClinic={clinic => hop({ key: 'clinic', params: { clinic } })}
                    onSelectRequest={request => hop({ key: 'request', params: { request } })}
                    onCreateRelatedCluster={prefill => hop({ key: 'clinic', params: { clinic: null, prefill } })}
                    onCreateUserInCluster={clinicId => hop({ key: 'user', params: { user: null, prefillClinicId: clinicId } })}
                    onCreated={onClinicCreated}
                    onDirtyChange={setDirty}
                    onDeleted={pop}
                />,
            ),
        },
        location: {
            title: (p: LocationParams) => live(p.location)?.display_name || 'New location',
            headerActions: (p: LocationParams) => actions[`location:${p.location?.id ?? 'new'}`],
            render: (p: LocationParams) => pad(
                <AdminLocationDetail
                    onHeaderActions={actionSetter(`location:${p.location?.id ?? 'new'}`)}
                    location={live(p.location)}
                    onLocationUpdated={onPatched}
                    onSelectClinic={clinic => hop({ key: 'clinic', params: { clinic } })}
                    onCreated={onLocationCreated}
                    onDirtyChange={setDirty}
                    onArchived={pop}
                />,
            ),
        },
        request: {
            title: (p: { request: AccountRequest }) =>
                p.request.request_type === 'support' ? 'Support request' : 'Approve request',
            headerActions: (p: { request: AccountRequest }) => actions[`req-${p.request.id}`],
            flush: true,
            render: (p: { request: AccountRequest }) => pad(
                <RequestDetail
                    onHeaderActions={actionSetter(`req-${p.request.id}`)}
                    request={p.request}
                    onApproved={onRequestApproved}
                    onClose={pop}
                />,
            ),
        },
        feedback: {
            title: 'User feedback',
            headerActions: (p: { feedback: FeedbackRow }) => actions[`fb-${p.feedback.id}`],
            render: (p: { feedback: FeedbackRow }) => pad(
                <FeedbackDetail
                    onHeaderActions={actionSetter(`fb-${p.feedback.id}`)}
                    feedback={p.feedback}
                    onClose={pop}
                    onOpenConversation={openThread}
                />,
            ),
        },
        suggestion: {
            title: 'Feature suggestion',
            headerActions: (p: { suggestion: FeatureVoteSuggestion }) => actions[`sug-${p.suggestion.id}`],
            render: (p: { suggestion: FeatureVoteSuggestion }) => pad(
                <SuggestionDetail
                    onHeaderActions={actionSetter(`sug-${p.suggestion.id}`)}
                    suggestion={p.suggestion}
                    onClose={pop}
                />,
            ),
        },
        locations: {
            title: 'Locations',
            searchPlaceholder: 'Search by post, country, or code...',
            headerActions: (_p: unknown, nav: StackNav) => (
                <HeaderPill>
                    <PillButton icon={Plus} label="New location" onClick={() => nav.push('location', { location: null })} />
                </HeaderPill>
            ),
            render: (_p: unknown, nav: StackNav, filter: string) => (
                <AdminLocationsList
                    searchQuery={filter}
                    onSelect={location => nav.push('location', { location })}
                    onCreate={() => nav.push('location', { location: null })}
                />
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
    const activeKey = threadPeer ? `sys-${threadPeer}` : root ? rootIdent(root) : null

    const goDirectory = () => {
        if (section === 'directory') setScopeClinicId(null)
        else guard(() => { setSection('directory'); setScopeClinicId(null); clearDetail() })
    }
    const scopeToCluster = (clinic: AdminClinic) => guard(() => {
        setScopeClinicId(clinic.id)
        applyRoot({ key: 'clinic', params: { clinic } })
    })

    const listQuery = ''
    const searchQ = query.trim().toLowerCase()
    const searchSection = section === 'directory' ? section : null
    const searchActive = !isMobile && isVisible && isDevRole && !!searchSection && searchQ.length > 0
    const listsGen = useInvalidation('users', 'clinics', 'locations')
    const [lists, setLists] = useState<AdminLists>(EMPTY_LISTS)

    useEffect(() => {
        if (!searchActive) return
        let cancelled = false
        void Promise.all([listAllUsers(), listClinics(), listLocations()])
            .then(([users, clinics, locations]) => { if (!cancelled) setLists({ users, clinics, locations }) })
            .catch(() => {})
        return () => { cancelled = true }
    }, [searchActive, listsGen])

    const searchHits = useMemo<AdminHit[]>(() => {
        if (!searchActive) return []
        const out: AdminHit[] = []
        for (const user of lists.users) {
            if (out.length >= MAX_HITS) return out
            if (userMatches(user, searchQ)) out.push({ kind: 'user', user })
        }
        const locationName = new Map(lists.locations.map(l => [l.id, l.display_name]))
        for (const clinic of lists.clinics) {
            if (out.length >= MAX_HITS) return out
            const locName = (clinic.location_id ? locationName.get(clinic.location_id) : null) ?? ''
            if (clinic.name.toLowerCase().includes(searchQ) || locName.toLowerCase().includes(searchQ)) out.push({ kind: 'clinic', clinic })
        }
        for (const location of lists.locations) {
            if (out.length >= MAX_HITS) return out
            if (locationMatches(location, searchQ)) out.push({ kind: 'location', location })
        }
        return out
    }, [searchActive, lists, searchQ])

    const searchResults = useMemo<SearchResultType[]>(() => {
        const locationName = new Map(lists.locations.map(l => [l.id, l.display_name]))
        return searchHits.map(h => {
            switch (h.kind) {
                case 'user':
                    return {
                        type: 'admin-user' as const,
                        id: `adm:user:${h.user.id}`,
                        icon: User,
                        text: fullName(h.user),
                        data: { adminId: h.user.id, subtitle: [h.user.rank, h.user.clinic_name].filter(Boolean).join(' · ') || undefined },
                    }
                case 'clinic':
                    return {
                        type: 'admin-clinic' as const,
                        id: `adm:clinic:${h.clinic.id}`,
                        icon: Building2,
                        text: h.clinic.name,
                        data: {
                            adminId: h.clinic.id,
                            subtitle: (h.clinic.location_id ? locationName.get(h.clinic.location_id) : undefined) || undefined,
                        },
                    }
                case 'location':
                    return {
                        type: 'admin-location' as const,
                        id: `adm:location:${h.location.id}`,
                        icon: MapPin,
                        text: h.location.display_name,
                        data: { adminId: h.location.id, subtitle: [h.location.installation, h.location.command].filter(Boolean).join(' · ') || undefined },
                    }
            }
        })
    }, [searchHits, lists.locations])

    const activeClinicId = root?.key === 'clinic' ? root.params.clinic?.id ?? null : null
    const activeUserId = root?.key === 'user' ? root.params.user?.id ?? null : null

    const openHit = (h: AdminHit) => {
        switch (h.kind) {
            case 'user': return open({ key: 'user', params: { user: h.user } })
            case 'clinic': return scopeToCluster(h.clinic)
            case 'location': return open({ key: 'location', params: { location: h.location } })
        }
    }

    const renderList = () => {
        switch (section) {
            case 'directory':
                return (
                    <AdminDirectory
                        searchQuery={listQuery}
                        activeClinicId={activeClinicId}
                        activeUserId={activeUserId}
                        onSelectClinic={clinic => open({ key: 'clinic', params: { clinic } })}
                        onSelectUser={user => open({ key: 'user', params: { user } })}
                        onEditClinic={clinic => open({ key: 'clinic', params: { clinic, edit: true } })}
                        onEditUser={user => open({ key: 'user', params: { user, edit: true } })}
                        onChatUser={openThread ? user => openThread(user.id) : undefined}
                        onCreateClinic={() => open({ key: 'clinic', params: { clinic: null } })}
                    />
                )
            case 'inbox':
                return (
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
        }
    }

    const inboxNeedsAttention = inbox.items.some(i => i.kind === 'request' && i.data.status === 'pending')
        || threads.some(t => t.unreadCount > 0)

    const fab =
        section === 'directory' ? <AddFab
            label="Add new"
            items={[
                { key: 'user', label: 'New User', onAction: () => open({ key: 'user', params: { user: null } }) },
                { key: 'clinic', label: 'New Cluster', onAction: () => open({ key: 'clinic', params: { clinic: null } }) },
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
            <div className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-24 ${isMobile ? 'pt-[var(--drawer-header-h,3.5rem)]' : ''}`}>{renderList()}</div>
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
                dropdown: searchSection ? (
                    <SearchResults
                        results={searchResults}
                        searchTerm={query}
                        onResultClick={(r) => {
                            const hit = searchHits.find(h => hitId(h) === r.data?.adminId)
                            if (!hit) return
                            setQuery('')
                            openHit(hit)
                        }}
                    />
                ) : undefined,
            },
            rightContent: (
                <HeaderPill>
                    {desktopAdd}
                    <HeaderMenuPill items={panelMenu} label="Locations and feature votes" />
                    <PillButton icon={X} onClick={handleClose} label="Close" />
                </HeaderPill>
            ),
            hideDefaultClose: true,
        }

    const railRowCls = (active: boolean) =>
        `w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 border-l-2 ${
            active ? 'bg-themeblue3/8 border-l-themeblue3' : 'border-l-transparent hover:bg-secondary/5'
        }`

    const navRow = (id: Section, active: boolean, onClick: () => void, extra?: ReactNode) => {
        const meta = SECTIONS.find(x => x.id === id)!
        const Icon = meta.icon
        return (
            <button key={id} type="button" className={railRowCls(active)} onClick={onClick} aria-current={active ? 'page' : undefined}>
                <Icon size={16} className="text-tertiary shrink-0" />
                <span className="text-[10pt] font-medium text-primary truncate flex-1">{meta.title}</span>
                {extra}
            </button>
        )
    }

    const rail = (
        <DesktopRail>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4">
                {navRow('directory', section === 'directory' && !scopeClinicId, goDirectory)}
                {navRow('inbox', section === 'inbox', () => switchSection('inbox'),
                    inboxNeedsAttention ? <span className="w-2 h-2 rounded-full bg-themeredred shrink-0" aria-label="Needs attention" /> : undefined)}
                {section === 'directory' && (
                    <>
                        <AdminPeopleFilterPanel value={peopleFilter} onChange={setPeopleFilter} />
                        <RailGroupLabel>Clusters</RailGroupLabel>
                        <AdminDirectory
                            clustersOnly
                            searchQuery=""
                            activeClinicId={scopeClinicId}
                            onSelectClinic={scopeToCluster}
                            onSelectUser={user => open({ key: 'user', params: { user } })}
                            onEditClinic={clinic => open({ key: 'clinic', params: { clinic, edit: true } })}
                            onEditUser={user => open({ key: 'user', params: { user, edit: true } })}
                            onChatUser={openThread ? user => openThread(user.id) : undefined}
                            onCreateClinic={() => open({ key: 'clinic', params: { clinic: null } })}
                        />
                    </>
                )}
            </div>
        </DesktopRail>
    )

    const main = section === 'directory' ? (
        <AdminPeopleTable
            searchQuery={listQuery}
            filter={peopleFilter}
            scopeClinicId={scopeClinicId}
            activeUserId={activeUserId}
            onSelectUser={user => open({ key: 'user', params: { user } })}
            onEditUser={user => open({ key: 'user', params: { user, edit: true } })}
            onChatUser={openThread ? user => openThread(user.id) : undefined}
        />
    ) : (
        <div className="h-full overflow-y-auto overscroll-y-contain pt-2 pb-6">{renderList()}</div>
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
                            { key: 'clinic', label: 'New cluster', icon: Building2, onAction: () => open({ key: 'clinic', params: { clinic: null } }) },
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
                    setDirty(false)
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
