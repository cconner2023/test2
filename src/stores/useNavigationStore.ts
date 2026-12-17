
import { create } from 'zustand'
import type { catDataTypes, subCatDataTypes, SearchResultType, GuidelineType, MapPlaceRequest } from '../Types/CatTypes'
import { catData } from '../Data/CatData'
import type { medListTypes } from '../Data/MedData'
import type { MedevacRequest } from '../Types/MedevacTypes'
import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes'
import type { EventCategory } from '../Types/CalendarTypes'
import type { CardState } from '../Hooks/useAlgorithm'
import type { PEState } from '../Types/PETypes'
import type { PlanState } from '../Types/PlanTypes'
import type { NoteSeed, SeedMark } from '../Utilities/noteSeed'
import type { NoteHistory } from '../Utilities/noteHistory'
import type { ImportPreview } from '../Hooks/useNoteImport'

type ViewState = 'main' | 'subcategory' | 'questions'

export interface CalendarPrefill {
    title?: string
    startISO?: string
    category?: EventCategory
    encounterAlgorithmId?: string
    assignedTo?: string[]
    trainingItemId?: string
    notes?: string
}

export interface CalendarReturn {
    conversationId: string
    isGroup: boolean
    peerName?: string | null
    messageId: string
}

export interface WriteNoteData {
    disposition: dispositionType;
    algorithmOptions: AlgorithmOptions[];
    cardStates: CardState[];
    selectedSymptom: { icon: string; text: string };
    initialPage?: number;
    restore?: RestoredNote;
}

export interface RestoredNote {
    savedNoteId: string;
    chiefComplaint?: string;
    hpi: string;
    peNote: string;
    peState: PEState | null;
    planNote: string;
    assessmentNote: string;
    history?: NoteHistory;
    selectedDdx: string[];
    customDdx: string[];
    includeDecisionMaking: boolean;
}

export interface AlgorithmNoteDraft {
    symptomIcon: string;
    chiefComplaint?: string;
    hpi: string;
    peNote: string;
    peState: PEState | null;
    planNote: string;
    history: NoteHistory;
    selectedDdx: string[];
    customDdx: string[];
    includeDecisionMaking: boolean;
    hpiMarks?: SeedMark[];
    planState?: PlanState | null;
    seed?: NoteSeed;
    savedNoteId?: string;
    logged?: boolean;
}

export interface ProviderRestore {
    savedNoteId?: string;
    payload: string;
}

const PRESERVED_FIELDS = (s: NavigationState) => ({
    viewState: s.viewState,
    selectedCategory: s.selectedCategory,
    selectedSymptom: s.selectedSymptom,
    selectedGuideline: s.selectedGuideline,
    columnAPanel: s.columnAPanel,
    isSearchExpanded: s.isSearchExpanded,
    isImportExpanded: s.isImportExpanded,
    isWriteNoteVisible: s.isWriteNoteVisible,
    writeNoteData: s.writeNoteData,
});

const CLOSE_ALL_DRAWERS = {
    showSettings: false,
    showKnowledgeBase: false,
    kbInitialView: null as string | null,
    kbInitialMedication: null as medListTypes | null,
    kbInitialScreenerId: null as string | null,
    kbInitialMedevacReq: null as MedevacRequest | null,
    kbInitialTargetId: null as string | null,
    showSymptomInfo: false,
    importPreview: null as ImportPreview | null,
    showMessagesDrawer: false,
    messagesInitialPeerId: null as string | null,
    messagesInitialGroupId: null as string | null,
    messagesInitialPeerName: null as string | null,
    messagesInitialMessageId: null as string | null,
    showPropertyDrawer: false,
    propertyDrawerItemId: null as string | null,
    propertyDrawerZoneId: null as string | null,
    propertyDrawerCustody: false,
    propertyDrawerShortages: false,
    showLoRaDrawer: false,
    showTC3Drawer: false,
    showTrackingBoardDrawer: false,
    trackingDrawerEntry: null as { id: string } | null,
    trackingDrawerCheckIn: false,
    showMapOverlayDrawer: false,
    mapOverlayDrawerOverlayId: null as string | null,
    mapOverlayDrawerFeatureId: null as string | null,
    showCalendarDrawer: false,
    calendarDrawerEventId: null as string | null,
    calendarDrawerEventEditMode: false,
    calendarDrawerInitialDate: null as string | null,
    pendingCalendarAction: null as 'new' | null,
    calendarPrefill: null as CalendarPrefill | null,
    calendarReturnTo: null as CalendarReturn | null,
    showAdminDrawer: false,
    adminDrawerTarget: null as AdminDrawerTarget | null,
    trainingMemberId: null as string | null,
    messagesInitialLens: null as 'chat' | 'calls' | null,
    showProviderDrawer: false,
    showUserGuideDrawer: false,
    userGuideDrawerSectionId: null as string | null,
    isMenuOpen: false,
} as const

