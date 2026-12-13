import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Plus, X, Play, Headset, Info, MoreHorizontal, MessageSquare, Users } from 'lucide-react';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { ComponentCard } from '@/Components/primitives/ComponentCard'
import { AddFab } from '@/Components/primitives/AddFab'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, type PaneHost } from '@/Components/primitives/paneHost'
import { VoicemailGreetingSection } from './Settings/VoicemailGreetingSection'
import { IncomingCallsSection } from './Settings/IncomingCallsSection'
import { MessagingOncallSettings } from './Settings/MessagingOncallSettings'
import { SwipeActionsSection } from './Settings/SwipeActionsSection'
import { MessagesPanel, type MessagesView, type MessagesPanelHandle, type MessagingLens } from './Settings/MessagesPanel'
import { SearchResults } from './SearchResults'
import { useMessagesContext } from '../Hooks/MessagesContext'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useAuth } from '../Hooks/useAuth'
import { prewarmMessagingSettings } from '../lib/messagingSettingsWarm'
import { useUserProfile } from '../Hooks/useUserProfile'
import { useIsMobile, useIsTouch } from '../Hooks/useIsMobile'
import { useCallActions } from '../Hooks/CallContext'
import { useClinicMedics } from '../Hooks/useClinicMedics'
import { useCallSearchResults } from '../Hooks/search/useCallSearchResults'
import { getDisplayName } from '../Utilities/nameUtils'
import { clusterLabel } from '../Utilities/clusterLabel'
import { useSwipeBack } from '../Hooks/useSwipeBack'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import type { SearchResultType } from '../Types/CatTypes'
import { displayGroupName, type GroupInfo } from '../lib/signal/groupTypes'

type MessagingHit =
    | { key: string; kind: 'contact'; medic: ClinicMedic; subtitle?: string }
    | { key: string; kind: 'group'; group: GroupInfo }
    | { key: string; kind: 'message'; messageId: string | null; text: string; peerName: string; medic?: ClinicMedic; group?: GroupInfo }

const unknownMedic = (id: string): ClinicMedic => ({
    id, firstName: null, lastName: 'Unknown', middleInitial: null, rank: null, credential: null, avatarId: null,
})

interface MessagesDrawerProps {
    isVisible: boolean
    onClose: () => void
    initialPeerId?: string | null
    initialGroupId?: string | null
    initialPeerName?: string | null
    initialMessageId?: string | null
}

