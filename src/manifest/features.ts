/**
 * Feature Manifest — Machine-readable map of every feature in the app.
 *
 * Each entry describes one user-facing feature: what store it owns,
 * which services and tables it touches, where the components live,
 * and how it's activated (drawer, route, overlay, etc.).
 *
 * Intended audience: AI assistants, onboarding docs, dependency audits.
 */

export const features = {
  admin: {
    label: 'Admin Panel',
    store: 'useInvalidationStore',
    services: ['adminService', 'certificationService', 'accountRequestService'],
    tables: ['profiles', 'account_requests', 'clinics', 'user_devices', 'certifications'],
    idb: [],
    components: 'Components/Admin/',
    drawer: { id: 'showAdminDrawer', wrapper: 'AdminDrawer.tsx' },
  },

  burnDiagram: {
    label: 'Burn TBSA Calculator',
    store: null,
    services: [],
    tables: [],
    idb: [],
    components: 'Components/BurnDiagram/',
    drawer: null, // embedded component, toggled by feature flag BURN_CALCULATOR_ENABLED
    featureFlag: 'BURN_CALCULATOR_ENABLED',
  },

  calendar: {
    label: 'Calendar / Scheduling',
    store: 'useCalendarStore',
    services: ['calendarEventStore', 'calendarRouting', 'calendarExport'],
    tables: [], // calendar events are Signal messages, not a dedicated table
    idb: ['adtmc-calendar-events'],
    components: 'Components/Calendar/',
    drawer: { id: 'showCalendarDrawer', wrapper: 'CalendarDrawer.tsx' },
    hooks: ['useCalendarSync', 'useCalendarVault'],
  },

  mapOverlay: {
    label: 'Tactical Map Overlay',
    store: null,
    services: ['mapOverlayService', 'supervisorService'],
    tables: [], // overlays propagate over the clinic Signal vault (useMapOverlayVault); no Supabase row + no offline-queue table
    idb: ['packagebackend-offline:mapOverlays'],
    components: 'Components/MapOverlay/',
    drawer: { id: 'showMapOverlayDrawer', wrapper: 'MapOverlayPanel.tsx' },
  },

  property: {
    label: 'Equipment Inventory',
    store: 'usePropertyStore',
    services: ['propertyService', 'tagIndex', 'syncService', 'auditService'],
    tables: [], // property entities + their audit events ride the clinic Signal vault; no Supabase rows
    idb: ['packagebackend-offline:propertyItems', 'packagebackend-offline:propertyLocations',
          'packagebackend-offline:propertyDiscrepancies', 'packagebackend-offline:locationTags'],
    components: 'Components/Property/',
    drawer: { id: 'showPropertyDrawer', wrapper: 'PropertyDrawer.tsx' },
  },

  provider: {
    label: 'Blank Note',
    store: null,
    services: [],
    tables: [],
    idb: [],
    components: 'Components/Provider/',
    drawer: { id: 'showProviderDrawer', wrapper: 'ProviderDrawer.tsx' },
  },

  settings: {
    label: 'Settings & Profile',
    store: null, // touches many stores but owns none
    services: [
      'supabase', 'authService', 'accountRequestService', 'certificationService',
      'trainingService', 'feedbackService', 'soundService', 'pinService',
      'offlineDb', 'cacheService', 'featureFlags',
      'signal/signalService', 'signal/deviceService', 'signal/keyManager',
      'signal/backupService', 'signal/groupTypes', 'signal/transportTypes',
    ],
    tables: ['profiles', 'certifications', 'feedback',
             'signal_key_bundles', 'user_devices'],
    idb: [],
    components: 'Components/Settings/',
    drawer: { id: 'showSettings', wrapper: 'Settings.tsx' },
  },

  tc3: {
    label: 'Trauma Casualty Card (DD1380)',
    store: 'useTC3Store',
    services: [], // pure form state; export handled by writeNote
    tables: [],
    idb: [],
    components: 'Components/TC3/',
    drawer: { id: 'showTC3Drawer', wrapper: 'TC3Drawer.tsx' }, // desktop master-detail (rail + DD1380) / mobile wizard
  },

  trackingBoard: {
    label: 'Tracking Board (patient flow, BRN × station)',
    store: 'useCalendarStore', // .tracking — hidden calendar events carrying tracking_data
    services: ['useTrackingBoardData', 'useTrackingWrite', 'calendarRouting'],
    tables: [],
    idb: [],
    components: 'Components/TrackingBoard/',
    drawer: { id: 'showTrackingBoardDrawer', wrapper: 'TrackingBoardDrawer.tsx' },
  },

  messaging: {
    label: 'E2EE Messaging (Signal Protocol)',
    store: 'useMessagingStore',
    services: [
      'signal/signalService', 'signal/session', 'signal/clinicSession',
      'signal/groupService', 'signal/keyManager', 'signal/messageStore',
      'signal/backupService', 'signal/vaultDevice', 'signal/clinicVaultDevice',
      'signal/senderKeyStore', 'signal/supabaseTransport', 'signal/outboundQueue',
    ],
    tables: ['signal_key_bundles', 'signal_messages', 'signal_backups',
             'vault_device_keys', 'user_devices', 'message_groups',
             'message_group_members'],
    idb: ['adtmc-signal-store', 'adtmc-clinic-signal-store', 'adtmc-message-store',
          'adtmc-backup-key', 'adtmc-outbound-queue'],
    components: 'Components/Settings/MessagesPanel.tsx', // + MessagesDrawer.tsx (loose)
    drawer: { id: 'showMessagesDrawer', wrapper: 'MessagesDrawer.tsx' },
    hooks: ['useMessages', 'useSignalMessages', 'useMessageNotifications'],
  },

  training: {
    label: 'Training — Library · Supervision · Completions',
    store: 'useTrainingStore',
    services: [
      'featureFlags', 'supervisorService', 'trainingService', 'certificationService',
      'certDocumentService', 'auditService', 'offlineDb', 'syncService',
    ],
    tables: ['certifications', 'profiles', 'clinics'],
    idb: ['packagebackend-offline:auditLog', 'packagebackend-offline:trainingCalendarLinks'],
    components: 'Components/Training/',
    drawer: { id: 'showKnowledgeBase', wrapper: 'Training/TrainingPanel.tsx' },
    hooks: ['useTrainingCompletions', 'useEchelonSummaries', 'useSubClusters'],
    note: 'RELEASED 2026-12-06 (FEATURE_STAGE.knowledgeBase = released); dev-gated 2026-12-03 to 12-06 while the merge finished. Everything the gate covers is now visible to all users: the nav entry, Ctrl+Alt+K, ?view=kb/training, every KB-hosted search result (kb-entry/medication/training/screener/calculator/roster-member), the triage MEDCOM+STP sections, the imported-note Open 9-Line hand-off and the KB user-guide sections. Set FEATURE_STAGE.knowledgeBase back to \'dev\' to pull it. One panel, four stops: LIB (reference library) + TRN/ALG/CRT (supervision), merged 2026-12. The KnowledgeBase and Supervisor features were separate entries until then; showKnowledgeBase is still the only flag that opens it and the kb:<view>:<targetId> search contract is unchanged. Event-sourced: completions are a fold over audit_log domain=training events. training_completions table DROPPED. Writes emit-only; reads = foldTrainingState (offline read-through cache). calendar_origin_id lives in the trainingCalendarLinks IDB projection, not events.',
  },

  noteImport: {
    label: 'Barcode Note Import',
    store: null,
    services: ['Utilities/NoteCodec'],
    tables: [],
    idb: [],
    components: 'Components/ImportResultPopover.tsx',
    drawer: null,
  },

  writeNote: {
    label: 'Note Writer & Export',
    store: null,
    services: ['Utilities/NoteFormatter', 'Utilities/NoteCodec'],
    tables: [],
    idb: [],
    components: 'Components/WriteNotePage.tsx',
    drawer: null, // toggled via isWriteNoteVisible in navigation store
    activation: 'navStore:isWriteNoteVisible',
  },

  symptomInfo: {
    label: 'Symptom Guidelines',
    store: null,
    services: [],
    tables: [],
    idb: [],
    components: 'Components/SymptomInfoDrawer.tsx',
    drawer: { id: 'showSymptomInfo', wrapper: 'SymptomInfoDrawer.tsx' },
  },

  calls: {
    label: 'Voice & Video Calls (WebRTC)',
    store: 'useCallStore',
    services: ['webrtc/webrtcService', 'webrtc/callSignalBus'],
    tables: ['signal_messages'], // signaling rides signal_messages as message_type='call-signal' (Signal session = the call authorization gate); media is DTLS-SRTP P2P
    idb: [],
    components: 'Components/Settings/CallOverlay.tsx',
    drawer: null, // overlay
    hooks: ['useCall'],
  },

  loraMesh: {
    label: 'LoRa Mesh Networking',
    store: null,
    services: ['lora/loraTransport', 'lora/meshRouter', 'lora/loraDb',
               'lora/bleAdapter', 'lora/wireFormat'],
    tables: [],
    idb: ['adtmc-lora-mesh'],
    components: 'Components/Settings/LoRaPanel.tsx',
    drawer: { id: 'showLoRaDrawer', wrapper: 'LoRaPanel.tsx' },
    featureFlag: 'LORA_MESH_ENABLED',
    hooks: ['useLoRaStatus'],
  },

  auth: {
    label: 'Authentication & Session',
    store: 'useAuthStore',
    services: [
      'authService', 'pinService', 'biometricService', 'secureStorage',
      'activityHeartbeat', 'sessionCleanup', 'pushNotificationService',
    ],
    tables: ['profiles', 'clinics', 'user_devices'],
    idb: [],
    components: null, // state-only, UI in Settings
    drawer: null,
    hooks: ['useAuth', 'useInactivityTimer'],
  },

  offlineSync: {
    label: 'Offline-First Sync Engine',
    store: null,
    services: ['offlineDb', 'syncEngine', 'syncService'],
    tables: [
             
             'feature_votes', 'feature_vote_suggestions'],
    idb: ['packagebackend-offline:syncQueue'],
    components: null, // background service
    drawer: null,
  },

  featureVoting: {
    label: 'Feature Voting',
    store: 'useFeatureVotesStore',
    services: ['featureVotingService', 'offlineDb', 'syncService'],
    tables: ['feature_vote_cycles', 'feature_vote_candidates', 'feature_votes', 'feature_vote_suggestions'],
    idb: ['packagebackend-offline:featureVoteCycles',
          'packagebackend-offline:featureVoteCandidates',
          'packagebackend-offline:featureVotes',
          'packagebackend-offline:featureVoteSuggestions'],
    components: 'Components/FeatureVoting/, Components/Settings/FeatureVotesPanel.tsx, Components/Admin/AdminFeatureVotesSection.tsx',
    drawer: null, // embedded in Settings + Admin + login toast
  },
} as const;

export type FeatureId = keyof typeof features;