const CLOSE_ALL = (s: { drawerSeq: number }) => ({ ...CLOSE_ALL_DRAWERS, drawerSeq: s.drawerSeq + 1 })

interface NavigationState {
    viewState: ViewState
    selectedCategory: catDataTypes | null
    selectedSymptom: subCatDataTypes | null
    selectedGuideline: { type: GuidelineType; id: number; symptomId: number } | null
    columnAPanel: number
    isMenuOpen: boolean
    drawerSeq: number
    showSettings: boolean
    isSearchExpanded: boolean
    isImportExpanded: boolean
    importPreview: ImportPreview | null
    showSymptomInfo: boolean
    showKnowledgeBase: boolean
    kbInitialView: string | null
    kbInitialMedication: medListTypes | null
    kbInitialScreenerId: string | null
    kbInitialMedevacReq: MedevacRequest | null
    kbInitialTargetId: string | null
    kbOpenSeq: number
    mapPlaceRequest: (MapPlaceRequest & { seq: number }) | null
    isWriteNoteVisible: boolean
    writeNoteData: WriteNoteData | null
    algorithmNoteDraft: AlgorithmNoteDraft | null
    showMessagesDrawer: boolean
    messagesInitialPeerId: string | null
    messagesInitialGroupId: string | null
    messagesInitialPeerName: string | null
    messagesInitialMessageId: string | null
    showPropertyDrawer: boolean
    propertyDrawerItemId: string | null
    propertyDrawerZoneId: string | null
    propertyDrawerCustody: boolean
    propertyDrawerShortages: boolean
    showLoRaDrawer: boolean
    showTC3Drawer: boolean
    showTrackingBoardDrawer: boolean
    trackingDrawerEntry: { id: string } | null
    trackingDrawerCheckIn: boolean
    showMapOverlayDrawer: boolean
    mapOverlayDrawerOverlayId: string | null
    mapOverlayDrawerFeatureId: string | null
    mapOverlayDrawerSeq: number
    showCalendarDrawer: boolean
    calendarDrawerEventId: string | null
    calendarDrawerEventEditMode: boolean
    calendarDrawerInitialDate: string | null
    pendingCalendarAction: 'new' | null
    calendarPrefill: CalendarPrefill | null
    calendarReturnTo: CalendarReturn | null
    showAdminDrawer: boolean
    adminDrawerTarget: AdminDrawerTarget | null
    trainingMemberId: string | null
    messagesInitialLens: 'chat' | 'calls' | null
    showProviderDrawer: boolean
    providerRestore: ProviderRestore | null
    showUserGuideDrawer: boolean
    userGuideDrawerSectionId: string | null
    isMobile: boolean
}

interface NavigationActions {
    init: () => () => void

    handleNavigation: (result: SearchResultType) => void
    handleBackClick: () => void
    navigateToAlgorithm: (algorithmId: string) => void

