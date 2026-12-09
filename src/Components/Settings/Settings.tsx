import { useState, useCallback, useEffect, useMemo } from 'react';
import { Palette, Shield, Lock, MessageSquare, Bell, Stethoscope, Scale, X, Building2, Radio, LayoutDashboard, HardDrive } from 'lucide-react';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer';
import { useIsMobile } from '../../Hooks/useIsMobile';
import { ChildClinicRosterCard } from './Supervisor/ChildClinicRosterSheet';
import { createPaneHostStore, PaneHostContext, HostedPaneCard, type PaneHost } from '@/Components/primitives/paneHost';
import { resizeImage } from '../../Hooks/useProfileAvatar';
import { useAvatar } from '../../Utilities/AvatarContext';
import { useUserProfile } from '../../Hooks/useUserProfile';
import { useSwipeBack } from '../../Hooks/useSwipeBack';
import { ReleaseNotesPanel } from './ReleaseNotesPanel';
import { PinSetupPanel } from './PinSetupPanel';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';
import { FeedbackPanel } from './FeedbackPanel';
import { PrivacyPolicyPanel } from './PrivacyPolicyPanel';
import { NoteContentPanel } from './NoteContentPanel';
import { OverviewWidgetsPanel } from './OverviewWidgetsPanel';
import { PlanPanel } from './PlanPanel';
import { HeaderSlotAdd, HeaderSlotContext, HeaderSlotFab, HeaderSlotMenu, HeaderSlotOutlet, useHeaderSlotStore } from './panelHeaderSlot';
import { TextTemplatesPanel } from './TextTemplatesPanel';
import { ProviderTemplatesPanel } from './ProviderTemplatesPanel';
import { ProfilePage } from './ProfilePage';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../Hooks/useAuth';
import { useAuthStore } from '../../stores/useAuthStore';
import { clearServiceWorkerCaches } from '../../lib/cacheService';
import { deleteOwnAccount } from '../../lib/authService';
import { PANEL, PANEL_TARGET, SETTINGS_DESTINATIONS, settingsRowText, type PanelId, type SettingsItem, type SettingsPanelTarget } from './SettingsTypes';
import { useSettingsSearchResults } from '@/Hooks/search/useSettingsSearchResults';
import { SearchResults } from '@/Components/SearchResults';
import { useBetaFlag } from '../../lib/betaFeatures';
import { MainSettingsPanel } from './MainSettingsPanel';
import { SettingsRail } from './SettingsRail';
import { AvatarPickerPanel } from './AvatarPickerPanel';
import { PanelFade } from '@/Components/primitives/PanelFade';
import { PaneCard, PaneSlot } from '@/Components/primitives/PaneCard';
import type { CardMorphHost } from '@/Components/primitives/OverlayStack';
import { useHeldWhileOpen } from '../../Hooks/useHeldWhileOpen';
import { useScopedSupervisingClinic } from '../../Hooks/useScopedSupervisingClinic';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { ClinicPanel } from './ClinicPanel';
import { LoRaPanel } from './LoRaPanel';
import { ThemePickerPanel } from './ThemePickerPanel';
import { StoragePanel } from './StoragePanel';
import { FeatureVotesPanel } from './FeatureVotesPanel';
import { useFeatureVotesStore, selectHasUnvotedActiveCycle } from '../../stores/useFeatureVotesStore';
import { useTheme } from '../../Utilities/ThemeContext';
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel';


const WIDE_PANELS = new Set<string>([
    'clinic', 'pin-setup', 'storage',
    'overview-widgets', 'theme-picker', 'avatar-picker', 'release-notes', 'note-content',
]);

interface SettingsDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    initialPanel?: SettingsPanelTarget;
}

type DetailView =
    | { kind: 'none' }
    | { kind: 'child-cluster'; id: string; name: string }
    | { kind: 'app-content'; panel: 'plan-settings' | 'text-templates' | 'provider-templates' };

const CLOSED_PANE = { isOpen: false, title: '', onClose: () => {}, children: null };

type AppContentPanel = Extract<DetailView, { kind: 'app-content' }>['panel'];

const APP_CONTENT_TITLES: Record<AppContentPanel, string> = {
    'plan-settings': 'Plan',
    'text-templates': 'Text Templates',
    'provider-templates': 'Provider Templates',
};

const isAppContentPanel = (p: string): p is AppContentPanel => p in APP_CONTENT_TITLES;

