import { useState, useRef, useCallback, useEffect } from 'react'
import { DRAWER_SLIDE_TRANSITION, DRAWER_TIMING } from './Utilities/constants'
import { drawerShift, useDrawerPushStore } from './stores/useDrawerPushStore'
import './App.css'
import { NavTop } from './Components/NavTop'
import { SideNav } from './Components/SideNav'
import { NavRail } from './Components/NavRail'
import { SearchResults } from './Components/SearchResults'
import { MobileGlobalSearch } from './Components/MobileGlobalSearch'
import { useShellSearchStore } from './stores/useShellSearchStore'
import { ThemeProvider, parseThemeId, useTheme } from './Utilities/ThemeContext'
import { AvatarProvider } from './Utilities/AvatarContext'
import { AlgorithmPage } from './Components/AlgorithmPage'
import type { SearchResultType } from './Types/CatTypes'
import { useSearch } from './Hooks/useSearch'
import { useNavigation } from './Hooks/useNavigation'
import { useBootGate } from './Hooks/useBootGate'
import { useNavigationStore } from './stores/useNavigationStore'
import { useSwipeNavigation } from './Hooks/useSwipeNavigation'
import { panelMotion, PANEL_MS } from './Hooks/useColumnSwipe'
import { useHeldWhileOpen } from './Hooks/useHeldWhileOpen'
import { useDesktopHotkeys } from './Hooks/useDesktopHotkeys'
import { useMenuSlide, menuCardStyle } from './Hooks/useMenuSlide'
import { SHELL_HOST_ID, useTopShellCard } from './stores/useShellStore'
import { menuData } from './Data/CatData'
import { NAV_OPEN_STATE } from './Components/navIcons'
import UpdateNotification from './Components/UpdateNotification'
import PasswordResetOverlay from './Components/PasswordResetOverlay'
import { ColumnA } from './Components/ColumnA'
import { TC3Drawer } from './Components/TC3/TC3Drawer'
import { TrackingBoardDrawer } from './Components/TrackingBoard/TrackingBoardDrawer'
import { TC3WriteNote } from './Components/TC3/TC3WriteNote'
import { useTC3Store } from './stores/useTC3Store'

import { useNoteImport } from './Hooks/useNoteImport'
import type { MedevacRequest } from './Types/MedevacTypes'
import { useBarcodeImport } from './Hooks/useBarcodeImport'
import { ImportResultPopover } from './Components/ImportResultPopover'
import { ImportedNoteDrawer } from './Components/ImportedNoteDrawer'
import { useProfileAvatar } from './Hooks/useProfileAvatar'
import { useProfileRealtime } from './Hooks/useProfileRealtime'
import { useVaultSendDrains } from './Hooks/useVaultSendDrains'
import { usePropertyVault } from './Hooks/usePropertyVault'
import { useAuth } from './Hooks/useAuth'
import { useFeatureGate } from './lib/featureGate'
import { useAuthStore, loadLocalSessionSync } from './stores/useAuthStore'
import { supabase } from './lib/supabase'
import { holdLinkExchange, resolveForeignLink, releaseLinkGate } from './lib/authLinkGate'
import { ForeignLinkSwitchScreen } from './Components/ForeignLinkSwitchScreen'
import { LockGate } from './Components/LockGate'
import { ErrorBoundary } from './Components/ErrorBoundary'
import { DrawerMount } from '@/Components/primitives/DrawerMount'
import { MessagesProvider, useMessagesContext } from './Hooks/MessagesContext'
import { CallProvider } from './Hooks/CallContext'
import { CallOverlay } from './Components/Settings/CallOverlay'
import { OncallCallModal } from './Components/Messages/OncallCallModal'
import { OutsideSessionCallHost } from './Components/Messages/OutsideSessionCallHost'
import { MessageNotificationToast } from './Components/MessageNotificationToast'
import { PushNotificationToast } from './Components/PushNotificationToast'
import { CopiedModal } from '@/Components/primitives/CopiedModal'
import { ErrorToastHost } from './Components/StorageErrorToast'
import { usePushNotifications } from './Hooks/usePushNotifications'
import type { MessageNotification } from './Hooks/useMessageNotifications'

import { MissionBoardPanel } from './Components/MissionBoard/MissionBoardPanel'
import { Settings } from './Components/Settings'
import type { SettingsPanelTarget } from './Components/Settings/SettingsTypes'
import { FeatureVotePrompt } from './Components/FeatureVoting/FeatureVotePrompt'
import { BetweenAssignmentsBanner } from './Components/BetweenAssignmentsBanner'
import { TrainingPanel } from './Components/Training/TrainingPanel'
import { MessagesDrawer } from './Components/MessagesDrawer'
import { PropertyDrawer } from './Components/PropertyDrawer'
import { UserGuideDrawer } from './Components/UserGuide/UserGuideDrawer'
import { AdminDrawer } from './Components/AdminDrawer'
import { ProviderDrawer } from './Components/ProviderDrawer'
import MapOverlayDrawer from './Components/MapOverlay/MapOverlayPanel'
import { CalendarDrawer } from './Components/CalendarDrawer'
import { WriteNotePage } from './Components/WriteNotePage'
import { SymptomInfoDrawer } from './Components/SymptomInfoDrawer'
import { TrainingTaskPane } from './Components/Training/TrainingTaskPane'

