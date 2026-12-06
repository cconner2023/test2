import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { Plus, X, Play, Headset, Info, Settings, MessageSquare } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { ComponentCard } from '@/Components/primitives/ComponentCard'
import { AddFab } from '@/Components/primitives/AddFab'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { createPaneHostStore, HostedPaneCard, PaneHostContext, type PaneHost } from '@/Components/primitives/paneHost'
import { VoicemailGreetingSection } from './Settings/VoicemailGreetingSection'
import { IncomingCallsSection } from './Settings/IncomingCallsSection'
import { MessagingOncallSettings } from './Settings/MessagingOncallSettings'
import { SwipeActionsSection } from './Settings/SwipeActionsSection'
import { MessagesPanel, type MessagesView, type MessagesPanelHandle, type MessagingLens } from './Settings/MessagesPanel'
import { useMessagesContext } from '../Hooks/MessagesContext'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useAuth } from '../Hooks/useAuth'
import { prewarmMessagingSettings } from '../lib/messagingSettingsWarm'
import { useUserProfile } from '../Hooks/useUserProfile'
import { useIsMobile, useIsTouch } from '../Hooks/useIsMobile'
import { useCallActions } from '../Hooks/CallContext'
import { useSwipeBack } from '../Hooks/useSwipeBack'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import { displayGroupName, type GroupInfo } from '../lib/signal/groupTypes'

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

    const handleSelectPeer = useCallback((medic: ClinicMedic) => {
        setSelectedPeerId(medic.id)
        setSelectedGroupId(null)
        setPendingScrollMsgId(null)
        const isSelf = medic.id === user?.id
        const name = medic.outsideFromLabel
            ? medic.outsideFromLabel
            : isSelf
            ? [profile.rank, profile.lastName].filter(Boolean).join(' ') || profile.firstName || 'Notes'
            : [medic.rank, medic.lastName].filter(Boolean).join(' ') || medic.firstName || 'Chat'
        setSelectedPeerName(name)
        setView('messages-chat')
    }, [user?.id, profile.rank, profile.lastName, profile.firstName])

    const handleSelectGroup = useCallback((group: GroupInfo) => {
        setSelectedGroupId(group.groupId)
        setSelectedPeerId(null)
        setPendingScrollMsgId(null)
        setSelectedPeerName(displayGroupName(group.name))
        setView('messages-group-chat')
    }, [])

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
            searchQuery={searchQuery}
            onSearchClear={() => setSearchQuery('')}
            onSearchChange={setSearchQuery}
            onOpenSettings={openSettings}
            registerThreadBack={registerThreadBack}
            lens={lens}
            onLensChange={setLens}
            scrollToMessageId={pendingScrollMsgId}
            onScrollConsumed={handleScrollConsumed}
        />
    )

    const desktopHeaderConfig = useMemo(() => {
        if (view === 'messages-chat' && selectedPeerId) {
            return {
                title: selectedPeerName ?? 'Chat',
                showBack: true,
                onBack: handleBack,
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
            rightContent: (
                <HeaderPill>
                    <PillButton icon={Plus} onClick={() => panelRef.current?.openNew()} label="New" />
                    <PillButton icon={X} onClick={handleClose} label="Close" />
                </HeaderPill>
            ),
        }
    }, [view, selectedPeerId, selectedGroupId, selectedPeerName, selectedPeerIsOutside, handleBack, handleClose, callActions])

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
                actions={view === 'messages' ? <PillButton icon={Settings} onClick={openSettings} label="Messaging settings" /> : undefined}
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