export function MessagesDrawer({ isVisible, onClose, initialPeerId, initialGroupId, initialPeerName, initialMessageId }: MessagesDrawerProps) {
    const [view, setView] = useState<MessagesView>('messages')
    const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null)
    const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
    const [selectedPeerName, setSelectedPeerName] = useState<string | null>(null)
    const [pendingScrollMsgId, setPendingScrollMsgId] = useState<string | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [lens, setLens] = useState<MessagingLens>('chat')
    const [showSettings, setShowSettings] = useState(false)
    const [paneStore] = useState(createPaneHostStore)
    const paneHost = useMemo<PaneHost>(() => ({
        store: paneStore,
        onActiveChange: (active) => { if (active) setShowSettings(false) },
    }), [paneStore])
    const [settingsPaneStore] = useState(createPaneHostStore)
    const [settingsCovered, setSettingsCovered] = useState(false)
    const settingsPaneHost = useMemo<PaneHost>(() => ({
        store: settingsPaneStore,
        onActiveChange: setSettingsCovered,
    }), [settingsPaneStore])
    const openSettings = useCallback(() => {
        paneStore.get()?.onClose()
        setShowSettings(true)
    }, [paneStore])
    const handleScrollConsumed = useCallback(() => setPendingScrollMsgId(null), [])

    useEffect(() => { setSearchQuery('') }, [view])

    const messagesCtx = useMessagesContext()
    const activePeerRef = messagesCtx?.activePeerRef ?? null
    const { user, clinicId: assignedClinicId, supervisingClinicId, isSupervisorRole } = useAuth()
    const settingsClinicId = supervisingClinicId ?? assignedClinicId
    const { profile } = useUserProfile()

    useEffect(() => {
        if (!isVisible || !settingsClinicId) return
        void prewarmMessagingSettings(settingsClinicId, isSupervisorRole)
    }, [isVisible, settingsClinicId, isSupervisorRole])
    const selectedPeerIsOutside = useMessagingStore(
        s => !!(selectedPeerId && s.peerProfiles[selectedPeerId]?.outsideFromLabel),
    )
    const { medics } = useClinicMedics()
    const conversations = useMessagingStore(useShallow(s => s.conversations))
    const groups = useMessagingStore(useShallow(s => s.groups))
    const deletedConversations = useMessagingStore(useShallow(s => s.deletedConversations))
    const peerProfiles = useMessagingStore(useShallow(s => s.peerProfiles))
    const panelRef = useRef<MessagesPanelHandle>(null)
    const isMobile = useIsMobile()
    const isTouch = useIsTouch()
    const callActions = useCallActions()
    useMemo(() => {
        if (!isVisible) return false
        if (initialGroupId) {
            setSelectedGroupId(initialGroupId)
            setSelectedPeerId(null)
            setSelectedPeerName(initialPeerName ?? 'Group')
            setPendingScrollMsgId(initialMessageId ?? null)
            setView('messages-group-chat')
            return true
        }
        if (initialPeerId) {
            setSelectedPeerId(initialPeerId)
            setSelectedGroupId(null)
            setSelectedPeerName(initialPeerName ?? 'Chat')
            setPendingScrollMsgId(initialMessageId ?? null)
            setView('messages-chat')
            return true
        }
        return false
    }, [isVisible, initialPeerId, initialGroupId, initialPeerName, initialMessageId])

    const initialLens = useNavigationStore(s => s.messagesInitialLens)
    const clearInitialLens = useNavigationStore(s => s.clearMessagesInitialLens)
    useEffect(() => {
        if (!isVisible || !initialLens) return
        setLens(initialLens)
        setView('messages')
        setSelectedPeerId(null)
        setSelectedGroupId(null)
        setSelectedPeerName(null)
        setPendingScrollMsgId(null)
        clearInitialLens()
    }, [isVisible, initialLens, clearInitialLens])

    const handleSelectPeer = useCallback((medic: ClinicMedic, messageId?: string | null) => {
        setSelectedPeerId(medic.id)
        setSelectedGroupId(null)
        setPendingScrollMsgId(messageId ?? null)
        const isSelf = medic.id === user?.id
        const name = medic.outsideFromLabel
            ? medic.outsideFromLabel
            : isSelf
            ? [profile.rank, profile.lastName].filter(Boolean).join(' ') || profile.firstName || 'Notes'
            : [medic.rank, medic.lastName].filter(Boolean).join(' ') || medic.firstName || 'Chat'
        setSelectedPeerName(name)
        setView('messages-chat')
    }, [user?.id, profile.rank, profile.lastName, profile.firstName])

    const handleSelectGroup = useCallback((group: GroupInfo, messageId?: string | null) => {
        setSelectedGroupId(group.groupId)
        setSelectedPeerId(null)
        setPendingScrollMsgId(messageId ?? null)
        setSelectedPeerName(displayGroupName(group.name))
        setView('messages-group-chat')
    }, [])

    const searchHits = useMemo<MessagingHit[]>(() => {
        const q = searchQuery.trim().toLowerCase()
        if (isMobile || !q || !user?.id || lens === 'calls') return []

        const self: ClinicMedic = {
            id: user.id,
            firstName: profile.firstName ?? null,
            lastName: profile.lastName ?? 'Notes',
            middleInitial: null,
            rank: profile.rank ?? null,
            credential: null,
            avatarId: null,
        }
        const hasVisible = (key: string) =>
            !!conversations[key]?.some(m => m.messageType !== 'request-accepted' && !m.threadId)
        const known = new Set(medics.map(m => m.id))
        const extras = Object.values(peerProfiles).filter(p => !known.has(p.id) && hasVisible(p.id))
        const allMedics = [self, ...medics, ...extras]
        const medicMap = new Map(allMedics.map(m => [m.id, m]))

        const hits: MessagingHit[] = []
        const matched = new Set<string>()

        for (const m of allMedics) {
            if (matched.has(m.id)) continue
            const hay = [
                m.firstName,
                m.lastName,
                m.rank,
                m.credential,
                m.clinicName,
                m.outsideFromLabel,
                m.clinicName ? clusterLabel(m.clinicId, m.clinicName) : null,
                [m.rank, m.lastName].filter(Boolean).join(' '),
            ]
            if (!hay.some(h => h?.toLowerCase().includes(q))) continue
            matched.add(m.id)
            hits.push({
                key: m.id,
                kind: 'contact',
                medic: m,
                subtitle: m.clinicName ? clusterLabel(m.clinicId, m.clinicName) : m.outsideFromLabel ?? undefined,
            })
        }

        for (const g of Object.values(groups)) {
            if (g.systemType || matched.has(g.groupId)) continue
            if (!displayGroupName(g.name).toLowerCase().includes(q)) continue
            matched.add(g.groupId)
            hits.push({ key: g.groupId, kind: 'group', group: g })
        }

        for (const [key, msgs] of Object.entries(conversations)) {
            if (matched.has(key) || groups[key]?.systemType) continue
            const tombstoneAt = deletedConversations[key]
            for (const msg of msgs) {
                if (msg.threadId || msg.messageType === 'request-accepted') continue
                if (tombstoneAt && msg.createdAt < tombstoneAt) continue
                const text = msg.plaintext
                if (!text?.toLowerCase().includes(q)) continue
                const group = groups[key]
                const medic = medicMap.get(key)
                matched.add(key)
                hits.push({
                    key: `msg:${key}:${msg.id ?? msg.createdAt}`,
                    kind: 'message',
                    messageId: msg.id ?? null,
                    text,
                    peerName: group ? displayGroupName(group.name) : getDisplayName(medic ?? unknownMedic(key)),
                    group,
                    medic: group ? undefined : (medic ?? unknownMedic(key)),
                })
                break
            }
        }

        return hits.slice(0, 40)
    }, [searchQuery, isMobile, lens, user?.id, profile.firstName, profile.lastName, profile.rank, medics, peerProfiles, groups, conversations, deletedConversations])

    const callResults = useCallSearchResults(!isMobile && lens === 'calls' ? searchQuery : '')

    const searchResults = useMemo<SearchResultType[]>(() => {
        if (lens === 'calls') return callResults
        return searchHits.map((hit): SearchResultType => {
            if (hit.kind === 'contact') {
                const name = getDisplayName(hit.medic)
                return {
                    type: 'chat-contact',
                    id: hit.key,
                    icon: MessageSquare,
                    text: name,
                    data: { peerId: hit.medic.id, peerName: name, chatSubtitle: hit.subtitle },
                }
            }
            if (hit.kind === 'group') {
                const name = displayGroupName(hit.group.name)
                return {
                    type: 'chat-group',
                    id: hit.key,
                    icon: Users,
                    text: name,
                    data: { groupId: hit.group.groupId, peerName: name },
                }
            }
            return {
                type: 'chat-message',
                id: hit.key,
                icon: hit.group ? Users : MessageSquare,
                text: hit.text,
                data: {
                    peerId: hit.group ? undefined : hit.medic?.id,
                    groupId: hit.group?.groupId,
                    peerName: hit.peerName,
                    matchedText: hit.text,
                    chatSubtitle: hit.peerName,
                },
            }
        })
    }, [lens, callResults, searchHits])

    const handleSearchPick = useCallback((result: SearchResultType) => {
        if (result.type === 'call') {
            const peerId = result.data?.peerId
            const medic = peerId ? (medics.find(m => m.id === peerId) ?? peerProfiles[peerId]) : null
            setSearchQuery('')
            if (medic) handleSelectPeer(medic)
            return
        }
        const hit = searchHits.find(h => h.key === result.id)
        if (!hit) return
        setSearchQuery('')
        if (hit.kind === 'contact') handleSelectPeer(hit.medic)
        else if (hit.kind === 'group') handleSelectGroup(hit.group)
        else if (hit.group) handleSelectGroup(hit.group, hit.messageId)
        else if (hit.medic) handleSelectPeer(hit.medic, hit.messageId)
    }, [searchHits, medics, peerProfiles, handleSelectPeer, handleSelectGroup])

    const threadBackRef = useRef<(() => boolean) | null>(null)
    const registerThreadBack = useCallback((closer: (() => boolean) | null) => {
        // eslint-disable-next-line react-hooks/immutability
        threadBackRef.current = closer
    }, [])

    const handleBack = useCallback(() => {
        if (threadBackRef.current?.()) return
        if (view === 'messages-chat' || view === 'messages-group-chat') {
            setView('messages')
            setSelectedPeerId(null)
            setSelectedPeerName(null)
            setSelectedGroupId(null)
            setPendingScrollMsgId(null)
            // eslint-disable-next-line react-hooks/immutability
            if (activePeerRef) activePeerRef.current = null
        }
    }, [view, activePeerRef])

    const handleClose = useCallback(() => {
        setView('messages')
        setSelectedPeerId(null)
        setSelectedPeerName(null)
        setSelectedGroupId(null)
        setPendingScrollMsgId(null)
        // eslint-disable-next-line react-hooks/immutability
        if (activePeerRef) activePeerRef.current = null
        onClose()
    }, [onClose, activePeerRef])

    const contactsSwipeBack = useSwipeBack(view === 'messages' ? handleClose : undefined, isMobile)

    const isConversationView = view === 'messages-chat' || view === 'messages-group-chat'

    const markAsRead = messagesCtx?.markAsRead
    const openKey = isConversationView ? (selectedGroupId ?? selectedPeerId) : null
    const openUnread = useMessagingStore(s => (openKey ? s.unreadCounts[openKey] ?? 0 : 0))
    const ownedActiveKeyRef = useRef<string | null>(null)
    useEffect(() => {
        if (!activePeerRef || !markAsRead) return
        const sync = () => {
            if (isVisible && openKey && document.visibilityState === 'visible') {
                ownedActiveKeyRef.current = openKey
                markAsRead(openKey)
            } else if (ownedActiveKeyRef.current && activePeerRef.current === ownedActiveKeyRef.current) {
                // eslint-disable-next-line react-hooks/immutability
                activePeerRef.current = null
                ownedActiveKeyRef.current = null
            }
        }
        sync()
        document.addEventListener('visibilitychange', sync)
        return () => document.removeEventListener('visibilitychange', sync)
    }, [isVisible, openKey, openUnread, activePeerRef, markAsRead])

    const panelContent = (
        <MessagesPanel
            ref={panelRef}
            view={view}
            selectedPeerId={selectedPeerId}
            selectedGroupId={selectedGroupId}
            onSelectPeer={handleSelectPeer}
            onSelectGroup={handleSelectGroup}
            onBack={handleBack}
            registerThreadBack={registerThreadBack}
            lens={lens}
            onLensChange={setLens}
            scrollToMessageId={pendingScrollMsgId}
            onScrollConsumed={handleScrollConsumed}
        />
    )

    const desktopHeaderConfig = useMemo(() => {
        const search = {
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: lens === 'calls' ? 'Search calls' : 'Search messages',
            dropdown: (
                <SearchResults
                    results={searchResults}
                    searchTerm={searchQuery}
                    onResultClick={handleSearchPick}
                />
            ),
        }
        if (view === 'messages-chat' && selectedPeerId) {
            return {
                title: selectedPeerName ?? 'Chat',
                showBack: true,
                onBack: handleBack,
                search,
                rightContent: selectedPeerIsOutside ? (
                    <HeaderPill>
                        <PillButton icon={Info} onClick={() => panelRef.current?.showOutsideInfo()} label="Conversation info" compact />
                    </HeaderPill>
                ) : callActions ? (
                    <HeaderPill>
                        <PillButton icon={Play} onClick={() => callActions.startVideoCall({ userId: selectedPeerId, displayName: selectedPeerName ?? 'Unknown' })} label="Video call" compact />
                        <PillButton icon={Headset} onClick={() => callActions.startCall({ userId: selectedPeerId, displayName: selectedPeerName ?? 'Unknown' })} label="Voice call" compact />
                    </HeaderPill>
                ) : undefined,
            }
        }
        if (view === 'messages-group-chat' && selectedGroupId) {
            return {
                title: selectedPeerName ?? 'Group',
                showBack: true,
                onBack: handleBack,
                search,
                rightContent: (
                    <HeaderPill>
                        <PillButton icon={Info} onClick={() => panelRef.current?.showGroupInfo()} label="Group info" compact />
                    </HeaderPill>
                ),
            }
        }
        return {
            title: 'Messages',
            hideDefaultClose: true,
            search,
            rightContent: (
                <HeaderPill>
                    <PillButton icon={Plus} onClick={() => panelRef.current?.openNew()} label="New" />
                    <HeaderMenuPill items={[{ key: 'settings', label: 'Messaging settings', onAction: openSettings }]} />
                    <PillButton icon={X} onClick={handleClose} label="Close" />
                </HeaderPill>
            ),
        }
    }, [view, selectedPeerId, selectedGroupId, selectedPeerName, selectedPeerIsOutside, handleBack, handleClose, callActions, searchQuery, lens, openSettings, searchResults, handleSearchPick])

    const settingsContent = (
        <div className="px-5 py-4 space-y-6">
            <MessagingOncallSettings />
            {isTouch && <SwipeActionsSection />}
            <IncomingCallsSection />
            <VoicemailGreetingSection />
        </div>
    )
    const settingsSurface = (
        <PaneSurface
            isOpen={showSettings}
            onClose={() => setShowSettings(false)}
            title="Messaging settings"
        >
            {settingsContent}
        </PaneSurface>
    )

    if (isMobile) {
        return (
            <ComponentCard
                isVisible={isVisible}
                onClose={handleClose}
                title={isConversationView ? (selectedPeerName ?? 'Messages') : 'Messages'}
                searchScope="comms"
                actions={view === 'messages' ? <PillButton icon={MoreHorizontal} iconSize={18} onClick={openSettings} label="Messaging settings" /> : undefined}
            >
                <div className="flex-1 min-h-0 relative bg-themewhite" {...contactsSwipeBack}>
                    <div className="h-full overflow-hidden">
                        {panelContent}
                    </div>
                    {view === 'messages' && (
                        <BottomIsland
                            ariaLabel="Message view"
                            glass
                            activeId={lens}
                            onSelect={(id) => setLens(id as typeof lens)}
                            fab={<AddFab label="New" onClick={() => panelRef.current?.openNew()} className="absolute right-4" />}
                            stops={[
                                { id: 'chat', title: 'Chat', icon: <MessageSquare className="w-5 h-5" /> },
                                { id: 'calls', title: 'Calls', icon: <Headset className="w-5 h-5" /> },
                            ]}
                        />
                    )}
                    {settingsSurface}
                </div>
            </ComponentCard>
        )
    }


    return (
        <BaseDrawer
            isVisible={isVisible}
            onClose={handleClose}
            fullHeight="90dvh"
            header={desktopHeaderConfig}
            mobileFullScreen={isConversationView}
        >
            <PaneHostContext.Provider value={paneHost}>
                <div className="h-full relative">
                    {panelContent}
                    <HostedPaneCard
                        store={paneStore}
                        hidden={settingsCovered}
                        fallback={{
                            isOpen: showSettings,
                            onClose: () => setShowSettings(false),
                            title: 'Messaging settings',
                            children: (
                                <PaneHostContext.Provider value={settingsPaneHost}>
                                    {settingsContent}
                                </PaneHostContext.Provider>
                            ),
                        }}
                    />
                    <HostedPaneCard
                        store={settingsPaneStore}
                        fallback={{ isOpen: false, onClose: () => {}, title: '', children: null }}
                    />
                </div>
            </PaneHostContext.Provider>
        </BaseDrawer>
    )
}