// PWA App Shortcut: capture ?view= URL parameter once at module load time
const _initialViewParam = (() => {
  const params = new URLSearchParams(window.location.search)
  const view = params.get('view')
  if (view) {
    window.history.replaceState({}, '', window.location.pathname)
  }
  return view
})()

// Auth-email landing:
void (async () => {
  const params = new URLSearchParams(window.location.search)
  const tokenHash = params.get('token_hash')
  const type = params.get('type')
  if (!tokenHash || (type !== 'recovery' && type !== 'magiclink')) return

  window.history.replaceState({}, '', window.location.pathname)

  const incumbent = loadLocalSessionSync()
  if (!incumbent) {

    void supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    return
  }

  const { data: prior } = await supabase.auth.getSession()
  holdLinkExchange(
    { userId: incumbent.userId, email: incumbent.email },
    prior.session
      ? { access_token: prior.session.access_token, refresh_token: prior.session.refresh_token }
      : null,
  )
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
  const incoming = data?.user
  if (error || !incoming || incoming.id === incumbent.userId) {

    releaseLinkGate()
    return
  }
  resolveForeignLink({ userId: incoming.id, email: incoming.email ?? '', kind: type })
})()


const _postUpdateNav = (() => {
  try {
    const nav = localStorage.getItem('postUpdateNav')
    if (nav) localStorage.removeItem('postUpdateNav')
    return nav
  } catch { return null }
})()

