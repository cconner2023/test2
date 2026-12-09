import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { X, Plus, Settings, Inbox, Network, MapPin, MessageCircleQuestion, UserPlus, Building2, type LucideIcon } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { AddFab } from '@/Components/primitives/AddFab'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, type PaneHost } from '@/Components/primitives/paneHost'
import { MobileSearchPill } from '@/Components/primitives/MobileSearchPill'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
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
import { AdminMobileSheet } from './Admin/AdminMobileSheet'
import { AdminPeopleTable, AdminPeopleFilterPanel, RailGroupLabel, EMPTY_PEOPLE_FILTER, type PeopleFilter } from './Admin/AdminPeopleTable'
import type { AdminUser, AdminClinic, AdminLocation } from '../lib/adminService'
import type { AccountRequest } from '../lib/accountRequestService'
import type { FeedbackRow } from '../lib/feedbackService'
import type { FeatureVoteSuggestion } from '../lib/featureVotingService'
import type { SearchResultType } from '../Types/CatTypes'

const logger = createLogger('AdminSystemInbox')


type Section = 'directory' | 'inbox' | 'locations' | 'votes'

const SECTIONS: { id: Section; title: string; icon: LucideIcon; search?: string }[] = [
    { id: 'directory', title: 'Directory', icon: Network, search: 'Search clusters and users...' },
    { id: 'inbox', title: 'Inbox', icon: Inbox, search: 'Search inbox...' },
    { id: 'locations', title: 'Locations', icon: MapPin, search: 'Search locations...' },
    { id: 'votes', title: 'Votes', icon: MessageCircleQuestion },
]

type Detail =
    | { kind: 'user'; user: AdminUser | null; edit?: boolean; prefillClinicId?: string | null }
    | { kind: 'clinic'; clinic: AdminClinic | null; edit?: boolean; prefill?: ClusterCreatePrefill | null }
    | { kind: 'location'; location: AdminLocation | null }
    | { kind: 'request'; request: AccountRequest }
    | { kind: 'feedback'; feedback: FeedbackRow }
    | { kind: 'suggestion'; suggestion: FeatureVoteSuggestion }
    | { kind: 'thread'; peerId: string }

const TRAIL_MAX = 3

const DETAIL_W = 420

function detailKey(d: Detail): string {
    switch (d.kind) {
        case 'user': return `user:${d.user?.id ?? 'new'}`
        case 'clinic': return `clinic:${d.clinic?.id ?? 'new'}`
        case 'location': return `location:${d.location?.id ?? 'new'}`
        case 'request': return `req-${d.request.id}`
        case 'feedback': return `fb-${d.feedback.id}`
        case 'suggestion': return `sug-${d.suggestion.id}`
        case 'thread': return `sys-${d.peerId}`
    }
}

function detailTitle(d: Detail, peerName: (id: string) => string): string {
    switch (d.kind) {
        case 'user': return d.user ? [d.user.first_name, d.user.last_name].filter(Boolean).join(' ') || 'User' : 'New user'
        case 'clinic': return d.clinic?.name || 'New cluster'
        case 'location': return d.location?.display_name || 'New location'
        case 'request':
            return d.request.request_type === 'support' ? 'Support request'
                : 'Approve request'
        case 'feedback': return 'User feedback'
        case 'suggestion': return 'Feature suggestion'
        case 'thread': return peerName(d.peerId)
    }
}

const paneKey = (d: Detail) => detailKey(d) + ((d.kind === 'user' || d.kind === 'clinic') && d.edit ? ':edit' : '')

const settled = (d: Detail): Detail => (d.kind === 'user' || d.kind === 'clinic' ? { ...d, edit: false } : d)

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