export const Settings = ({
    isVisible,
    onClose,
    initialPanel,
}: SettingsDrawerProps) => {
    useScopedSupervisingClinic();
    const { setAvatar, setCustomImage } = useAvatar();
    const { themeName } = useTheme();
    const isMobile = useIsMobile();
    const [activePanel, setActivePanel] = useState<'main' | 'release-notes' | 'avatar-picker' | 'user-profile' | 'pin-setup' | 'notification-settings' | 'feedback' | 'note-content' | 'privacy-policy' | 'clinic' | 'lora' | 'plan-settings' | 'text-templates' | 'provider-templates' | 'overview-widgets' | 'theme-picker' | 'storage' | 'feature-votes'>('main');
    const [detailView, setDetailView] = useState<DetailView>({ kind: 'none' });
    const detailOpen = detailView.kind !== 'none';
    const shownDetail = useHeldWhileOpen(detailOpen, detailView);
    const closeDetail = useCallback(() => setDetailView({ kind: 'none' }), []);
    const [morphEl, setMorphEl] = useState<HTMLDivElement | null>(null);
    const [morphActive, setMorphActive] = useState(false);
    const cardHost = useMemo<CardMorphHost>(() => ({ el: morphEl, onActiveChange: setMorphActive }), [morphEl]);
    const [clinicPaneStore] = useState(createPaneHostStore);
    const contentHeaderSlot = useHeaderSlotStore();
    const clinicPaneHost = useMemo<PaneHost>(() => ({
        store: clinicPaneStore,
        onActiveChange: (active) => { if (active) setDetailView({ kind: 'none' }); },
    }), [clinicPaneStore]);
    const { profile, updateProfile } = useUserProfile();
    const [navDirection, setNavDirection] = useState<'forward' | 'back'>('forward');
    const [channelSubscribed, setChannelSubscribed] = useState(false);
    const { user, signOut, isAuthenticated, isDevRole, isSupervisorRole, clinicId, surrogateClinicIds, supervisingClinicId, setSupervisingClinic } = useAuth();
    const activeClinicId = supervisingClinicId ?? clinicId;
    const clusterDirectory = useClusterDirectoryVersion();
    const clusterOptions = useMemo(() => {
        if (!isSupervisorRole || !clinicId) return [] as { id: string; name: string }[];
        const loans = profile.surrogateClinics ?? [];
        return [
            { id: clinicId, name: clusterLabel(clinicId, profile.clinicName) || 'My Cluster' },
            ...surrogateClinicIds.map((id) => ({
                id,
                name: clusterLabel(id, loans.find((c) => c.id === id)?.name) || 'Surrogate',
            })),
        ];
    }, [isSupervisorRole, clinicId, surrogateClinicIds, profile.clinicName, profile.surrogateClinics, clusterDirectory]);
    const whisperNetVisible = useBetaFlag('whisperNet');
    const hasUnvotedCycle = useFeatureVotesStore(selectHasUnvotedActiveCycle);
    const [clinicAddingMember, setClinicAddingMember] = useState(false);
    const [railQuery, setRailQuery] = useState('');

    const isSupabaseConnected = isVisible && channelSubscribed;

    useEffect(() => {
        if (!isVisible) return;

        const channel = supabase.channel('device-status-ping');

        channel.subscribe((status) => {
            setChannelSubscribed(status === 'SUBSCRIBED');
        });

        return () => {
            setChannelSubscribed(false);
            supabase.removeChannel(channel);
        };
    }, [isVisible]);

    const homePanel = isMobile ? 'main' as const
        : isAuthenticated ? 'user-profile' as const
        : 'theme-picker' as const;


    const [prevVisible, setPrevVisible] = useState(false);
    if (prevVisible !== isVisible) {
        setPrevVisible(isVisible);
        if (isVisible) {
            setActivePanel(!initialPanel || initialPanel === 'main' ? homePanel : initialPanel);
            setNavDirection('forward');
        }
    }

    const [prevClinicId, setPrevClinicId] = useState(clinicId);
    if (prevClinicId !== clinicId) {
        setPrevClinicId(clinicId);
        setDetailView({ kind: 'none' });
    }

    if (!isMobile && isAppContentPanel(activePanel)) {
        setDetailView({ kind: 'app-content', panel: activePanel });
        setActivePanel('note-content');
    }

    const navigateCenter = useCallback((target: typeof activePanel) => {
        setActivePanel(target);
        setDetailView({ kind: 'none' });
        setClinicAddingMember(false);
    }, []);

    const searchResults = useSettingsSearchResults(railQuery);
    const openSearchHit = useCallback((panel: string | undefined) => {
        const dest = SETTINGS_DESTINATIONS.find((d) => d.panel === panel);
        if (!dest) return;
        setRailQuery('');
        navigateCenter(dest.panel);
    }, [navigateCenter]);

const handleItemClick = useCallback((id: PanelId, closeDrawer: () => void) => {
        if (id === PANEL.CLOSE) { closeDrawer(); return; }
        if (id === PANEL.BACK_TO_MAIN) {
            if (isMobile) { setNavDirection('back'); setActivePanel('main'); }
            else navigateCenter(homePanel);
            return;
        }

        const target = PANEL_TARGET[id];
        if (target) {
            if (isMobile) {
                setNavDirection('forward');
                setActivePanel(target as typeof activePanel);
            } else {
                navigateCenter(target as typeof activePanel);
            }
        }
    }, [isMobile, navigateCenter, homePanel]);

    const buildSettingsOptions = useCallback((closeDrawer: () => void): SettingsItem[] => {
        const opt = (id: PanelId, icon: React.ReactNode, overrides?: Partial<Extract<SettingsItem, { type: 'option' }>>): Extract<SettingsItem, { type: 'option' }> => ({
            type: 'option',
            icon,
            ...settingsRowText(id),
            action: () => handleItemClick(id, closeDrawer),
            color: 'text-tertiary',
            id,
            ...overrides,
        });

        const items: SettingsItem[] = [];

        if (isAuthenticated && clinicId && (isSupervisorRole || isDevRole)) {
            items.push({ type: 'header', label: 'Clusters' });
            if (clusterOptions.length > 1) {
                items.push(...clusterOptions.map((c) =>
                    opt(PANEL.CLINIC, <Building2 size={20} />,
                        {
                            label: c.name,
                            subtitle: c.id === clinicId ? 'Manage cluster and personnel' : 'Loaned cluster',
                            key: `clinic-${c.id}`,
                            activeWhen: activeClinicId === c.id,
                            action: () => { setSupervisingClinic(c.id); handleItemClick(PANEL.CLINIC, closeDrawer); },
                        }),
                ));
            } else {
                items.push(opt(PANEL.CLINIC, <Building2 size={20} />, { label: clusterLabel(clinicId, profile.clinicName) || 'My Cluster' }));
            }
        }

        items.push(
            { type: 'header', label: 'Preferences' },
            opt(PANEL.TOGGLE_THEME, <Palette size={20} />, { subtitle: themeName.charAt(0).toUpperCase() + themeName.slice(1) }),
        );
        if (isAuthenticated) {
            items.push(
                opt(PANEL.NOTE_CONTENT, <Stethoscope size={20} />),
                opt(PANEL.OVERVIEW_WIDGETS, <LayoutDashboard size={20} />),
                opt(PANEL.PIN_SETUP, <Lock size={20} />),
                opt(PANEL.NOTIFICATION_SETTINGS, <Bell size={20} />),
            );
        }

        items.push({ type: 'header', label: 'About' });
        if (isAuthenticated) {
            items.push(
                opt(PANEL.RELEASE_NOTES, <Shield size={20} />, hasUnvotedCycle ? { dot: true } : undefined),
            );
        }
        items.push(
            opt(PANEL.FEEDBACK, <MessageSquare size={20} />),
            opt(PANEL.PRIVACY_POLICY, <Scale size={20} />),
        );

        if (isAuthenticated) {
            items.push(
                { type: 'header', label: 'Utilities' },
                opt(PANEL.STORAGE, <HardDrive size={20} />),
                ...(whisperNetVisible ? [opt(PANEL.LORA, <Radio size={20} />)] : []),
            );
        }

        return items;
    }, [themeName, handleItemClick, isDevRole, isAuthenticated, isSupervisorRole, clinicId, profile.clinicName, clusterOptions, clusterDirectory, activeClinicId, setSupervisingClinic, updateProfile, hasUnvotedCycle, whisperNetVisible]);

    const swipeHandlers = useSwipeBack(
        useMemo(() => {
            if (activePanel === 'main') return undefined;
            if (activePanel === 'clinic') {
                return () => { setNavDirection('back'); setClinicAddingMember(false); setActivePanel('main'); };
            }
            if (activePanel === 'note-content') {
                return () => { setNavDirection('back'); setActivePanel('main'); };
            }
            if (activePanel === 'overview-widgets') {
                return () => { setNavDirection('back'); setActivePanel('main'); };
            }
            if (activePanel === 'plan-settings') {
                return () => { setNavDirection('back'); setActivePanel('note-content'); };
            }
            if (activePanel === 'text-templates') {
                return () => { setNavDirection('back'); setActivePanel('note-content'); };
            }
            if (activePanel === 'provider-templates') {
                return () => { setNavDirection('back'); setActivePanel('note-content'); };
            }
            return () => { setNavDirection('back'); setActivePanel('main'); };
        }, [activePanel]),
        activePanel !== 'main',
    );

    const handleClose = useCallback(() => {
        setActivePanel('main');
        setNavDirection('forward');
        setDetailView({ kind: 'none' });
        setClinicAddingMember(false);
        onClose();
    }, [onClose]);

    const backTo = useCallback((target: typeof activePanel = 'main') => ({
        showBack: isMobile as boolean,
        onBack: () => { setNavDirection('back'); setActivePanel(target); },
    }), [isMobile]);

    const headerConfig = useMemo(() => {
        switch (activePanel) {
            case 'main':
                return {
                    title: 'Settings',
                    rightContent: (
                        <HeaderPill>
                            <PillButton icon={X} onClick={handleClose} label="Close" />
                        </HeaderPill>
                    ),
                    hideDefaultClose: true,
                };
            case 'release-notes':       return { title: 'Release Notes', ...backTo() };
            case 'feature-votes':       return { title: 'Feature Votes', ...backTo() };
            case 'avatar-picker':       return { title: 'Choose Avatar', ...backTo() };
            case 'user-profile':        return { title: 'Profile', ...backTo() };
            case 'lora':                return { title: 'WhisperNet', ...backTo() };
            case 'pin-setup':           return { title: 'Security', ...backTo() };
            case 'notification-settings': return { title: 'Notifications', ...backTo() };
            case 'feedback':            return { title: 'Feedback', ...backTo() };
            case 'privacy-policy':      return { title: 'Privacy Policy', ...backTo() };
            case 'note-content':            return { title: 'App Content', ...backTo() };
            case 'overview-widgets':        return { title: 'Mission Overview', ...backTo() };
            case 'theme-picker':            return { title: 'Appearance', ...backTo() };
            case 'storage':                 return { title: 'Local Storage', ...backTo() };
            case 'text-templates':
            case 'provider-templates':
            case 'plan-settings': {
                const doAppContentBack = () => { setNavDirection('back'); setActivePanel('note-content'); };
                return {
                    title: APP_CONTENT_TITLES[activePanel],
                    showBack: true as const,
                    onBack: doAppContentBack,
                    rightContent: isMobile ? (
                        <HeaderPill>
                            <HeaderSlotOutlet store={contentHeaderSlot} />
                            <HeaderSlotMenu store={contentHeaderSlot} align="right" />
                            <PillButton icon={X} onClick={handleClose} label="Close" />
                        </HeaderPill>
                    ) : undefined,
                    hideDefaultClose: isMobile,
                };
            }
            case 'clinic': {
                const clinicBackTo = {
                    showBack: isMobile as boolean,
                    onBack: () => { setNavDirection('back'); setClinicAddingMember(false); setActivePanel('main'); },
                };
                if (isSupervisorRole) {
                    return {
                        title: 'My Cluster',
                        ...clinicBackTo,
                        rightContent: (
                            <HeaderPill>
                                <PillButton icon={X} onClick={handleClose} label="Close" />
                            </HeaderPill>
                        ),
                        hideDefaultClose: true,
                    };
                }
                return { title: 'My Cluster', ...clinicBackTo };
            }

        }
    }, [activePanel, backTo, handleClose, isSupervisorRole, isMobile, contentHeaderSlot]);

    const drawerHeader = useMemo(
        () => (isMobile || !headerConfig
            ? headerConfig
            : {
                ...headerConfig,
                title: 'Settings',
                search: {
                    value: railQuery,
                    onChange: setRailQuery,
                    placeholder: 'Search settings',
                    dropdown: (
                        <SearchResults
                            results={searchResults}
                            searchTerm={railQuery}
                            onResultClick={(r) => openSearchHit(r.data?.settingsPanel)}
                        />
                    ),
                },
            }),
        [isMobile, headerConfig, railQuery, searchResults, openSearchHit],
    );

    return (<>
        <BaseDrawer
            desktopPosition="left"
            isVisible={isVisible}
            onClose={handleClose}
            mobilePanel
            searchScope="settings"
            header={drawerHeader}
            scrollDisabled
            glassHeader={isMobile}
        >
            {(handleClose) => {
                const mainPanelProps = {
                    settingsOptions: buildSettingsOptions(handleClose),
                    onItemClick: (id: PanelId) => handleItemClick(id, handleClose),
                    displayName: isAuthenticated
                        ? (profile.lastName
                            ? `${profile.rank ? profile.rank + ' ' : ''}${profile.lastName}${profile.firstName ? ', ' + profile.firstName.charAt(0) + '.' : ''}`
                            : 'Set Up Profile')
                        : 'Guest',
                    displaySub: isAuthenticated
                        ? (profile.credential
                            ? `${profile.credential}${profile.component ? ' \u00b7 ' + profile.component : ''}`
                            : 'Tap to set up')
                        : 'Tap to log out',
                    onAvatarClick: () => {
                        if (!isAuthenticated) {
                            useAuthStore.setState({ isGuest: false });
                            handleClose();
                        } else {
                            handleItemClick(PANEL.AVATAR_PICKER, handleClose);
                        }
                    },
                    onProfileClick: () => {
                        if (!isAuthenticated) {
                            useAuthStore.setState({ isGuest: false });
                            handleClose();
                        } else {
                            handleItemClick(PANEL.USER_PROFILE, handleClose);
                        }
                    },
                    isConnected: isSupabaseConnected,
                };

                const panelMap: Partial<Record<typeof activePanel, React.ReactNode>> = {
                            'main': (
                                <MainSettingsPanel {...mainPanelProps} activeId={!isMobile ? activePanel : undefined} />
                            ),
                            'user-profile': (
                                <ProfilePage
                                    onAvatarClick={() => handleItemClick(PANEL.AVATAR_PICKER, handleClose)}
                                    onSignOut={async () => { await clearServiceWorkerCaches(); await signOut(); handleClose(); }}
                                    onDeleteAccount={async () => {
                                        const result = await deleteOwnAccount();
                                        if (!result.success) return result;
                                        await clearServiceWorkerCaches();
                                        await signOut();
                                        handleClose();
                                        return { success: true };
                                    }}
                                />
                            ),
                            'avatar-picker': (
                                <AvatarPickerPanel
                                    onSelect={(id) => {
                                        if (id === 'custom') {
                                            setAvatar('custom');
                                        } else {
                                            setAvatar(id);
                                        }
                                        setNavDirection('back');
                                        setActivePanel('main');
                                    }}
                                    onUpload={async (file) => {
                                        try {
                                            const dataUrl = await resizeImage(file);
                                            setCustomImage(dataUrl);
                                            setNavDirection('back');
                                            setActivePanel('main');
                                        } catch {
                                        }
                                    }}
                                />
                            ),
                            'release-notes': (
                                <ReleaseNotesPanel
                                    onOpenFeatureVotes={() => { setNavDirection('forward'); setActivePanel('feature-votes'); }}
                                />
                            ),
                            'feature-votes':        <FeatureVotesPanel onOpenFeedback={() => { setNavDirection('forward'); setActivePanel('feedback'); }} />,
                            'feedback':             <FeedbackPanel />,
                            'privacy-policy':       <PrivacyPolicyPanel />,
                            'note-content': (
                                <NoteContentPanel
                                    onNavigate={(panel) => {
                                        if (isMobile) {
                                            setNavDirection('forward');
                                            setActivePanel(panel as typeof activePanel);
                                        } else {
                                            setDetailView({ kind: 'app-content', panel: panel as 'plan-settings' | 'text-templates' | 'provider-templates' });
                                        }
                                    }}
                                    activeSubpage={!isMobile && detailView.kind === 'app-content' ? detailView.panel : undefined}
                                />
                            ),
                            'overview-widgets': <OverviewWidgetsPanel />,
                            'theme-picker':     <ThemePickerPanel />,
                            'storage':          <StoragePanel />,
                            'plan-settings':    <HeaderSlotContext.Provider value={contentHeaderSlot}><PlanPanel /></HeaderSlotContext.Provider>,
                            'provider-templates': <HeaderSlotContext.Provider value={contentHeaderSlot}><ProviderTemplatesPanel /></HeaderSlotContext.Provider>,
                            'text-templates': <HeaderSlotContext.Provider value={contentHeaderSlot}><TextTemplatesPanel /></HeaderSlotContext.Provider>,
                            'notification-settings': <NotificationSettingsPanel />,
                            'lora':                 <LoRaPanel />,
                            'pin-setup':            <PinSetupPanel />,
                            'clinic': (
                                <PaneHostContext.Provider value={isMobile ? null : clinicPaneHost}>
                                <ClinicPanel
                                    addingMember={clinicAddingMember}
                                    onAddingMemberChange={setClinicAddingMember}
                                    onOpenChild={isMobile ? undefined : (child) => { clinicPaneStore.get()?.onClose(); setDetailView({ kind: 'child-cluster', id: child.id, name: child.name }); }}
                                    activeChildId={detailView.kind === 'child-cluster' ? detailView.id : undefined}
                                />
                                </PaneHostContext.Provider>
                            ),
                };

                const paneStyle = { ['--drawer-header-h' as string]: '0px' } as React.CSSProperties;

                const renderDetail = () => {
                    if (shownDetail.kind === 'child-cluster') {
                        return (
                            <ChildClinicRosterCard
                                isOpen={detailOpen}
                                clinicId={shownDetail.id}
                                clinicName={shownDetail.name}
                                currentUserId={user?.id ?? null}
                                onClose={closeDetail}
                            />
                        );
                    }
                    if (shownDetail.kind === 'app-content') {
                        return (<>
                            <PaneCard
                                isOpen={detailOpen}
                                onClose={closeDetail}
                                title={APP_CONTENT_TITLES[shownDetail.panel]}
                                width={420}
                                fill
                                hidden={morphActive}
                                actions={
                                    <>
                                        <HeaderSlotAdd store={contentHeaderSlot} />
                                        <HeaderSlotOutlet store={contentHeaderSlot} />
                                        <HeaderSlotMenu store={contentHeaderSlot} align="right" />
                                    </>
                                }
                            >
                                <HeaderSlotContext.Provider value={contentHeaderSlot}>
                                <div key={shownDetail.panel} className="h-full" style={paneStyle}>
                                    {shownDetail.panel === 'plan-settings' && <PlanPanel cardHost={cardHost} />}
                                    {shownDetail.panel === 'text-templates' && <TextTemplatesPanel cardHost={cardHost} />}
                                    {shownDetail.panel === 'provider-templates' && <ProviderTemplatesPanel cardHost={cardHost} />}
                                </div>
                                </HeaderSlotContext.Provider>
                            </PaneCard>
                            <PaneSlot width={420}>
                                <div ref={setMorphEl} className="flex flex-col min-h-0 max-h-full" />
                            </PaneSlot>
                        </>);
                    }
                    return null;
                };

                return (<>
                    <div className={isMobile ? 'h-full overflow-y-auto overscroll-y-contain' : 'h-full'}>
                        {isMobile ? (
                            <PanelFade
                                motionKey={activePanel}
                                direction={navDirection}
                                swipeHandlers={activePanel !== 'main' ? swipeHandlers : undefined}
                            >
                                {panelMap[activePanel] ?? null}
                            </PanelFade>
                        ) : (
                            <div className="flex h-full">
                                <SettingsRail {...mainPanelProps} activeId={activePanel} />
                                <div className="relative flex-1 min-w-0 flex justify-center bg-themewhite">
                                    <div
                                        className={`w-full flex flex-col overflow-hidden ${WIDE_PANELS.has(activePanel) ? '' : 'max-w-3xl'}`}
                                        style={paneStyle}
                                    >
                                        {panelMap[activePanel === 'main' ? homePanel : activePanel] ?? null}
                                    </div>
                                    {renderDetail()}
                                    <HostedPaneCard store={clinicPaneStore} fallback={CLOSED_PANE} />
                                </div>
                            </div>
                        )}
                    </div>
                    {isMobile && <HeaderSlotFab store={contentHeaderSlot} />}
                </>);
            }}
        </BaseDrawer>
    </>
    );
};