    toggleMenu: () => void
    closeMenu: () => void
    setShowSettings: (show: boolean) => void
    toggleSearchExpanded: () => void
    setSearchExpanded: (expanded: boolean) => void
    toggleImportExpanded: () => void
    setImportExpanded: (expanded: boolean) => void
    setImportPreview: (preview: ImportPreview | null) => void
    expandSearchOnMobile: () => void
    toggleSymptomInfo: () => void
    setShowSymptomInfo: (show: boolean) => void
    setShowKnowledgeBase: (show: boolean, initialView?: string | null, initialMedication?: medListTypes | null, initialScreenerId?: string | null, initialMedevacReq?: MedevacRequest | null) => void
    openKnowledgeBaseTarget: (view: string, targetId: string | null) => void
    clearKbInitialTargetId: () => void
    openMapPlace: (req: MapPlaceRequest) => void
    clearMapPlaceRequest: () => void
    setShowMessagesDrawer: (show: boolean) => void
    openMessagesConversation: (peerId: string | null, groupId: string | null, peerName: string | null) => void
    clearMessagesConversation: () => void
    clearMessagesInitialMessageId: () => void
    setShowPropertyDrawer: (show: boolean, itemId?: string | null) => void
    clearPropertyDrawerItemId: () => void
    openPropertyZone: (zoneId: string) => void
    openPropertyCustody: () => void
    openPropertyShortages: () => void
    clearPropertyDeepLink: () => void
    setShowLoRaDrawer: (show: boolean) => void
    setShowTC3Drawer: (show: boolean) => void
    setShowTrackingBoardDrawer: (show: boolean) => void
    openTrackingEntry: (entryId: string) => void
    clearTrackingDrawerEntry: () => void
    openTrackingCheckIn: () => void
    clearTrackingDrawerCheckIn: () => void
    setShowMapOverlayDrawer: (show: boolean, overlayId?: string | null, featureId?: string | null) => void
    setShowCalendarDrawer: (show: boolean, initialDate?: string | null) => void
    openCalendarEvent: (eventId: string) => void
    openCalendarEventForEdit: (eventId: string) => void
    clearCalendarDrawerEventId: () => void
    clearCalendarDrawerInitialDate: () => void
    requestNewCalendarEvent: (prefill?: CalendarPrefill, returnTo?: CalendarReturn) => void
    clearPendingCalendarAction: () => void
    clearCalendarPrefill: () => void
    returnFromCalendar: () => void
    setShowAdminDrawer: (show: boolean) => void
    openAdminTarget: (target: AdminDrawerTarget) => void
    clearAdminDrawerTarget: () => void
    openTrainingMember: (memberId: string) => void
    clearTrainingMember: () => void
    openMessagesLens: (lens: 'chat' | 'calls') => void
    clearMessagesInitialLens: () => void
    setShowProviderDrawer: (show: boolean) => void
    openProviderNote: (restore: ProviderRestore) => void
    clearProviderRestore: () => void
    setShowUserGuideDrawer: (show: boolean, sectionId?: string | null) => void
    clearUserGuideSection: () => void
    openWriteNote: (data: WriteNoteData) => void
    closeWriteNote: () => void
    setAlgorithmNoteDraft: (draft: AlgorithmNoteDraft) => void
    clearAlgorithmNoteDraft: () => void
    resetToMain: () => void
}

export type AdminDrawerTarget = { kind: 'user' | 'clinic' | 'location'; id: string }

export type NavigationStore = NavigationState & NavigationActions