async function resolveTarget(target: AdminDrawerTarget): Promise<Detail | null> {
    switch (target.kind) {
        case 'user': {
            const user = (await listAllUsers()).find(u => u.id === target.id)
            return user ? { kind: 'user', user } : null
        }
        case 'clinic': {
            const clinic = (await listClinics()).find(c => c.id === target.id)
            return clinic ? { kind: 'clinic', clinic } : null
        }
        case 'location': {
            const location = (await listLocations()).find(l => l.id === target.id)
            return location ? { kind: 'location', location } : null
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
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
    const [detail, setDetail] = useState<Detail | null>(null)
    const [trail, setTrail] = useState<Detail[]>([])
    const [headerActions, setHeaderActions] = useState<ReactNode>(null)
    const [dirty, setDirty] = useState(false)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    const pendingNav = useRef<(() => void) | null>(null)
    const [scopeClinicId, setScopeClinicId] = useState<string | null>(null)
    const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>(EMPTY_PEOPLE_FILTER)
    const [addMenuRect, setAddMenuRect] = useState<DOMRect | null>(null)
    const [gearOpen, setGearOpen] = useState(false)
    const gearAnchorRef = useRef<HTMLDivElement>(null)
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

    const show = useCallback((next: Detail | null, lateral = false) => {
        if (!lateral) setTrail([])
        else if (detail && (!next || detailKey(next) !== detailKey(detail))) setTrail(t => [...t, settled(detail)].slice(-TRAIL_MAX))
        setDetail(next)
        setDirty(false)
    }, [detail])

    const open = useCallback((next: Detail) => guard(() => show(next)), [guard, show])
    const hop = useCallback((next: Detail) => guard(() => show(next, true)), [guard, show])

    const pop = useCallback(() => {
        setDetail(trail[trail.length - 1] ?? null)
        setTrail(t => t.slice(0, -1))
        setDirty(false)
    }, [trail])
    const back = useCallback(() => guard(pop), [guard, pop])
    const dismiss = useCallback(() => guard(() => show(null)), [guard, show])
    const toCrumb = useCallback((i: number) => guard(() => {
        setDetail(trail[i])
        setTrail(trail.slice(0, i))
        setDirty(false)
    }), [guard, trail])

    const switchSection = useCallback((id: string) => guard(() => {
        setSection(id as Section)
        if (!SECTIONS.find(s => s.id === id)?.search) setMobileSearchOpen(false)
        show(null)
    }), [guard, show])

    const handleClose = useCallback(() => guard(() => {
        show(null)
        setSection('directory')
        setQueries({})
        setMobileSearchOpen(false)
        setScopeClinicId(null)
        setPeopleFilter(EMPTY_PEOPLE_FILTER)
        onClose()
    }), [guard, show, onClose])

    const openTargetRef = useRef<(target: AdminDrawerTarget, next: Detail) => void>(() => {})
    useEffect(() => {
        openTargetRef.current = (target, next) => guard(() => {
            setSection(target.kind === 'location' ? 'locations' : 'directory')
            setScopeClinicId(null)
            show(next)
        })
    }, [guard, show])

    useEffect(() => {
        if (!isVisible || !adminDrawerTarget) return
        const target = adminDrawerTarget
        clearAdminDrawerTarget()
        if (!isDevRole) return
        void resolveTarget(target).then(next => { if (next) openTargetRef.current(target, next) })
    }, [isVisible, isDevRole, adminDrawerTarget, clearAdminDrawerTarget])

    useEscBackout(!isMobile && !!detail && !detailCovered, back)
    const isMobileThread = isMobile && detail?.kind === 'thread'
    const swipeHandlers = useSwipeBack(isMobileThread ? back : undefined, isMobileThread)

    const patchUser = useCallback((u: AdminUser) =>
        setDetail(d => (d?.kind === 'user' && d.user?.id === u.id ? { ...d, user: u } : d)), [])
    const patchClinic = useCallback((c: AdminClinic) =>
        setDetail(d => (d?.kind === 'clinic' && d.clinic?.id === c.id ? { ...d, clinic: c } : d)), [])
    const patchLocation = useCallback((l: AdminLocation) =>
        setDetail(d => (d?.kind === 'location' && d.location?.id === l.id ? { ...d, location: l } : d)), [])

    const onUserCreated = useCallback((u: AdminUser) => {
        setDetail({ kind: 'user', user: u })
        setDirty(false)
        invalidate('users')
    }, [])

    const onClinicCreated = useCallback(async (id: string) => {
        invalidate('clinics')
        const clinic = (await listClinics()).find(c => c.id === id)
        setDirty(false)
        if (clinic) setDetail({ kind: 'clinic', clinic })
        else pop()
    }, [pop])

    const onLocationCreated = useCallback(async (id: string) => {
        const location = (await listLocations()).find(l => l.id === id)
        setDirty(false)
        if (location) setDetail({ kind: 'location', location })
        else pop()
    }, [pop])

    const onRequestApproved = useCallback((
        userId: string,
        request: AccountRequest,
        configured: { roles: string[]; clinicId: string | null; warnings: string[] },
    ) => {
        show({ kind: 'user', user: userFromRequest(userId, request, configured.roles, configured.clinicId), edit: configured.warnings.length > 0 })
        invalidate('requests', 'users')
    }, [show])

    const hopToThread = useCallback((peerId: string) => hop({ kind: 'thread', peerId }), [hop])
    const openThread = isDevRole ? hopToThread : undefined
    const peerName = (id: string) => (peerProfiles[id] ? getDisplayName(peerProfiles[id]) : 'System thread')

    const renderDetail = (d: Detail) => {
        const host = { onHeaderActions: setHeaderActions }
        switch (d.kind) {
            case 'user':
                return (
                    <AdminUserDetail
                        {...host}
                        user={d.user}
                        startEditing={d.edit}
                        prefillClinicId={d.prefillClinicId}
                        onUserUpdated={patchUser}
                        onCreated={onUserCreated}
                        onSelectClinic={clinic => hop({ kind: 'clinic', clinic })}
                        onDirtyChange={setDirty}
                        onDeleted={pop}
                        onOpenConversation={openThread}
                    />
                )
            case 'clinic':
                return (
                    <AdminClinicDetail
                        {...host}
                        clinic={d.clinic}
                        startEditing={d.edit}
                        createPrefill={d.prefill}
                        onClinicUpdated={patchClinic}
                        onSelectUser={user => hop({ kind: 'user', user })}
                        onSelectClinic={clinic => hop({ kind: 'clinic', clinic })}
                        onSelectRequest={request => hop({ kind: 'request', request })}
                        onCreateRelatedCluster={prefill => hop({ kind: 'clinic', clinic: null, prefill })}
                        onCreateUserInCluster={clinicId => hop({ kind: 'user', user: null, prefillClinicId: clinicId })}
                        onCreated={onClinicCreated}
                        onDirtyChange={setDirty}
                        onDeleted={pop}
                    />
                )
            case 'location':
                return (
                    <AdminLocationDetail
                        {...host}
                        location={d.location}
                        onLocationUpdated={patchLocation}
                        onSelectClinic={clinic => hop({ kind: 'clinic', clinic })}
                        onCreated={onLocationCreated}
                        onDirtyChange={setDirty}
                        onArchived={pop}
                    />
                )
            case 'request':
                return <RequestDetail {...host} request={d.request} onApproved={onRequestApproved} onClose={pop} />
            case 'feedback':
                return <FeedbackDetail {...host} feedback={d.feedback} onClose={pop} onOpenConversation={openThread} />
            case 'suggestion':
                return <SuggestionDetail {...host} suggestion={d.suggestion} onClose={pop} />
            case 'thread':
                return <AdminSystemConversationView {...host} peerId={d.peerId} onBack={isMobile ? back : undefined} onDeleted={pop} />
        }
    }

    const query = queries[section] ?? ''
    const setQuery = (q: string) => setQueries(prev => ({ ...prev, [section]: q }))
    const activeKey = detail ? detailKey(detail) : null

    const goDirectory = () => {
        if (section === 'directory') setScopeClinicId(null)
        else guard(() => { setSection('directory'); setScopeClinicId(null); show(null) })
    }
    const scopeToCluster = (clinic: AdminClinic) => guard(() => {
        setScopeClinicId(clinic.id)
        show({ kind: 'clinic', clinic })
    })

    const listQuery = isMobile ? query : ''
    const searchQ = query.trim().toLowerCase()
    const searchSection = section === 'directory' || section === 'locations' ? section : null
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
        if (searchSection === 'locations') {
            for (const location of lists.locations) {
                if (out.length >= MAX_HITS) return out
                if (locationMatches(location, searchQ)) out.push({ kind: 'location', location })
            }
            return out
        }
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
        return out
    }, [searchActive, searchSection, lists, searchQ])

    const searchResults = useMemo<SearchResultType[]>(() => {
        const locationName = new Map(lists.locations.map(l => [l.id, l.display_name]))
        return searchHits.map(h => {
            switch (h.kind) {
                case 'user':
                    return {
                        type: 'admin-user' as const,
                        id: `adm:user:${h.user.id}`,
                        icon: '👤',
                        text: fullName(h.user),
                        data: { adminId: h.user.id, subtitle: [h.user.rank, h.user.clinic_name].filter(Boolean).join(' · ') || undefined },
                    }
                case 'clinic':
                    return {
                        type: 'admin-clinic' as const,
                        id: `adm:clinic:${h.clinic.id}`,
                        icon: '🏥',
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
                        icon: '📍',
                        text: h.location.display_name,
                        data: { adminId: h.location.id, subtitle: [h.location.installation, h.location.command].filter(Boolean).join(' · ') || undefined },
                    }
            }
        })
    }, [searchHits, lists.locations])

    const openHit = (h: AdminHit) => {
        switch (h.kind) {
            case 'user': return open({ kind: 'user', user: h.user })
            case 'clinic': return scopeToCluster(h.clinic)
            case 'location': return open({ kind: 'location', location: h.location })
        }
    }

    const renderList = () => {
        switch (section) {
            case 'directory':
                return (
                    <AdminDirectory
                        searchQuery={listQuery}
                        activeClinicId={detail?.kind === 'clinic' ? detail.clinic?.id : null}
                        activeUserId={detail?.kind === 'user' ? detail.user?.id : null}
                        onSelectClinic={clinic => open({ kind: 'clinic', clinic })}
                        onSelectUser={user => open({ kind: 'user', user })}
                        onEditClinic={clinic => open({ kind: 'clinic', clinic, edit: true })}
                        onEditUser={user => open({ kind: 'user', user, edit: true })}
                        onChatUser={isDevRole ? user => open({ kind: 'thread', peerId: user.id }) : undefined}
                        onCreateClinic={() => open({ kind: 'clinic', clinic: null })}
                    />
                )
            case 'inbox':
                return (
                    <AdminInbox
                        inbox={inbox}
                        threads={threads}
                        searchQuery={query}
                        activeKey={activeKey}
                        onOpenRequest={request => open({ kind: 'request', request })}
                        onOpenFeedback={feedback => open({ kind: 'feedback', feedback })}
                        onOpenSuggestion={suggestion => open({ kind: 'suggestion', suggestion })}
                        onOpenThread={peerId => open({ kind: 'thread', peerId })}
                    />
                )
            case 'locations':
                return (
                    <AdminLocationsList
                        searchQuery={listQuery}
                        activeId={detail?.kind === 'location' ? detail.location?.id : null}
                        onSelect={location => open({ kind: 'location', location })}
                        onCreate={() => open({ kind: 'location', location: null })}
                    />
                )
            case 'votes':
                return <AdminFeatureVotesSection />
        }
    }

    const inboxNeedsAttention = inbox.items.some(i => i.kind === 'request' && i.data.status === 'pending')
        || threads.some(t => t.unreadCount > 0)

    const fab =
        section === 'directory' ? <AddFab
            label="Add new"
            items={[
                { key: 'user', label: 'New User', onAction: () => open({ kind: 'user', user: null }) },
                { key: 'clinic', label: 'New Cluster', onAction: () => open({ kind: 'clinic', clinic: null }) },
            ]}
            className="absolute right-4"
        />
        : section === 'locations' ? <AddFab label="New location" onClick={() => open({ kind: 'location', location: null })} className="absolute right-4" />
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
            {!(isMobile && detail) && island}
        </div>
    )

    const shownDetail = useHeldWhileOpen(!!detail, detail)
    const title = shownDetail ? detailTitle(shownDetail, peerName) : ''
    const crumbs = trail.length > 0 ? (
        <span className="flex items-center gap-1 min-w-0 overflow-hidden">
            {trail.map((entry, i) => (
                <span key={i} className="flex items-center gap-1 min-w-0 shrink">
                    <button
                        type="button"
                        onClick={() => toCrumb(i)}
                        className="truncate max-w-[120px] hover:text-primary active:scale-95 transition-transform"
                    >
                        {detailTitle(entry, peerName)}
                    </button>
                    <span aria-hidden className="shrink-0 text-tertiary/50">›</span>
                </span>
            ))}
        </span>
    ) : undefined

    const desktopAdd = isMobile ? null
        : section === 'directory' ? <PillButton icon={Plus} onClick={e => setAddMenuRect(e.currentTarget.getBoundingClientRect())} label="Add new" />
        : section === 'locations' ? <PillButton icon={Plus} onClick={() => open({ kind: 'location', location: null })} label="New location" />
        : null

    const mobileSearchable = isMobile && !!searchPlaceholder
    const header = isMobileThread
        ? { title, showBack: true, onBack: back, rightContent: headerActions }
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
            rightContentFill: mobileSearchable && mobileSearchOpen,
            rightContent: mobileSearchable ? (
                <>
                    <MobileSearchPill
                        value={query}
                        onChange={setQuery}
                        open={mobileSearchOpen}
                        onOpen={() => setMobileSearchOpen(true)}
                        onClose={() => { setMobileSearchOpen(false); setQuery('') }}
                        placeholder={section === 'directory' ? 'Search people...' : searchPlaceholder}
                        label="Search admin panel"
                    />
                    {!mobileSearchOpen && (
                        <HeaderPill>
                            <PillButton icon={X} onClick={handleClose} label="Close" />
                        </HeaderPill>
                    )}
                </>
            ) : (
                <HeaderPill>
                    {desktopAdd}
                    {!isMobile && (
                        <div ref={gearAnchorRef}>
                            <PillButton icon={Settings} onClick={() => setGearOpen(true)} label="Locations and feature votes" />
                        </div>
                    )}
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
                {(section === 'locations' || section === 'votes') && navRow(section, true, () => {})}
                {section === 'directory' && (
                    <>
                        <AdminPeopleFilterPanel value={peopleFilter} onChange={setPeopleFilter} />
                        <RailGroupLabel>Clusters</RailGroupLabel>
                        <AdminDirectory
                            clustersOnly
                            searchQuery=""
                            activeClinicId={scopeClinicId}
                            onSelectClinic={scopeToCluster}
                            onSelectUser={user => open({ kind: 'user', user })}
                            onEditClinic={clinic => open({ kind: 'clinic', clinic, edit: true })}
                            onEditUser={user => open({ kind: 'user', user, edit: true })}
                            onChatUser={isDevRole ? user => open({ kind: 'thread', peerId: user.id }) : undefined}
                            onCreateClinic={() => open({ kind: 'clinic', clinic: null })}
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
            activeUserId={detail?.kind === 'user' ? detail.user?.id ?? null : null}
            onSelectUser={user => open({ kind: 'user', user })}
        />
    ) : (
        <div className="h-full overflow-y-auto overscroll-y-contain pt-2 pb-6">{renderList()}</div>
    )

    const detailCard = !isMobile && shownDetail && (
        <>
            <PaneCard
                isOpen={!!detail}
                onClose={dismiss}
                title={title}
                eyebrow={crumbs}
                onBack={trail.length > 0 ? back : undefined}
                rightContent={headerActions}
                width={DETAIL_W}
                fill={shownDetail.kind === 'thread'}
                closeOnEsc={false}
                hidden={detailCovered}
            >
                <PaneHostContext.Provider value={nestedPaneHost}>
                    {shownDetail.kind === 'thread'
                        ? <div key={paneKey(shownDetail)} className="h-full">{renderDetail(shownDetail)}</div>
                        : <div key={paneKey(shownDetail)} className="px-4 pt-1 pb-6">{renderDetail(shownDetail)}</div>}
                </PaneHostContext.Provider>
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
                            {detailCard}
                        </div>
                    </div>
                ) : detail?.kind === 'thread' ? (
                    <ContentWrapper slideDirection="left" swipeHandlers={swipeHandlers}>
                        <div key={paneKey(detail)} className="h-full pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
                            {renderDetail(detail)}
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
                            { key: 'user', label: 'New user', icon: UserPlus, onAction: () => open({ kind: 'user', user: null, prefillClinicId: scopeClinicId }) },
                            { key: 'clinic', label: 'New cluster', icon: Building2, onAction: () => open({ kind: 'clinic', clinic: null }) },
                        ]}
                        onClose={() => setAddMenuRect(null)}
                    />
                )}

                {gearOpen && (
                    <AnchoredMenu
                        isOpen
                        anchorRect={null}
                        anchorRef={gearAnchorRef}
                        layout="list"
                        align="right"
                        items={[
                            { key: 'locations', label: 'Locations', icon: MapPin, onAction: () => switchSection('locations') },
                            { key: 'votes', label: 'Feature votes', icon: MessageCircleQuestion, onAction: () => switchSection('votes') },
                        ]}
                        onClose={() => setGearOpen(false)}
                    />
                )}
            </BaseDrawer>

            {isMobile && (
                <AdminMobileSheet
                    isOpen={!!detail && !isMobileThread}
                    screenId={detail && !isMobileThread ? detailKey(detail) : null}
                    title={title}
                    titleNode={
                        <div className="min-w-0">
                            {crumbs && <div className="text-[9pt] text-tertiary mb-0.5">{crumbs}</div>}
                            <div className="truncate text-[13pt] font-semibold text-primary leading-tight">{title}</div>
                        </div>
                    }
                    actions={headerActions}
                    onClose={dismiss}
                >
                    {shownDetail && shownDetail.kind !== 'thread' && (
                        <div key={paneKey(shownDetail)} className="px-4 pt-1 pb-8">{renderDetail(shownDetail)}</div>
                    )}
                </AdminMobileSheet>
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