function AppContent() {
  const searchInputRef = useRef<HTMLInputElement>(null!)


  const navigation = useNavigation()
  const search = useSearch()
  const { user, isAuthenticated, isSupervisorRole, isDevRole } = useAuth()
  const kbEnabled = useFeatureGate('knowledgeBase')

  useProfileRealtime(user?.id)
  const avatarState = useProfileAvatar(user?.id)
  useVaultSendDrains()
  usePropertyVault()
  const showTC3Export = useTC3Store((s) => s.showExport)
  const tc3ExportCard = useTC3Store((s) => s.exportCard)
  const closeTC3Export = useTC3Store((s) => s.closeExport)

  const drawerPushOffset = useDrawerPushStore((s) => s.stack.reduce((total, d) => total + drawerShift(d), 0))
  const hasOpenDrawer = useDrawerPushStore((s) => s.stack.length > 0)


  const menuSlide = useMenuSlide({
    enabled: navigation.isMobile,
    isOpen: navigation.isMenuOpen,
    onOpen: useCallback(() => {
      if (!navigation.isMenuOpen) navigation.toggleMenu()
    }, [navigation.isMenuOpen, navigation.toggleMenu]),
    onClose: navigation.closeMenu,
  })

  const [settingsInitialPanel, setSettingsInitialPanel] = useState<SettingsPanelTarget>('main')
  const [initialTrainingTaskId, setInitialTrainingTaskId] = useState<string | null>(null)
  const [trainingTaskPaneId, setTrainingTaskPaneId] = useState<string | null>(null)


  const handleMessagesClose = useCallback(() => {
    navigation.setShowMessagesDrawer(false)
    navigation.clearMessagesConversation()
  }, [navigation.setShowMessagesDrawer, navigation.clearMessagesConversation])

  const handleTrackingBoardClose = useCallback(() => {
    navigation.setShowTrackingBoardDrawer(false)
  }, [navigation.setShowTrackingBoardDrawer])

  const topCard = useTopShellCard()
  const openAction = useNavigationStore(s => Object.keys(NAV_OPEN_STATE).find(a => !!s[NAV_OPEN_STATE[a][0]]) ?? null)
  const shellHeader = navigation.isMobile && topCard
    ? { title: topCard.title || menuData.find(m => m.action === openAction)?.text || '', onClose: topCard.close }
    : null
  const menuProgress = Math.min(menuSlide.position / menuSlide.navWidth, 1)
  const hostCard = menuCardStyle(menuProgress, menuSlide.isDragging)
  const menuShown = menuSlide.position > 0
  const [hostLatched, setHostLatched] = useState(false)
  useEffect(() => {
    if (menuShown) { setHostLatched(true); return }
    const t = window.setTimeout(() => setHostLatched(false), DRAWER_TIMING.TRANSITION + 50)
    return () => window.clearTimeout(t)
  }, [menuShown])

  const importPreview = useNavigationStore(s => s.importPreview)
  const setImportPreview = useNavigationStore(s => s.setImportPreview)
  const { importFromBarcode } = useNoteImport()

  const handleImportDecoded = useCallback(({ payload, encodedText }: { payload: string; encodedText: string }) => {
    try {
      const preview = importFromBarcode(payload)
      preview.encodedText = encodedText
      setImportPreview(preview)
      navigation.setImportExpanded(false)
    } catch {

    }
  }, [importFromBarcode, navigation.setImportExpanded])

  const barcodeImport = useBarcodeImport({ onDecoded: handleImportDecoded })

  const drawerSeq = useNavigationStore((s) => s.drawerSeq)
  const barcodeResetRef = useRef(barcodeImport.reset)
  barcodeResetRef.current = barcodeImport.reset
  useEffect(() => {
    if (!drawerSeq) return
    closeTC3Export()
    setTrainingTaskPaneId(null)
    barcodeResetRef.current()
  }, [drawerSeq, closeTC3Export])

  const handleOpenMedevac = useCallback((req: MedevacRequest) => {
    if (!kbEnabled) return
    setImportPreview(null)
    barcodeImport.reset()
    navigation.setShowKnowledgeBase(true, 'report-9line', null, null, req)
  }, [kbEnabled, barcodeImport, navigation.setShowKnowledgeBase])

  // PWA App Shortcut / Post-update: open the appropriate view on mount
  useEffect(() => {
    if (_postUpdateNav === 'release-notes') {
      setSettingsInitialPanel('release-notes')
      navigation.setShowSettings(true)
    } else if (_initialViewParam === 'import') {
      navigation.toggleImportExpanded()
    } else if (_initialViewParam === 'training') {
      if (kbEnabled) navigation.setShowKnowledgeBase(true, 'training')
    } else if (_initialViewParam === 'kb') {
      if (kbEnabled) navigation.setShowKnowledgeBase(true)
    } else if (_initialViewParam === 'tracking') {

      navigation.setShowTrackingBoardDrawer(true)
    }

  }, [])

  // Closing the import entry 
  const setImportText = barcodeImport.setImportText
  useEffect(() => {
    if (!navigation.isImportExpanded) setImportText('')
  }, [navigation.isImportExpanded, setImportText])


  useEffect(() => {
    if (barcodeImport.stagedImage || barcodeImport.scanRequested) {
      navigation.setImportExpanded(false)
    }
  }, [barcodeImport.stagedImage, barcodeImport.scanRequested, navigation.setImportExpanded])


  const openTrainingTask = useCallback((taskId: string) => {
    if (!kbEnabled) return
    setInitialTrainingTaskId(taskId)
    navigation.setShowKnowledgeBase(true, 'training-detail')
  }, [kbEnabled, navigation.setShowKnowledgeBase])

  const resetSettingsPanel = useCallback(() => {
    setSettingsInitialPanel('main')
  }, [])

  // Cross-drawer deep-link: dispatch a window event with `{ panel }` to open Settings at a panel
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ panel?: SettingsPanelTarget }>).detail
      if (!detail?.panel) return
      setSettingsInitialPanel(detail.panel)
      navigation.setShowSettings(true)
    }
    window.addEventListener('beacon:open-settings', handler)
    return () => window.removeEventListener('beacon:open-settings', handler)
  }, [navigation.setShowSettings])

  const handleKnowledgeBaseClick = useCallback(() => {
    if (!kbEnabled) return
    setInitialTrainingTaskId(null)
    navigation.setShowKnowledgeBase(true)
  }, [kbEnabled, navigation.setShowKnowledgeBase])

  const handleMessagesClick = useCallback(() => {
    navigation.clearMessagesConversation()
    navigation.setShowMessagesDrawer(true)
  }, [navigation.setShowMessagesDrawer, navigation.clearMessagesConversation])

  const handlePropertyClick = useCallback(() => {
    navigation.setShowPropertyDrawer(true)
  }, [navigation.setShowPropertyDrawer])


  const handleMapOverlayClick = useCallback(() => {
    navigation.setShowMapOverlayDrawer(true)
  }, [navigation.setShowMapOverlayDrawer])

  const handleCalendarClick = useCallback(() => {
    navigation.setShowCalendarDrawer(true)
  }, [navigation.setShowCalendarDrawer])

  const handleAdminClick = useCallback(() => {
    navigation.setShowAdminDrawer(true)
  }, [navigation.setShowAdminDrawer])

  const handleMenuItemClick = useCallback((action: string) => {
    switch (action) {
      case 'import':
        navigation.toggleImportExpanded()
        break
      case 'knowledgebase':
        handleKnowledgeBaseClick()
        break
      case 'messages':
        handleMessagesClick()
        break
      case 'property':
        handlePropertyClick()
        break
      case 'provider':
        navigation.setShowProviderDrawer(true)
        break
      case 'admin':
        handleAdminClick()
        break
case 'mapOverlay':
        handleMapOverlayClick()
        break
      case 'tc3':
        navigation.setShowTC3Drawer(true)
        break
      case 'trackingBoard':
        navigation.setShowTrackingBoardDrawer(true)
        break
      case 'calendar':
        handleCalendarClick()
        break
      case 'settings':
        navigation.setShowSettings(true)
        break
      case 'userGuide':
        navigation.setShowUserGuideDrawer(true)
        break
      case 'settings-profile':
        setSettingsInitialPanel('user-profile')
        navigation.setShowSettings(true)
        break
      case 'settings-feedback':
        setSettingsInitialPanel('feedback')
        navigation.setShowSettings(true)
        break
    }
  }, [navigation.isMobile, navigation.toggleImportExpanded, navigation.setShowSettings, navigation.setShowUserGuideDrawer, navigation.setShowTC3Drawer, navigation.setShowTrackingBoardDrawer, handleKnowledgeBaseClick, handleMessagesClick, handlePropertyClick, handleMapOverlayClick, handleCalendarClick, handleAdminClick])


  useDesktopHotkeys({
    isMobile: navigation.isMobile,
    isAuthenticated,
    isSupervisorRole,
    isDevRole,
    dispatch: handleMenuItemClick,
  })


  const handleNotificationTap = useCallback((n: MessageNotification) => {
    if (n.isGroup && n.groupId) {
      navigation.openMessagesConversation(null, n.groupId, n.groupName ?? 'Group')
    } else {
      navigation.openMessagesConversation(n.peerId, null, n.senderName ?? null)
    }
  }, [navigation.openMessagesConversation])


  const columnBRef = useRef<HTMLDivElement>(null)
  const swipe = useSwipeNavigation({
    followRef: columnBRef,
    enabled: navigation.isMobile && !search.searchInput && !navigation.isWriteNoteVisible,
    viewDepth: navigation.isMobileColumnB ? 1 : 0,
    onSwipeBack: useCallback(() => {
      navigation.handleBackClick()
    }, [navigation]),
  })


  useEffect(() => {
    if (!search.searchInput.trim() && navigation.isSearchExpanded) {
      navigation.setSearchExpanded(false)
    }
  }, [search.searchInput, navigation.isSearchExpanded, navigation.setSearchExpanded])

  const handleNavigationClick = useCallback((result: SearchResultType) => {
    // Intercept training items — split by guidelineType
    if (result.type === 'training' && result.data?.guidelineType) {
      if (!kbEnabled) { search.clearSearch(); return }

      const openTrainingPane = (taskId: string) => {
        setTrainingTaskPaneId(taskId)
      }

      const openTrainingForTask = (taskId: string) => {
        if (result.data?.categoryRef && result.data?.symptomRef) {

          const s = useNavigationStore.getState()
          const alreadyViewing =
            s.viewState === 'questions' &&
            s.selectedCategory?.id === result.data.categoryId &&
            s.selectedSymptom?.id === result.data.symptomId

          if (alreadyViewing) {
            openTrainingPane(taskId)
          } else {
            navigation.handleNavigation({
              type: 'CC',
              id: result.data.symptomId!,
              icon: result.data.symptomRef.icon,
              text: result.data.symptomRef.text,
              data: {
                categoryId: result.data.categoryId,
                symptomId: result.data.symptomId,
                categoryRef: result.data.categoryRef,
                symptomRef: result.data.symptomRef
              }
            })

            requestAnimationFrame(() => openTrainingPane(taskId))
          }
        } else {
          openTrainingTask(taskId)
        }
      }

      if (result.data.guidelineType === 'stp-task') {
        const taskId = result.data.taskId
        if (taskId) openTrainingForTask(taskId)
        search.clearSearch()
        return
      }

      if (result.data.guidelineType === 'stp' || result.data.guidelineType === 'medcom') {
        const taskId = result.icon
        if (taskId) {
          import('./Data/TrainingData').then(({ getTaskData }) => {
            if (getTaskData(taskId)) openTrainingForTask(taskId)
          })
        }
        search.clearSearch()
        return
      }
    }


    if (result.type === 'chat-contact' || result.type === 'chat-group' || result.type === 'chat-message') {
      navigation.openMessagesConversation(
        result.data?.peerId ?? null,
        result.data?.groupId ?? null,
        result.data?.peerName ?? null,
      )
      search.clearSearch()
      return
    }

    // Calendar event → open calendar drawer scoped to that event
    if (result.type === 'calendar-event' && result.data?.eventId) {
      navigation.openCalendarEvent(result.data.eventId)
      search.clearSearch()
      return
    }

    // Map overlay / feature → open the overlay drawer
    if ((result.type === 'map-overlay' || result.type === 'map-feature') && result.data?.overlayId) {
      navigation.setShowMapOverlayDrawer(true, result.data.overlayId, result.data.featureId ?? null)
      search.clearSearch()
      return
    }

    // Property item → open the property drawer deep-linked to that item
    if (result.type === 'property-item' && result.data?.itemId) {
      navigation.setShowPropertyDrawer(true, result.data.itemId)
      search.clearSearch()
      return
    }

    // Property zone → open the property drawer and pan the canvas to the zone
    if (result.type === 'property-zone' && result.data?.zoneId) {
      navigation.openPropertyZone(result.data.zoneId)
      search.clearSearch()
      return
    }

    // DA 2062 hand receipt → open the property drawer to the Custody tab
    if (result.type === 'da2062') {
      navigation.openPropertyCustody()
      search.clearSearch()
      return
    }

    const nav = useNavigationStore.getState()
    if (result.type === 'tracking-entry' && result.data?.trackingEntryId) {
      nav.openTrackingEntry(result.data.trackingEntryId)
      search.clearSearch()
      return
    }
    if (result.type === 'call') {
      nav.openMessagesLens('calls')
      search.clearSearch()
      return
    }
    if (result.type === 'roster-member' && result.data?.memberId) {
      if (kbEnabled) nav.openTrainingMember(result.data.memberId)
      search.clearSearch()
      return
    }
    if ((result.type === 'admin-user' || result.type === 'admin-clinic' || result.type === 'admin-location') && result.data?.adminId) {
      const kind = result.type === 'admin-user' ? 'user' : result.type === 'admin-clinic' ? 'clinic' : 'location'
      nav.openAdminTarget({ kind, id: result.data.adminId })
      search.clearSearch()
      return
    }
    if (result.type === 'map-place' && result.data?.mapPlace) {
      nav.openMapPlace(result.data.mapPlace)
      search.clearSearch()
      return
    }
    if (result.type === 'kb-entry' && result.data?.kbView) {
      if (kbEnabled) nav.openKnowledgeBaseTarget(result.data.kbView, result.data.kbTargetId ?? null)
      search.clearSearch()
      return
    }
    if (result.type === 'guide-section' && result.data?.guideSectionId) {
      nav.setShowUserGuideDrawer(true, result.data.guideSectionId)
      search.clearSearch()
      return
    }
    if (result.type === 'settings-item' && result.data?.settingsPanel) {
      setSettingsInitialPanel(result.data.settingsPanel as SettingsPanelTarget)
      navigation.setShowSettings(true)
      search.clearSearch()
      return
    }

    // Screener / calculator → open KB to the right view
    if (result.type === 'screener' && result.data?.kbCategoryId) {
      if (kbEnabled) navigation.setShowKnowledgeBase(true, 'screener', null, result.data.kbCategoryId)
      search.clearSearch()
      return
    }
    if (result.type === 'calculator' && result.data?.kbCategoryId) {
      if (kbEnabled) navigation.setShowKnowledgeBase(true, 'calculator', null, result.data.kbCategoryId)
      search.clearSearch()
      return
    }

    // Navigation state change drives the grid column transition and Column A carousel
    navigation.handleNavigation(result)
    search.clearSearch()
  }, [kbEnabled, navigation.handleNavigation, search.clearSearch, openTrainingTask, navigation.setShowKnowledgeBase, navigation.openMessagesConversation, navigation.openCalendarEvent, navigation.setShowMapOverlayDrawer, navigation.setShowPropertyDrawer, navigation.openPropertyZone, navigation.openPropertyCustody])

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const closeMobileSearch = useCallback(() => {
    setMobileSearchOpen(false)
    useShellSearchStore.getState().takeover?.onClose?.()
    search.clearSearch()
  }, [search.clearSearch])
  useEffect(() => {
    useShellSearchStore.getState().setDismiss(closeMobileSearch)
    return () => useShellSearchStore.getState().setDismiss(null)
  }, [closeMobileSearch])
  const handleMobileSearchPick = useCallback((result: SearchResultType) => {
    setMobileSearchOpen(false)
    handleNavigationClick(result)
  }, [handleNavigationClick])

  const clearSearchAndCollapse = useCallback(() => {
    search.clearSearch()
    if (navigation.isSearchExpanded) {
      navigation.setSearchExpanded(false)
    }
  }, [search, navigation])

  const handleBackClick = () => {
    if (search.searchInput) {
      clearSearchAndCollapse()
      return
    }

    // State change drives grid column transition and Column A carousel
    navigation.handleBackClick()
  }

  const handleSearchChange = (value: string) => {
    if (value.trim() !== "") {
      navigation.setImportExpanded(false)
    }
    search.handleSearchChange(value)
  }

  // Title: empty when searching, otherwise from navigation
  const title = search.searchInput ? "" : navigation.dynamicTitle

  const showAlgorithm = !!(navigation.selectedSymptom && navigation.showQuestionCard)
  const algorithmSymptom = useHeldWhileOpen(showAlgorithm, navigation.selectedSymptom)
  const [algorithmExiting, setAlgorithmExiting] = useState(false)
  useEffect(() => {
    if (showAlgorithm || !navigation.isMobile) { setAlgorithmExiting(false); return }
    setAlgorithmExiting(true)
    const t = window.setTimeout(() => setAlgorithmExiting(false), PANEL_MS)
    return () => window.clearTimeout(t)
  }, [showAlgorithm, navigation.isMobile])
  const renderAlgorithm = !!algorithmSymptom && (showAlgorithm || algorithmExiting)

  const desktopContentKey = renderAlgorithm ? `algo-${algorithmSymptom!.icon}` : 'empty'
  const mobileColumn = (i: number) => navigation.isMobile
    ? { ...panelMotion(i, navigation.isMobileColumnB ? 1 : 0), className: 'absolute inset-0 overflow-hidden motion-reduce:!transition-none' }
    : { className: 'h-full overflow-hidden', style: { minWidth: 0 } }

  return (
    <AvatarProvider value={avatarState}>
    <MessagesProvider>
    <CallProvider>
    <div className='h-screen bg-themewhite md:bg-themewhite2 md:p-2.5 flex overflow-hidden'>
      {!navigation.isMobile && (
        <NavRail
          expanded={navigation.isMenuOpen}
          onExpand={navigation.toggleMenu}
          onClose={navigation.closeMenu}
          onMenuItemClick={handleMenuItemClick}
        />
      )}
      <div id="app-drawer-root" className="w-full min-w-0 h-full bg-themewhite2 md:rounded-lg md:border md:border-[rgba(0,0,0,0.04)] overflow-hidden relative md:bg-themewhite">

        <div
          className="flex h-full"
          inert={hasOpenDrawer}
          style={{
            width: navigation.isMobile ? `calc(100% + ${menuSlide.navWidth}px)` : '100%',
            transform: navigation.isMobile
              ? `translateX(${menuSlide.position - menuSlide.navWidth}px)`
              : `translateX(calc(${drawerPushOffset} * 100%))`,
            transition: menuSlide.isDragging ? 'none' : DRAWER_SLIDE_TRANSITION,
            willChange: menuSlide.isDragging ? 'transform' : 'auto',
          }}
        >
          {navigation.isMobile && (
            <div
              className="h-full shrink-0"
              style={{ width: menuSlide.navWidth }}
              inert={!navigation.isMenuOpen}
            >
              <SideNav
                onClose={navigation.closeMenu}
                onMenuItemClick={handleMenuItemClick}
              />
            </div>
          )}
          {/* Content — takes full viewport width */}
          <div
            className={`flex flex-col h-full flex-1 min-w-0 relative ${navigation.isMobile ? (topCard ? 'bg-themewhite2' : 'bg-themewhite') : ''}`}
            style={navigation.isMobile ? { ...menuSlide.cardStyle, transition: `${menuSlide.cardStyle.transition}, background-color 450ms cubic-bezier(.22,1,.36,1)` } : undefined}
          >
          {/* Navbar - overlaps content on mobile for blur effect, extends into safe area on iOS */}
          <div className={`${navigation.isMobile
            ? 'absolute top-0 left-0 right-0 z-30 pt-[var(--sat)] backdrop-blur-xs bg-themewhite/10 overflow-hidden h-[calc(var(--sat,0px)+var(--nav-h,4rem))]'
            : 'relative z-30 h-13.75'
            } w-full rounded-t-md flex justify-end`}>
            <NavTop
              search={{
                searchInput: search.searchInput,
                onSearchChange: handleSearchChange,
                onSearchFocus: navigation.expandSearchOnMobile,
                onSearchClear: () => search.clearSearch(),
                onSearchCollapse: () => navigation.setSearchExpanded(false),
                searchInputRef: searchInputRef,
                isSearchExpanded: navigation.isSearchExpanded,
                onSearchExpandToggle: navigation.toggleSearchExpanded,
              }}
              import={{
                isImportExpanded: navigation.isImportExpanded,
                onImportExpandToggle: navigation.toggleImportExpanded,
              }}
              actions={{
                onBackClick: handleBackClick,
                onMenuClick: navigation.toggleMenu,
                onInfoClick: navigation.toggleSymptomInfo,
                onMessagesClick: handleMessagesClick,
                onSearchClick: navigation.isMobile ? () => setMobileSearchOpen(true) : undefined,
                onSearchClose: closeMobileSearch,
              }}
              ui={{
                showBack: !shellHeader && navigation.shouldShowBackButton(!!search.searchInput.trim()),
                showMenu: navigation.shouldShowMenuButton(!!search.searchInput.trim()),
                dynamicTitle: title,
                isMobile: navigation.isMobile,
                isAlgorithmView: navigation.showQuestionCard,
                rightSlot: undefined,
                shell: shellHeader,
                mobileSearchOpen: navigation.isMobile && mobileSearchOpen,
                searchDropdown: navigation.isMobile ? undefined : (
                  <SearchResults
                    results={search.searchResults}
                    searchTerm={search.searchInput}
                    onResultClick={handleNavigationClick}
                    isSearching={search.isSearching}
                  />
                ),
              }}
            />
          </div>

          {/* Content area — ADTMC 2-column grid (TC3 now lives in its own drawer) */}
          <div className="md:flex-1 h-full overflow-hidden absolute inset-0 md:relative md:inset-auto md:mt-2 md:mx-2">
            <div
              className={navigation.isMobile ? 'h-full relative' : 'h-full grid gap-1 grid-cols-[min(45%,560px)_minmax(0,1fr)] @container'}
              {...(navigation.isMobile ? swipe.touchHandlers : {})}
            >
              {/* Column A: ADTMC navigation */}
              <div {...mobileColumn(0)}>
                <ColumnA
                  onNavigate={handleNavigationClick}
                  onEdgeDrag={navigation.isMobile ? menuSlide.onEdgeDrag : undefined}
                  onEdgeDragEnd={navigation.isMobile ? menuSlide.onEdgeDragEnd : undefined}
                />
              </div>

              {/* Column B: Content — algorithm, search, or empty */}
              <div ref={columnBRef} {...mobileColumn(1)}>
                <div key={desktopContentKey} className={`h-full md:pt-3 ${navigation.isMobile ? '' : 'animate-desktopContentIn'}`}>
                  {renderAlgorithm ? (
                    <div className="h-full overflow-hidden">
                      <ErrorBoundary>
                      <AlgorithmPage
                        key={`algo-${algorithmSymptom!.icon}`}
                        heldSymptom={algorithmSymptom}
                      />
                      </ErrorBoundary>
                    </div>
                  ) : (
                    <div className="h-full px-3">
                      <MissionBoardPanel standalone />
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>

          {/* Menu close target — tap/drag the revealed card to close. */}
          {navigation.isMobile && <div
            className="absolute inset-0 z-40"
            style={{
              pointerEvents: navigation.isMenuOpen ? 'auto' : 'none',
              touchAction: navigation.isMenuOpen ? 'none' : 'auto',
            }}
            {...menuSlide.closeHandlers}
          />}

          </div>
        </div>

        {navigation.isMobile && (
          <div
            id={SHELL_HOST_ID}
            className={`absolute inset-0 z-[35] pointer-events-none ${menuShown ? '[&_*]:!pointer-events-none' : ''}`}
            style={menuShown || hostLatched || menuSlide.isDragging ? {
              transform: `translateX(${menuSlide.position}px) ${hostCard.transform ?? ''}`,
              transformOrigin: 'left center',
              transition: menuSlide.isDragging ? 'none' : `${DRAWER_SLIDE_TRANSITION}, ${hostCard.transition}`,
            } : undefined}
          />
        )}

        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showMessagesDrawer}>
          <MessagesDrawer
            isVisible={navigation.showMessagesDrawer}
            onClose={handleMessagesClose}
            initialPeerId={navigation.messagesInitialPeerId}
            initialGroupId={navigation.messagesInitialGroupId}
            initialPeerName={navigation.messagesInitialPeerName}
            initialMessageId={navigation.messagesInitialMessageId}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showTrackingBoardDrawer}>
          <TrackingBoardDrawer
            isVisible={navigation.showTrackingBoardDrawer}
            onClose={handleTrackingBoardClose}
          />
        </DrawerMount>
        </ErrorBoundary>

        {navigation.isMobile && (
          <MobileGlobalSearch
            isOpen={mobileSearchOpen}
            value={search.searchInput}
            onClose={closeMobileSearch}
            results={search.searchResults}
            isSearching={search.isSearching}
            onResultClick={handleMobileSearchPick}
          />
        )}

        {/* ── Import pane (entry / scan / staged image / decoding) ── */}
        <ImportResultPopover
          entry={{
            isOpen: navigation.isImportExpanded,
            text: barcodeImport.importText,
            onTextChange: barcodeImport.setImportText,
            onSubmit: barcodeImport.handleSubmit,
            onClose: () => { navigation.setImportExpanded(false); barcodeImport.reset() },
            error: barcodeImport.error,
          }}
          stagedImage={barcodeImport.stagedImage}
          isScanning={barcodeImport.isScanning}
          scanRequested={barcodeImport.scanRequested}
          videoRef={barcodeImport.videoRef}
          isDecodingImage={barcodeImport.isDecodingImage}
          partProgress={barcodeImport.partProgress}
          onResetParts={barcodeImport.resetParts}
          anchorRect={null}
          onConfirmImage={barcodeImport.confirmStagedImage}
          onDismissImage={() => { barcodeImport.clearStagedImage(); }}
          onStopScan={barcodeImport.handleStopScan}
          onScanRest={barcodeImport.handleScan}
          onAddImage={barcodeImport.stageImage}
          onClose={() => { setImportPreview(null); barcodeImport.reset(); }}
        />

        {/* ── Drawers — outside the transform wrapper so position:fixed works correctly ── */}
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showSettings}>
          <Settings
            isVisible={navigation.showSettings}
            onClose={() => { navigation.setShowSettings(false); resetSettingsPanel() }}
            initialPanel={settingsInitialPanel}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={kbEnabled && navigation.showKnowledgeBase}>
          <TrainingPanel
            isVisible={kbEnabled && navigation.showKnowledgeBase}
            onClose={() => navigation.setShowKnowledgeBase(false)}
            initialView={navigation.kbInitialView}
            initialTaskId={initialTrainingTaskId}
            initialMedication={navigation.kbInitialMedication}
            initialScreenerId={navigation.kbInitialScreenerId}
            initialMedevacReq={navigation.kbInitialMedevacReq}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showSymptomInfo}>
          <SymptomInfoDrawer
            isVisible={navigation.showSymptomInfo}
            onClose={() => navigation.setShowSymptomInfo(false)}
            selectedSymptom={navigation.selectedSymptom}
            selectedCategory={navigation.selectedCategory}
            onNavigate={handleNavigationClick}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showPropertyDrawer}>
          <PropertyDrawer
            isVisible={navigation.showPropertyDrawer}
            onClose={() => navigation.setShowPropertyDrawer(false)}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showUserGuideDrawer}>
          <UserGuideDrawer
            isVisible={navigation.showUserGuideDrawer}
            onClose={() => navigation.setShowUserGuideDrawer(false)}
            onAction={handleMenuItemClick}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showTC3Drawer}>
          <TC3Drawer
            isVisible={navigation.showTC3Drawer}
            onClose={() => navigation.setShowTC3Drawer(false)}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showMapOverlayDrawer}>
          <MapOverlayDrawer
            isVisible={navigation.showMapOverlayDrawer}
            onClose={() => navigation.setShowMapOverlayDrawer(false)}
            initialOverlayId={navigation.mapOverlayDrawerOverlayId}
            initialFeatureId={navigation.mapOverlayDrawerFeatureId}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showCalendarDrawer}>
          <CalendarDrawer
            isVisible={navigation.showCalendarDrawer}
            onClose={() => navigation.setShowCalendarDrawer(false)}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showAdminDrawer}>
          <AdminDrawer
            isVisible={navigation.showAdminDrawer}
            onClose={() => navigation.setShowAdminDrawer(false)}
          />
        </DrawerMount>
        </ErrorBoundary>
        <ErrorBoundary>
        <DrawerMount isVisible={navigation.showProviderDrawer}>
          <ProviderDrawer
            isVisible={navigation.showProviderDrawer}
            onClose={() => navigation.setShowProviderDrawer(false)}
          />
        </DrawerMount>
        </ErrorBoundary>
        {/* TC3WriteNote — lifted to root to escape transform stacking context */}
        <DrawerMount isVisible={showTC3Export}>
          <TC3WriteNote isVisible={showTC3Export} onClose={closeTC3Export} card={tc3ExportCard ?? undefined} />
        </DrawerMount>
        {navigation.writeNoteData && (
          <ErrorBoundary>
          <WriteNotePage
            key={navigation.writeNoteData.restore?.savedNoteId ?? 'live'}
            isVisible={navigation.isWriteNoteVisible}
            disposition={navigation.writeNoteData.disposition}
            algorithmOptions={navigation.writeNoteData.algorithmOptions}
            cardStates={navigation.writeNoteData.cardStates}
            onExpansionChange={navigation.closeWriteNote}
            selectedSymptom={navigation.writeNoteData.selectedSymptom}
            isMobile={navigation.isMobile}
            initialPage={navigation.writeNoteData.initialPage}
            restore={navigation.writeNoteData.restore}
          />
          </ErrorBoundary>
        )}
        {/* ── Decoded import (barcode or chat "Decode note") — same Full Note layout/actions as
            WriteNotePage. Mounted after the other drawers so it stacks above Messages/Settings. ── */}
        <DrawerMount isVisible={!!importPreview}>
          <ImportedNoteDrawer
            preview={importPreview}
            onClose={() => { setImportPreview(null); barcodeImport.reset(); }}
            onOpenMedevac={kbEnabled ? handleOpenMedevac : undefined}
            isMobile={navigation.isMobile}
          />
        </DrawerMount>
        <DrawerMount isVisible={!!trainingTaskPaneId}>
          <TrainingTaskPane
            taskId={trainingTaskPaneId}
            onClose={() => setTrainingTaskPaneId(null)}
          />
        </DrawerMount>
        <PasswordResetOverlay />
      </div>
      <CallOverlay />
      <OncallCallModal />
      <OutsideSessionCallHost />
      <MessageToastBridge onTap={handleNotificationTap} />
      <PushToastBridge />
      <CopiedModal />
      <ErrorToastHost />
      <FeatureVotePrompt
        onOpenPanel={() => {
          setSettingsInitialPanel('feature-votes')
          navigation.setShowSettings(true)
        }}
      />
      <BetweenAssignmentsBanner />
    </div>
    </CallProvider>
    </MessagesProvider>
    </AvatarProvider>
  )
}