export const useNavigationStore = create<NavigationStore>()((set, get) => ({
    viewState: 'main',
    selectedCategory: null,
    selectedSymptom: null,
    selectedGuideline: null,
    columnAPanel: 0,
    isMenuOpen: false,
    drawerSeq: 0,
    showSettings: false,
    isSearchExpanded: false,
    isImportExpanded: false,
    importPreview: null,
    showSymptomInfo: false,
    showKnowledgeBase: false,
    kbInitialView: null,
    kbInitialMedication: null,
    kbInitialScreenerId: null,
    kbInitialMedevacReq: null,
    kbInitialTargetId: null,
    kbOpenSeq: 0,
    mapPlaceRequest: null,
    isWriteNoteVisible: false,
    writeNoteData: null,
    algorithmNoteDraft: null,
    showMessagesDrawer: false,
    messagesInitialPeerId: null,
    messagesInitialGroupId: null,
    messagesInitialPeerName: null,
    messagesInitialMessageId: null,
    showPropertyDrawer: false,
    propertyDrawerItemId: null,
    propertyDrawerZoneId: null,
    propertyDrawerCustody: false,
    propertyDrawerShortages: false,
    showLoRaDrawer: false,
    showTC3Drawer: false,
    showTrackingBoardDrawer: false,
    trackingDrawerEntry: null,
    trackingDrawerCheckIn: false,
    showMapOverlayDrawer: false,
    mapOverlayDrawerOverlayId: null,
    mapOverlayDrawerFeatureId: null,
    mapOverlayDrawerSeq: 0,
    showCalendarDrawer: false,
    calendarDrawerEventId: null,
    calendarDrawerEventEditMode: false,
    calendarDrawerInitialDate: null,
    pendingCalendarAction: null,
    calendarPrefill: null,
    calendarReturnTo: null,
    showAdminDrawer: false,
    adminDrawerTarget: null,
    trainingMemberId: null,
    messagesInitialLens: null,
    showProviderDrawer: false,
    providerRestore: null,
    showUserGuideDrawer: false,
    userGuideDrawerSectionId: null,
    isMobile: typeof window !== 'undefined'
        ? window.matchMedia('(max-width: 767px)').matches
        : false,

    init: () => {
        const mql = window.matchMedia('(max-width: 767px)')
        const handler = (e: MediaQueryListEvent) => {
            set({ isMobile: e.matches })
            if (!e.matches) {
                set({ isMenuOpen: false, isSearchExpanded: false, isImportExpanded: false })
            }
        }
        mql.addEventListener('change', handler)
        return () => mql.removeEventListener('change', handler)
    },

    handleNavigation: (result) => {
        switch (result.type) {
            case 'category': {
                const category = result.data?.categoryRef || catData.find(c => c.id === result.id)
                if (category) {
                    set((st) => ({
                        ...CLOSE_ALL(st),
                        viewState: 'subcategory',
                        selectedCategory: category,
                        selectedSymptom: null,
                        selectedGuideline: null,
                        columnAPanel: 1,
                        isSearchExpanded: false,
                    }))
                }
                break
            }
            case 'CC': {
                const parentCategory = result.data?.categoryRef ||
                    catData.find(c => c.id === result.data?.categoryId) ||
                    catData.find(c => c.contents?.some(s => s.id === result.id))
                const symptom = result.data?.symptomRef ||
                    parentCategory?.contents?.find(s => s.id === result.id)
                if (parentCategory && symptom) {
                    set((st) => ({
                        ...CLOSE_ALL(st),
                        viewState: 'questions',
                        selectedCategory: parentCategory,
                        selectedSymptom: symptom,
                        selectedGuideline: null,
                        columnAPanel: 2,
                        isSearchExpanded: false,
                    }))
                }
                break
            }
            case 'training':
                break
            case 'DDX': {
                const guidelineCat = result.data?.categoryRef ||
                    catData.find(c => c.id === result.data?.categoryId)
                const guidelineSymptom = result.data?.symptomRef ||
                    guidelineCat?.contents?.find(s => s.id === result.data?.symptomId)
                if (guidelineCat && guidelineSymptom) {
                    const guidelineId = result.data?.guidelineId ??
                        (typeof result.id === 'number' ? result.id : Number(result.id))
                    set((st) => ({
                        ...CLOSE_ALL(st),
                        viewState: 'questions',
                        selectedCategory: guidelineCat,
                        selectedSymptom: guidelineSymptom,
                        selectedGuideline: {
                            type: 'DDX',
                            id: guidelineId,
                            symptomId: guidelineSymptom.id,
                        },
                        columnAPanel: 2,
                        isSearchExpanded: false,
                    }))
                }
                break
            }
            case 'medication': {
                const medication = result.data?.medicationData
                if (medication) {
                    set((st) => ({
                        ...CLOSE_ALL(st),
                        showKnowledgeBase: true,
                        kbInitialView: 'medication-detail',
                        kbInitialMedication: medication,
                        isSearchExpanded: false,
                    }))
                }
                break
            }
        }
    },

    navigateToAlgorithm: (algorithmId) => {
        const category = catData.find(c => c.contents?.some(s => s.icon === algorithmId))
        const symptom = category?.contents?.find(s => s.icon === algorithmId)
        if (!category || !symptom) return
        get().handleNavigation({
            type: 'CC',
            id: symptom.id,
            text: symptom.text,
            data: {
                categoryId: category.id,
                symptomId: symptom.id,
                categoryRef: category,
                symptomRef: symptom,
            },
        })
    },

    handleBackClick: () => {
        const s = get()
        if (s.selectedGuideline) {
            set({ selectedGuideline: null })
        } else if (s.selectedSymptom) {
            set({ selectedSymptom: null, selectedGuideline: null, viewState: 'subcategory', columnAPanel: 1 })
        } else if (s.selectedCategory) {
            set({
                viewState: 'main',
                selectedCategory: null,
                selectedSymptom: null,
                selectedGuideline: null,
                columnAPanel: 0,
            })
        }
    },

    toggleMenu: () => set((s) => ({ isMenuOpen: !s.isMenuOpen })),
    closeMenu: () => set({ isMenuOpen: false }),

    setShowSettings: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showSettings: show,
    })),

    toggleSearchExpanded: () => set((s) => ({ isSearchExpanded: !s.isSearchExpanded, isImportExpanded: false })),
    setSearchExpanded: (expanded) => set({ isSearchExpanded: expanded }),
    toggleImportExpanded: () => set((s) => ({ isImportExpanded: !s.isImportExpanded, isSearchExpanded: false })),
    setImportExpanded: (expanded) => set({ isImportExpanded: expanded }),
    setImportPreview: (preview) => set({ importPreview: preview }),

    expandSearchOnMobile: () => {
        const s = get()
        if (!s.isMobile || s.isSearchExpanded) return
        set({ isSearchExpanded: true, isImportExpanded: false })
    },

    toggleSymptomInfo: () => set((s) => ({ showSymptomInfo: !s.showSymptomInfo })),

    openKnowledgeBaseTarget: (view, targetId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showKnowledgeBase: true,
        kbInitialView: view,
        kbInitialTargetId: targetId,
        kbOpenSeq: s.kbOpenSeq + 1,
    })),

    clearKbInitialTargetId: () => set({ kbInitialTargetId: null }),

    openMapPlace: (req) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showMapOverlayDrawer: true,
        mapOverlayDrawerOverlayId: s.showMapOverlayDrawer ? s.mapOverlayDrawerOverlayId : null,
        mapOverlayDrawerFeatureId: null,
        mapPlaceRequest: { ...req, seq: (s.mapPlaceRequest?.seq ?? 0) + 1 },
    })),

    clearMapPlaceRequest: () => set({ mapPlaceRequest: null }),

    setShowSymptomInfo: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showSymptomInfo: show,
    })),

    setShowKnowledgeBase: (show, initialView, initialMedication, initialScreenerId, initialMedevacReq) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showKnowledgeBase: show,
        kbInitialView: show ? (initialView ?? null) : null,
        kbInitialMedication: show ? (initialMedication ?? null) : null,
        kbInitialScreenerId: show ? (initialScreenerId ?? null) : null,
        kbInitialMedevacReq: show ? (initialMedevacReq ?? null) : null,
    })),

    setShowMessagesDrawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showMessagesDrawer: show,
    })),

    openMessagesConversation: (peerId, groupId, peerName) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showMessagesDrawer: true,
        messagesInitialPeerId: peerId,
        messagesInitialGroupId: groupId,
        messagesInitialPeerName: peerName,
    })),

    clearMessagesConversation: () => set({
        messagesInitialPeerId: null,
        messagesInitialGroupId: null,
        messagesInitialPeerName: null,
        messagesInitialMessageId: null,
    }),

    clearMessagesInitialMessageId: () => set({ messagesInitialMessageId: null }),

    setShowPropertyDrawer: (show, itemId) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showPropertyDrawer: show,
        propertyDrawerItemId: show ? (itemId ?? null) : null,
        propertyDrawerZoneId: null,
        propertyDrawerCustody: false,
        propertyDrawerShortages: false,
    })),

    clearPropertyDrawerItemId: () => set({ propertyDrawerItemId: null }),

    openPropertyZone: (zoneId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showPropertyDrawer: true,
        propertyDrawerItemId: null,
        propertyDrawerZoneId: zoneId,
        propertyDrawerCustody: false,
        propertyDrawerShortages: false,
    })),

    openPropertyCustody: () => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showPropertyDrawer: true,
        propertyDrawerItemId: null,
        propertyDrawerZoneId: null,
        propertyDrawerCustody: true,
        propertyDrawerShortages: false,
    })),

    openPropertyShortages: () => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showPropertyDrawer: true,
        propertyDrawerItemId: null,
        propertyDrawerZoneId: null,
        propertyDrawerCustody: false,
        propertyDrawerShortages: true,
    })),

    clearPropertyDeepLink: () => set({ propertyDrawerZoneId: null, propertyDrawerCustody: false, propertyDrawerShortages: false }),

    setShowLoRaDrawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showLoRaDrawer: show,
    })),

    setShowTC3Drawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showTC3Drawer: show,
    })),

    setShowTrackingBoardDrawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showTrackingBoardDrawer: show,
        ...(show ? {} : { trackingDrawerEntry: null, trackingDrawerCheckIn: false }),
    })),

    openTrackingEntry: (entryId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showTrackingBoardDrawer: true,
        trackingDrawerEntry: { id: entryId },
    })),

    clearTrackingDrawerEntry: () => set({ trackingDrawerEntry: null }),

    openTrackingCheckIn: () => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showTrackingBoardDrawer: true,
        trackingDrawerCheckIn: true,
    })),

    clearTrackingDrawerCheckIn: () => set({ trackingDrawerCheckIn: false }),

    setShowMapOverlayDrawer: (show, overlayId, featureId) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showMapOverlayDrawer: show,
        mapOverlayDrawerOverlayId: show ? (overlayId ?? null) : null,
        mapOverlayDrawerFeatureId: show ? (featureId ?? null) : null,
        mapOverlayDrawerSeq: show ? s.mapOverlayDrawerSeq + 1 : s.mapOverlayDrawerSeq,
    })),

    setShowCalendarDrawer: (show, initialDate) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showCalendarDrawer: show,
        calendarDrawerInitialDate: show ? (initialDate ?? null) : null,
    })),

    openCalendarEvent: (eventId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showCalendarDrawer: true,
        calendarDrawerEventId: eventId,
        calendarDrawerEventEditMode: false,
    })),

    openCalendarEventForEdit: (eventId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showCalendarDrawer: true,
        calendarDrawerEventId: eventId,
        calendarDrawerEventEditMode: true,
    })),

    clearCalendarDrawerEventId: () => set({ calendarDrawerEventId: null, calendarDrawerEventEditMode: false }),

    clearCalendarDrawerInitialDate: () => set({ calendarDrawerInitialDate: null }),

    requestNewCalendarEvent: (prefill, returnTo) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showCalendarDrawer: true,
        pendingCalendarAction: 'new',
        calendarPrefill: prefill ?? null,
        calendarReturnTo: returnTo ?? null,
    })),

    clearPendingCalendarAction: () => set({ pendingCalendarAction: null }),

    clearCalendarPrefill: () => set({ calendarPrefill: null }),

    returnFromCalendar: () => {
        const r = get().calendarReturnTo
        if (!r) return
        set((s) => ({
            ...CLOSE_ALL(s),
            ...PRESERVED_FIELDS(s),
            showMessagesDrawer: true,
            messagesInitialPeerId: r.isGroup ? null : r.conversationId,
            messagesInitialGroupId: r.isGroup ? r.conversationId : null,
            messagesInitialPeerName: r.peerName ?? null,
            messagesInitialMessageId: r.messageId,
        }))
    },

    setShowAdminDrawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showAdminDrawer: show,
    })),

    openAdminTarget: (target) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showAdminDrawer: true,
        adminDrawerTarget: target,
    })),

    clearAdminDrawerTarget: () => set({ adminDrawerTarget: null }),

    openTrainingMember: (memberId) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showKnowledgeBase: true,
        trainingMemberId: memberId,
    })),

    clearTrainingMember: () => set({ trainingMemberId: null }),

    openMessagesLens: (lens) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showMessagesDrawer: true,
        messagesInitialLens: lens,
    })),

    clearMessagesInitialLens: () => set({ messagesInitialLens: null }),

    setShowProviderDrawer: (show) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showProviderDrawer: show,
    })),

    openProviderNote: (restore) => set((s) => ({
        ...CLOSE_ALL(s),
        ...PRESERVED_FIELDS(s),
        showProviderDrawer: true,
        providerRestore: restore,
    })),

    clearProviderRestore: () => set({ providerRestore: null }),

    setShowUserGuideDrawer: (show, sectionId) => set((s) => ({
        ...(show ? CLOSE_ALL(s) : {}),
        ...PRESERVED_FIELDS(s),
        showUserGuideDrawer: show,
        userGuideDrawerSectionId: show ? (sectionId ?? null) : null,
    })),

    clearUserGuideSection: () => set({ userGuideDrawerSectionId: null }),

    openWriteNote: (data) => set({ isWriteNoteVisible: true, writeNoteData: data }),

    closeWriteNote: () => {
        set({ isWriteNoteVisible: false })
        setTimeout(() => {
            const s = useNavigationStore.getState()
            if (!s.isWriteNoteVisible) {
                useNavigationStore.setState({ writeNoteData: null })
            }
        }, 350)
    },

    setAlgorithmNoteDraft: (draft) => set({ algorithmNoteDraft: draft }),

    clearAlgorithmNoteDraft: () => set({ algorithmNoteDraft: null }),

    resetToMain: () => set({
        viewState: 'main',
        selectedCategory: null,
        selectedSymptom: null,
        selectedGuideline: null,
        columnAPanel: 0,
        isWriteNoteVisible: false,
        writeNoteData: null,
        algorithmNoteDraft: null,
    }),
}))

useNavigationStore.subscribe((s, prev) => {
    if (!s.algorithmNoteDraft) return
    if (s.selectedSymptom?.icon === prev.selectedSymptom?.icon) return
    if (s.selectedSymptom?.icon === s.algorithmNoteDraft.symptomIcon) return
    useNavigationStore.setState({ algorithmNoteDraft: null })
})

useNavigationStore.subscribe((s, prev) => {
    if (!s.isWriteNoteVisible || !s.writeNoteData || s.writeNoteData.restore) return
    const noteIcon = s.writeNoteData.selectedSymptom?.icon
    if (!noteIcon) return
    if (prev.selectedSymptom?.icon !== noteIcon) return
    if (s.selectedSymptom?.icon === noteIcon) return
    useNavigationStore.getState().closeWriteNote()
})




export const selectShowQuestionCard = (s: NavigationState) =>
    s.selectedSymptom !== null && s.viewState === 'questions'

export const selectIsMobileColumnB = (s: NavigationState) =>
    s.isMobile && (s.isSearchExpanded || selectShowQuestionCard(s))