/** Bridges MessagesContext notification state to the MessageNotificationToast UI. */
function MessageToastBridge({ onTap }: { onTap: (n: MessageNotification) => void }) {
  const ctx = useMessagesContext()
  if (!ctx) return null

  return (
    <MessageNotificationToast
      notification={ctx.notification}
      onDismiss={ctx.dismissNotification}
      onTap={(n) => { ctx.dismissNotification(); onTap(n) }}
    />
  )
}

/** Renders foreground push notification toasts (dev alerts, etc.). */
function PushToastBridge() {
  const { foregroundPush, dismissForegroundPush } = usePushNotifications()
  return (
    <PushNotificationToast
      notification={foregroundPush}
      onDismiss={dismissForegroundPush}
    />
  )
}


function ProfileThemeSync() {
  const userId = useAuthStore((s) => s.user?.id)
  const profileTheme = useAuthStore((s) => (s.profile as Record<string, unknown>).theme as string | undefined)
  const { setThemeName, setTheme } = useTheme()
  const lastAppliedUserId = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!userId || !profileTheme) return
    if (userId === lastAppliedUserId.current) return
    const parsed = parseThemeId(profileTheme)
    if (!parsed) return
    lastAppliedUserId.current = userId
    setThemeName(parsed.name)
    setTheme(parsed.mode)
  }, [userId, profileTheme, setThemeName, setTheme])

  return null
}

function BootGate() {
  useBootGate()
  return null
}

function App() {
  return (
    <ThemeProvider>
      <ProfileThemeSync />
      <BootGate />
      <LockGate>
        <AppContent />
      </LockGate>
      {/* Outside LockGate: the account this browser belongs to has to be settled */}
      <ForeignLinkSwitchScreen />
      {/* Outside LockGate  */}
      <UpdateNotification />

    </ThemeProvider>
  )
}

export default App
