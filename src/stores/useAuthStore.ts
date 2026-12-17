
import { create } from 'zustand'
import { diag } from '../lib/diagLog'
import { supabase } from '../lib/supabase'
import { isPinEnabled, hydrateFromCloud, removePin, initPinService } from '../lib/pinService'
import { removeBiometric } from '../lib/biometricService'
import { clearServiceWorkerCaches } from '../lib/cacheService'
import { clearPasswordVerification } from '../lib/authService'
import { prefetchBarcodeKey, prefetchClinicKey, clearKeyStore } from '../lib/cryptoService'
import { startHeartbeat, stopHeartbeat, heartbeatGapAtResumeMs } from '../lib/activityHeartbeat'
import { initSignalBundle, clearPersistedDeviceRole } from '../lib/signal/signalInit'
import { clearSignalKeys, destroySignalKeys, getLocalDeviceId } from '../lib/signal/keyManager'
import { clearAllSessions } from '../lib/signal/session'
import { clearMessageStore, destroyMessageStore } from '../lib/signal/messageStore'
import { clearClinicUsersCache } from '../lib/clinicUsersCache'
import { clearSubClusterCache } from '../lib/subClusterCache'
import { clearAllUserData } from '../lib/offlineDb'
import { destroyOutsideEntityChannels } from '../lib/outsideEntityChannelStore'
import { clearInviteCache } from '../lib/clinicInviteCache'
import { clearActiveDraft } from '../lib/medevacDb'
import { useMedevacStore } from './useMedevacStore'
import { useMapSearchStore } from './useMapSearchStore'
import { useNavPreferencesStore } from './useNavPreferencesStore'
import { clearDeviceCache } from '../lib/signal/deviceCache'
import { clearSubClusterSnapshots } from '../Hooks/useSubClusters'
import { dbName } from '../lib/idbEnv'
import { useCallStore } from './useCallStore'
import { unregisterDevice, deleteKeyBundle, primaryLogoutAll, initLoRaMesh } from '../lib/signal/signalService'
import { secureSet, secureGet, secureRemove, persistSupabaseAuth, destroySecureStore } from '../lib/secureStorage'
import { clearOutboundQueue, destroyOutboundQueue } from '../lib/signal/outboundQueue'
import { clearCalendarEvents, clearAllPendingVaultSends } from '../lib/calendarEventStore'
import { clearAllPendingOverlaySends } from '../lib/mapOverlayEventStore'
import { clearAllPendingPropertySends, clearAllPendingAuditSends } from '../lib/propertyEventStore'
import { useCalendarStore } from './useCalendarStore'
import { invalidate } from './useInvalidationStore'
import { clearBackupKey, createBackup, scheduleBackup, restoreBackup } from '../lib/signal/backupService'
import { clearVaultKey } from '../lib/signal/vaultDevice'
import { resetVaultCursor } from '../lib/signal/vaultCursor'
import { clearSystemIdentity } from '../lib/signal/systemIdentity'
import { readClinicVaultRow, deriveAndCacheClinicVaultKey, ensureClinicVaultExists, processClinicVaultMessages, clearClinicVaultKey } from '../lib/signal/clinicVaultDevice'
import { unsubscribeFromPush, resyncPushSubscription } from '../lib/pushNotificationService'
import { LORA_MESH_ENABLED } from '../lib/featureFlags'
import { registerSessionCleanup, updateCleanupToken, updateCleanupDeviceId, updateCleanupIsPrimary } from '../lib/sessionCleanup'
import { attemptSilentRestore } from '../lib/sessionRestore'
import { deferWhileHolding } from '../lib/authLinkGate'
import type { User, Session } from '@supabase/supabase-js'
import type { UserTypes, TextExpander, PlanOrderTags, PlanOrderSet } from '../Data/User'
import { PLAN_ORDER_CATEGORIES } from '../Data/User'
import type { TemplateNode } from '../Data/TemplateTypes'
import type { Json } from '../Types/database.types'
import type { AvatarBlob } from '../Types/SupervisorTestTypes'
import type { DeviceRole } from '../lib/signal/transportTypes'
import { emptyMedevacRequest } from '../Types/MedevacTypes'

const STORAGE_KEY = 'adtmc_user_profile'
const LOCAL_SESSION_KEY = 'adtmc_local_session'
const ROLES_STORAGE_KEY = 'adtmc_user_roles'

const PW_RESET_PENDING_KEY = 'adtmc_pw_reset_pending'
const readPwResetPending = (): boolean => {
  try { return localStorage.getItem(PW_RESET_PENDING_KEY) === '1' } catch { return false }
}
const writePwResetPending = (pending: boolean): void => {
  try {
    if (pending) localStorage.setItem(PW_RESET_PENDING_KEY, '1')
    else localStorage.removeItem(PW_RESET_PENDING_KEY)
  } catch { }
}

interface CachedRoles {
  roles: string[]
  clinicId: string | null
  userId?: string
  confirmed?: boolean
  surrogateClinicIds?: string[]
  isDevRole: boolean
}

export interface LocalSession {
  userId: string
  email: string
  deviceId: string
  createdAt: string
  lastVerifiedAt: string
}

interface AuthState {
  user: User | null
  loading: boolean
  isGuest: boolean
  profile: UserTypes
  roles: string[]
  clinicId: string | null
  surrogateClinicIds: string[]
  supervisingClinicId: string | null
  isDevRole: boolean
  isSupervisorRole: boolean
  isProviderRole: boolean
  isPasswordRecovery: boolean
  lockActive: boolean
  needsPasswordSetup: boolean
  needsReauth: boolean
  clinicTextExpanders: TextExpander[]
  clinicPlanOrderTags: UserTypes['planOrderTags'] | null
  clinicPlanInstructionTags: string[] | null
  clinicPlanOrderSets: UserTypes['planOrderSets'] | null
  deviceRole: DeviceRole | null
  localSession: LocalSession | null
  sessionReady: boolean
  signalReady: boolean
  membershipConfirmed: boolean
  profileReadFailed: boolean
  vaultKeyPromptNeeded: boolean
}

interface AuthActions {
  init: () => () => void
  continueAsGuest: () => void
  signOut: () => Promise<void>
  patchProfile: (fields: Partial<UserTypes>) => void
  refreshProfile: (opts?: { provisionVaults?: boolean }) => Promise<void>
  setPasswordRecovery: (value: boolean) => void
  setNeedsPasswordSetup: (value: boolean) => void
  clearNeedsReauth: () => void
  setVaultKeyPromptNeeded: (value: boolean) => void
  setSupervisingClinic: (clinicId: string) => void
  setLockActive: (value: boolean) => void
  discardLocalIdentity: () => Promise<void>
}


let _userInitiatedSignOut = false
let _pendingSignOutCleanup: Promise<void> | null = null

let _pipelineRun: { userId: string; at: number } | null = null
const PIPELINE_RERUN_MS = 6 * 60 * 60 * 1000
const PIPELINE_STALE_GAP_MS = 25 * 60 * 1000

export function loadLocalSessionSync(): LocalSession | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY)
    if (raw && !raw.startsWith('enc:')) {
      return JSON.parse(raw) as LocalSession
    }
  } catch { }
  return null
}

function persistLocalSession(ls: LocalSession) {
  secureSet(LOCAL_SESSION_KEY, JSON.stringify(ls)).catch(() => {})
  try { localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(ls)) } catch { }
}

function clearLocalSessionStorage() {
  secureRemove(LOCAL_SESSION_KEY).catch(() => {})
  try { localStorage.removeItem(LOCAL_SESSION_KEY) } catch { }
}


function loadProfileFromStorage(): UserTypes {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && !saved.startsWith('enc:')) {
      return JSON.parse(saved) as UserTypes
    }
  } catch { }
  return {}
}

async function loadProfileFromSecureStorage(): Promise<UserTypes | null> {
  try {
    const saved = await secureGet(STORAGE_KEY)
    if (saved) return JSON.parse(saved) as UserTypes
  } catch { }
  return null
}

function saveProfileToStorage(profile: UserTypes) {
  secureSet(STORAGE_KEY, JSON.stringify(profile)).catch(() => {})
  try { localStorage.removeItem(STORAGE_KEY) } catch { }
}

function clearProfileStorage() {
  secureRemove(STORAGE_KEY).catch(() => {})
  try { localStorage.removeItem(STORAGE_KEY) } catch { }
}

const APP_CONTENT_CACHE_KEY = 'adtmc_app_content'

interface ProfileAppContent {
  ver: number
  textExpanders: TextExpander[] | null
  planOrderTags: UserTypes['planOrderTags'] | null
  planInstructionTags: string[] | null
  planOrderSets: UserTypes['planOrderSets'] | null
  providerNoteTemplates: UserTypes['providerNoteTemplates'] | null
}
interface ClinicAppContent {
  ver: number
  textExpanders: TextExpander[] | null
  planOrderTags: UserTypes['planOrderTags'] | null
  planInstructionTags: string[] | null
  planOrderSets: UserTypes['planOrderSets'] | null
}
interface AppContentCache {
  profile?: ProfileAppContent
  clinics?: Record<string, ClinicAppContent>
}

function loadAppContentCache(): AppContentCache {
  try {
    const raw = localStorage.getItem(APP_CONTENT_CACHE_KEY)
    if (raw) return JSON.parse(raw) as AppContentCache
  } catch { }
  return {}
}
function saveAppContentCache(cache: AppContentCache) {
  try { localStorage.setItem(APP_CONTENT_CACHE_KEY, JSON.stringify(cache)) } catch { }
}

function applyProfileAppContent(p: UserTypes, c: ProfileAppContent) {
  if (c.textExpanders != null) p.textExpanders = c.textExpanders
  if (c.planOrderTags != null) p.planOrderTags = c.planOrderTags
  if (c.planInstructionTags != null) p.planInstructionTags = c.planInstructionTags
  if (c.planOrderSets != null) p.planOrderSets = c.planOrderSets
  if (c.providerNoteTemplates != null) p.providerNoteTemplates = c.providerNoteTemplates
}

function asJsonObject(value: Json | undefined): { [key: string]: Json | undefined } | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value
}

function asStringArray(value: Json | undefined): string[] | null {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const entry of value) if (typeof entry === 'string') out.push(entry)
  return out
}

function parseTemplateNodes(value: Json | undefined): TemplateNode[] | null {
  if (!Array.isArray(value)) return null
  const out: TemplateNode[] = []
  for (const entry of value) {
    const o = asJsonObject(entry)
    if (!o) continue
    if (o.type === 'text') {
      if (typeof o.content === 'string') out.push({ type: 'text', content: o.content })
      continue
    }
    if (o.type === 'step') {
      if (typeof o.label === 'string') out.push({ type: 'step', label: o.label })
      continue
    }
    if (o.type === 'choice') {
      const options = asStringArray(o.options)
      if (typeof o.label !== 'string' || !options) continue
      const node: TemplateNode = { type: 'choice', label: o.label, options }
      if (typeof o.defaultValue === 'string') node.defaultValue = o.defaultValue
      if (typeof o.noInsert === 'boolean') node.noInsert = o.noInsert
      out.push(node)
      continue
    }
    if (o.type === 'branch') {
      const rawBranches = asJsonObject(o.branches)
      if (typeof o.triggerField !== 'string' || !rawBranches) continue
      const branches: Record<string, TemplateNode[]> = {}
      for (const [key, nested] of Object.entries(rawBranches)) {
        branches[key] = parseTemplateNodes(nested) ?? []
      }
      const node: TemplateNode = { type: 'branch', triggerField: o.triggerField, branches }
      if (typeof o.label === 'string') node.label = o.label
      const options = asStringArray(o.options)
      if (options) node.options = options
      out.push(node)
    }
  }
  return out
}

function parseTextExpanders(value: Json | undefined): TextExpander[] | null {
  if (!Array.isArray(value)) return null
  const out: TextExpander[] = []
  for (const entry of value) {
    const o = asJsonObject(entry)
    if (!o || typeof o.abbr !== 'string' || typeof o.expansion !== 'string') continue
    const expander: TextExpander = { abbr: o.abbr, expansion: o.expansion }
    const template = parseTemplateNodes(o.template)
    if (template) expander.template = template
    out.push(expander)
  }
  return out
}

function parsePlanOrderTags(value: Json | undefined): PlanOrderTags | null {
  const o = asJsonObject(value)
  if (!o) return null
  const tags: PlanOrderTags = { referral: [], meds: [], radiology: [], lab: [], followUp: [] }
  for (const category of PLAN_ORDER_CATEGORIES) {
    tags[category] = asStringArray(o[category]) ?? []
  }
  return tags
}

function parsePlanOrderSets(value: Json | undefined): PlanOrderSet[] | null {
  if (!Array.isArray(value)) return null
  const out: PlanOrderSet[] = []
  for (const entry of value) {
    const o = asJsonObject(entry)
    if (!o || typeof o.id !== 'string' || typeof o.name !== 'string') continue
    const rawPresets = asJsonObject(o.presets)
    const presets: PlanOrderSet['presets'] = {}
    if (rawPresets) {
      for (const category of PLAN_ORDER_CATEGORIES) {
        const list = asStringArray(rawPresets[category])
        if (list) presets[category] = list
      }
      const instructions = asStringArray(rawPresets.instructions)
      if (instructions) presets.instructions = instructions
    }
    out.push({ id: o.id, name: o.name, presets })
  }
  return out
}


function loadRolesFromStorage(): CachedRoles | null {
  try {
    const raw = localStorage.getItem(ROLES_STORAGE_KEY)
    if (raw && !raw.startsWith('enc:')) {
      return JSON.parse(raw) as CachedRoles
    }
  } catch { }
  return null
}

async function loadRolesFromSecureStorage(): Promise<CachedRoles | null> {
  try {
    const raw = await secureGet(ROLES_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as CachedRoles
  } catch { }
  return null
}

function saveRolesToStorage(cached: CachedRoles) {
  const json = JSON.stringify(cached)
  secureSet(ROLES_STORAGE_KEY, json).catch(() => {})
  try { localStorage.setItem(ROLES_STORAGE_KEY, json) } catch { }
}

const EVICTION_BACKLOG_KEY = 'adtmc_eviction_backlog'

function loadEvictionBacklog(): string[] {
  try {
    const raw = localStorage.getItem(EVICTION_BACKLOG_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string')
  } catch { }
  return []
}

function saveEvictionBacklog(ids: string[]) {
  try {
    if (ids.length === 0) localStorage.removeItem(EVICTION_BACKLOG_KEY)
    else localStorage.setItem(EVICTION_BACKLOG_KEY, JSON.stringify(ids))
  } catch { }
}

function clearRolesStorage() {
  secureRemove(ROLES_STORAGE_KEY).catch(() => {})
  try { localStorage.removeItem(ROLES_STORAGE_KEY) } catch { }
}

async function fetchProfileFromSupabase(userId: string): Promise<{ profile: UserTypes; roles: string[]; clinicId: string | null; surrogateClinicIds: string[]; loanReadOk: boolean; needsPasswordSetup: boolean; clinicTextExpanders: TextExpander[] | null; clinicPlanOrderTags: UserTypes['planOrderTags'] | null; clinicPlanInstructionTags: string[] | null; clinicPlanOrderSets: UserTypes['planOrderSets'] | null }> {
  const profile: UserTypes = {}
  let roles: string[] = []
  let clinicId: string | null = null
  let surrogateClinicIds: string[] = []
  let loanReadOk = true
  let clinicContentVer = 0
  let needsPasswordSetup = false
  let clinicTextExpanders: TextExpander[] | null = null
  let clinicPlanOrderTags: UserTypes['planOrderTags'] | null = null
  let clinicPlanInstructionTags: string[] | null = null
  let clinicPlanOrderSets: UserTypes['planOrderSets'] | null = null

  const appCache = loadAppContentCache()
  let appCacheDirty = false

  const PROFILE_SELECT = 'first_name, last_name, middle_initial, credential, component, rank, uic, roles, clinic_id, surrogate_clinic_id, sub_cluster_id, clinic:clinics!profiles_clinic_id_fkey(name, app_content_version), loans:profile_clinic_loans!profile_clinic_loans_user_id_fkey(clinic_id, created_at, clinic:clinics(name)), ack_version_accepted, notify_dev_alerts, notify_calendar_assignments, notify_tracking_board, notify_tracking_kinds, app_content_version, needs_password_setup, favorite_medications, overview_widgets, theme, swipe_actions, allow_calls, seed_algorithm_note, avatar_id, avatar_blob, avatar_ref, note_template_clinic_ids'
  const { data, error: fetchError } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', userId)
    .single()

  if (fetchError || !data) {
    console.error('fetchProfileFromSupabase failed:', fetchError?.message ?? 'no profile row returned')
    throw fetchError ?? new Error('profile row missing')
  }
  if (data) {
    const clinicRow = (data as { clinic?: { name: string; app_content_version: number | null } | null }).clinic ?? null
    clinicContentVer = clinicRow?.app_content_version ?? 0
    clinicId = (data as Record<string, unknown>).clinic_id as string | null

    profile.firstName = data.first_name ?? undefined
    profile.lastName = data.last_name ?? undefined
    profile.middleInitial = data.middle_initial ?? undefined
    profile.credential = (data.credential as UserTypes['credential']) ?? undefined
    profile.component = (data.component as UserTypes['component']) ?? undefined
    profile.rank = data.rank ?? undefined
    profile.uic = data.uic ?? undefined
    profile.clinicName = clinicRow?.name ?? undefined
    profile.subClusterId = ((data as Record<string, unknown>).sub_cluster_id as string | null) ?? null
    profile.avatarId = ((data as Record<string, unknown>).avatar_id as string | null) ?? null
    profile.avatarBlob = (((data as Record<string, unknown>).avatar_ref ?? (data as Record<string, unknown>).avatar_blob) as AvatarBlob | null) ?? null
    const noteTemplateIds = (data as Record<string, unknown>).note_template_clinic_ids as string[] | null | undefined
    if (noteTemplateIds != null) profile.noteTemplateClinicIds = noteTemplateIds

    let surrogateClinics: { id: string; name: string }[] = []
    const loanRows = (data as { loans?: Array<{ clinic_id: string; created_at: string; clinic: { name: string } | null }> | null }).loans
    if (!Array.isArray(loanRows)) {
      loanReadOk = false
      console.warn('profile_clinic_loans embed missing, falling back to legacy surrogate_clinic_id')
    } else if (loanRows.length > 0) {
      surrogateClinics = [...loanRows]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((r) => ({ id: r.clinic_id, name: r.clinic?.name ?? '' }))
        .filter((c) => !!c.name)
    }
    if (surrogateClinics.length === 0) {
      const legacyId = (data as { surrogate_clinic_id?: string | null }).surrogate_clinic_id ?? null
      if (legacyId) {
        const { data: clinicRow2 } = await supabase
          .from('clinics')
          .select('name')
          .eq('id', legacyId)
          .single()
        if (clinicRow2?.name) {
          surrogateClinics = [{ id: legacyId, name: clinicRow2.name }]
        }
      }
    }
    surrogateClinicIds = surrogateClinics.map((c) => c.id)
    profile.surrogateClinics = surrogateClinics.length > 0 ? surrogateClinics : undefined

    roles = (data.roles as string[]) ?? []

    const sec = data as Record<string, unknown>
    await initPinService()
    if (!isPinEnabled()) {
      const { data: pin } = await supabase
        .from('profile_pins')
        .select('pin_hash, pin_salt')
        .eq('user_id', userId)
        .maybeSingle()
      if (pin?.pin_hash && pin?.pin_salt) await hydrateFromCloud(pin.pin_hash, pin.pin_salt)
    }

    if (sec.ack_version_accepted != null) profile.ackVersionAccepted = sec.ack_version_accepted as number
    if (sec.notify_dev_alerts != null) profile.notifyDevAlerts = sec.notify_dev_alerts as boolean
    if (sec.notify_calendar_assignments != null) profile.notifyCalendarAssignments = sec.notify_calendar_assignments as boolean
    if (sec.notify_tracking_board != null) profile.notifyTrackingBoard = sec.notify_tracking_board as boolean
    if (Array.isArray(sec.notify_tracking_kinds)) profile.notifyTrackingKinds = sec.notify_tracking_kinds as string[]
    if (sec.favorite_medications != null) profile.favoriteMedications = sec.favorite_medications as string[]
    if ('overview_widgets' in sec) profile.overviewWidgets = sec.overview_widgets as UserTypes['overviewWidgets']
    if (typeof sec.theme === 'string') profile.theme = sec.theme
    if (sec.swipe_actions != null) profile.swipeActions = sec.swipe_actions as UserTypes['swipeActions']
    profile.allowCalls = sec.allow_calls !== false
    profile.seedAlgorithmNote = sec.seed_algorithm_note === true
    if (sec.needs_password_setup === true) needsPasswordSetup = true

    const profileVer = (sec.app_content_version as number | null) ?? 0
    const cachedP = appCache.profile
    if (cachedP && cachedP.ver === profileVer) {
      applyProfileAppContent(profile, cachedP)
    } else {
      const { data: acData, error: acError } = await supabase
        .from('profiles')
        .select('text_expanders, plan_order_tags, plan_instruction_tags, plan_order_sets, provider_note_templates')
        .eq('id', userId)
        .single()
      if (acData && !acError) {
        const ac = acData as Record<string, unknown>
        const next: ProfileAppContent = {
          ver: profileVer,
          textExpanders: (ac.text_expanders as TextExpander[] | null) ?? null,
          planOrderTags: (ac.plan_order_tags as UserTypes['planOrderTags']) ?? null,
          planInstructionTags: (ac.plan_instruction_tags as string[] | null) ?? null,
          planOrderSets: (ac.plan_order_sets as UserTypes['planOrderSets']) ?? null,
          providerNoteTemplates: (ac.provider_note_templates as UserTypes['providerNoteTemplates']) ?? null,
        }
        applyProfileAppContent(profile, next)
        appCache.profile = next
        appCacheDirty = true
      } else if (cachedP) {
        applyProfileAppContent(profile, cachedP)
      }
    }
  }

  if (clinicId) {
    const clinicVer = clinicContentVer
    const cachedC = appCache.clinics?.[clinicId]

    if (cachedC && cachedC.ver === clinicVer) {
      clinicTextExpanders = cachedC.textExpanders
      clinicPlanOrderTags = cachedC.planOrderTags
      clinicPlanInstructionTags = cachedC.planInstructionTags
      clinicPlanOrderSets = cachedC.planOrderSets
    } else {
      const { data: clinicData, error: clinicError } = await supabase
        .from('clinics')
        .select('text_expanders, plan_order_tags, plan_instruction_tags, plan_order_sets')
        .eq('id', clinicId)
        .single()

      if (clinicData && !clinicError) {
        if (clinicData.text_expanders != null) clinicTextExpanders = parseTextExpanders(clinicData.text_expanders) ?? []
        if (clinicData.plan_order_tags != null) clinicPlanOrderTags = parsePlanOrderTags(clinicData.plan_order_tags)
        if (clinicData.plan_instruction_tags != null) clinicPlanInstructionTags = clinicData.plan_instruction_tags as string[]
        if (clinicData.plan_order_sets != null) clinicPlanOrderSets = parsePlanOrderSets(clinicData.plan_order_sets) ?? []
        appCache.clinics = {
          ...(appCache.clinics ?? {}),
          [clinicId]: {
            ver: clinicVer,
            textExpanders: clinicTextExpanders,
            planOrderTags: clinicPlanOrderTags,
            planInstructionTags: clinicPlanInstructionTags,
            planOrderSets: clinicPlanOrderSets,
          },
        }
        appCacheDirty = true
      } else if (cachedC) {
        clinicTextExpanders = cachedC.textExpanders
        clinicPlanOrderTags = cachedC.planOrderTags
        clinicPlanInstructionTags = cachedC.planInstructionTags
        clinicPlanOrderSets = cachedC.planOrderSets
      }
    }
  }

  if (appCacheDirty) saveAppContentCache(appCache)


  return { profile, roles, clinicId, surrogateClinicIds, loanReadOk, needsPasswordSetup, clinicTextExpanders, clinicPlanOrderTags, clinicPlanInstructionTags, clinicPlanOrderSets }
}

async function provisionClinicVaults(
  userId: string,
  deviceId: string,
  clinicIds: string[],
  opts: { publishReconcile: boolean },
): Promise<{ anyFailed: boolean }> {
  const { initClinicDeviceBundle } = await import('../lib/signal/clinicDeviceInit')
  const { useMessagingStore } = await import('./useMessagingStore')
  const { updateHeartbeatClinicDevice } = await import('../lib/activityHeartbeat')
  const { updateCleanupClinicDeviceId } = await import('../lib/sessionCleanup')
  const { cleanupStaleClinicDevices } = await import('../lib/signal/signalService')

  let anyFailed = false
  for (const cId of clinicIds) {
    try {
      const { data: clinicRow } = await supabase
        .from('clinics')
        .select('encryption_key')
        .eq('id', cId)
        .single()
      if (!clinicRow?.encryption_key) {
        continue
      }

      const vaultRead = await readClinicVaultRow(cId)
      const knownRow = vaultRead.ok ? vaultRead.data : undefined
      await deriveAndCacheClinicVaultKey(cId, clinicRow.encryption_key, knownRow)
      await ensureClinicVaultExists(cId, clinicRow.encryption_key, knownRow)
      await processClinicVaultMessages(cId, {
        publishReconcile: opts.publishReconcile,
        vaultRow: knownRow ?? undefined,
      })

      const { clinicDeviceId } = await initClinicDeviceBundle(userId, cId, deviceId)
      useMessagingStore.getState().setClinicDeviceId(clinicDeviceId)
      updateHeartbeatClinicDevice(cId, clinicDeviceId)
      updateCleanupClinicDeviceId(clinicDeviceId)

      cleanupStaleClinicDevices(cId).catch(() => {})
    } catch (e) {
      anyFailed = true
      console.error(`Clinic vault init failed for ${cId}:`, e)
    }
  }
  return { anyFailed }
}

export const useAuthStore = create<AuthState & AuthActions>()((set, get) => {
  let identityDropped = false

  let seededOwner: string | null | undefined

  const adoptRolesCache = (userId: string) => {
    const cache = loadRolesFromStorage()
    if (cache && !cache.userId) saveRolesToStorage({ ...cache, userId })
    seededOwner = userId
  }

  const dropPriorIdentity = () => {
    identityDropped = true
    const prior = loadRolesFromStorage()
    const priorReach = [
      prior?.clinicId,
      ...(prior?.surrogateClinicIds ?? []),
      get().clinicId,
      ...get().surrogateClinicIds,
    ].filter((id): id is string => !!id)
    if (priorReach.length > 0) {
      saveEvictionBacklog([...new Set([...loadEvictionBacklog(), ...priorReach])])
    }
    clearRolesStorage()
    seededOwner = undefined
    clearProfileStorage()
    set({
      profile: {},
      roles: [],
      clinicId: null,
      surrogateClinicIds: [],
      supervisingClinicId: null,
      isDevRole: false,
      isSupervisorRole: false,
      isProviderRole: false,
      membershipConfirmed: false,
      clinicTextExpanders: [],
      clinicPlanOrderTags: null,
      clinicPlanInstructionTags: null,
      clinicPlanOrderSets: null,
    })
  }

  const handleSignedOut = (wasPrimary: boolean) => {
    _pipelineRun = null
    if (!_userInitiatedSignOut) {
      stopHeartbeat()
      const ls = get().localSession
      set({ user: null })
      if (ls && navigator.onLine) {
        attemptSilentRestore(ls).then(result => {
          if (result === 'needs-reauth') set({ needsReauth: true })
        })
      }
      return
    }

    _userInitiatedSignOut = false
    stopHeartbeat()
    clearPersistedDeviceRole()


    set({
      user: null,
      isGuest: false,
      profile: {},
      roles: [],
      clinicId: null,
      surrogateClinicIds: [],
      supervisingClinicId: null,
      isDevRole: false,
      isSupervisorRole: false,
      isProviderRole: false,
      clinicTextExpanders: [],
      clinicPlanOrderTags: null,
      clinicPlanInstructionTags: null,
      clinicPlanOrderSets: null,
      deviceRole: null,
      localSession: null,
      sessionReady: false,
      signalReady: false,
      membershipConfirmed: false,
      profileReadFailed: false,
      needsReauth: false,
      vaultKeyPromptNeeded: false,
      isPasswordRecovery: false,
    })
    writePwResetPending(false)
    clearLocalSessionStorage()
    clearProfileStorage()
    clearRolesStorage()
    saveEvictionBacklog([])
    removePin()
    removeBiometric()
    clearPasswordVerification().catch(() => {})
    clearServiceWorkerCaches().catch(() => {})

    clearVaultKey()
    resetVaultCursor()
    clearClinicVaultKey()
    clearSystemIdentity()
    import('../lib/signal/clinicKeyManager').then(m => m.clearClinicIdentityCache()).catch(() => {})
    clearBackupKey()
    clearAllSessions()
    clearKeyStore().catch(() => {})

    clearCalendarEvents().catch(() => {})
    clearAllPendingVaultSends().catch(() => {})

    clearAllPendingOverlaySends().catch(() => {})

    clearAllPendingPropertySends().catch(() => {})
    clearAllPendingAuditSends().catch(() => {})

    import('./useMessagingStore').then(m => m.useMessagingStore.getState().clearAll()).catch(() => {})

    _pendingSignOutCleanup = (async () => {
      if (wasPrimary) {
        const destroyClinic = import('../lib/signal/clinicKeyManager').then(m => m.destroyClinicSignalKeys())
        const results = await Promise.allSettled([
          destroySignalKeys(),
          destroyMessageStore(),
          destroyOutboundQueue(),
          destroySecureStore(),
          destroyClinic,
        ])
        const dbNames = ['adtmc-signal-store', 'adtmc-message-store', 'adtmc-outbound-queue', 'adtmc-secure-store', 'adtmc-clinic-signal-store']
        results.forEach((r, i) => {
          if (r.status === 'rejected') {
            try { indexedDB.deleteDatabase(dbName(dbNames[i])) } catch { }
          }
        })
      } else {
        const destroyClinic = import('../lib/signal/clinicKeyManager').then(m => m.destroyClinicSignalKeys())
        const results = await Promise.allSettled([
          clearSignalKeys(),
          clearMessageStore(),
          clearOutboundQueue(),
          destroyClinic,
        ])
        const dbNames = ['adtmc-signal-store', 'adtmc-message-store', 'adtmc-outbound-queue', 'adtmc-clinic-signal-store']
        results.forEach((r, i) => {
          if (r.status === 'rejected') {
            try { indexedDB.deleteDatabase(dbName(dbNames[i])) } catch { }
          }
        })
      }
      await Promise.allSettled([
        clearAllUserData(),
        destroyOutsideEntityChannels(),
        clearInviteCache(),
        clearActiveDraft(),
        import('../Hooks/useClinicMedics').then(m => m.resetClinicMedics()),
        import('./useFeatureVotesStore').then(m => m.useFeatureVotesStore.getState().reset()),
        import('./useTC3Store').then(m => {
          const tc3 = m.useTC3Store.getState()
          tc3.resetCard()
          tc3.clearQueue()
        }),
      ])
    })()

    if (LORA_MESH_ENABLED) {
      import('../lib/lora/loraDb').then(m => m.clearLoraDb()).catch(() => {})
    }
    clearClinicUsersCache().catch(() => {})
    import('../lib/attachmentCache').then(m => m.clearAttachmentCache()).catch(() => {})
    clearSubClusterCache().catch(() => {})
    clearDeviceCache()
    clearSubClusterSnapshots()
    useCallStore.getState().reset()
    useCalendarStore.setState({ events: [], tracking: [], hydrated: false, vaultReplayDone: false })
    useMedevacStore.setState({ req: emptyMedevacRequest() })
    useMapSearchStore.getState().clearRecents()
    useNavPreferencesStore.getState().resetToDefault()

    const fcmToken = localStorage.getItem('adtmc_fcm_token')
    const savedTheme = localStorage.getItem('theme')
    const diagLog = localStorage.getItem('diag_log')
    try { localStorage.clear() } catch { }
    try { sessionStorage.clear() } catch { }
    if (fcmToken) {
      try { localStorage.setItem('adtmc_fcm_token', fcmToken) } catch { }
    }
    if (savedTheme) {
      try { localStorage.setItem('theme', savedTheme) } catch { }
    }
    if (diagLog) {
      try { localStorage.setItem('diag_log', diagLog) } catch { }
    }
  }

  const handleSignedIn = (userId: string, session: { access_token: string }, event: string) => {
    if (event === 'PASSWORD_RECOVERY') {
      writePwResetPending(true)
      set({ isPasswordRecovery: true })
    }
    if (session.access_token) {
      updateCleanupToken(session.access_token)
    }
    if (session.access_token) {
      const url = import.meta.env.VITE_SUPABASE_URL as string
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
      persistSupabaseAuth(url, session.access_token, anonKey).catch(() => {})
    }
    const currentLS = get().localSession
    if (currentLS) {
      const updated = { ...currentLS, lastVerifiedAt: new Date().toISOString() }
      set({ localSession: updated })
      persistLocalSession(updated)
    }
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'PASSWORD_RECOVERY') {
      const now = Date.now()
      if (
        event !== 'PASSWORD_RECOVERY'
        && _pipelineRun?.userId === userId
        && now - _pipelineRun.at < PIPELINE_RERUN_MS
        && heartbeatGapAtResumeMs() < PIPELINE_STALE_GAP_MS
      ) {
        diag('boot', `auth ${event} same user, pipeline skipped`)
        return
      }
      _pipelineRun = { userId, at: now }
      startHeartbeat(userId)
      const profileP = get().refreshProfile({ provisionVaults: false })
      prefetchBarcodeKey().catch(() => {})

      initSignalBundle(userId).then(async initResult => {
        diag('boot', `signal init role=${initResult?.role ?? 'null'} hasPrimary=${initResult?.hasPrimary ?? 'n/a'}`)
        if (initResult) {
          if (initResult.role) {
            set({ deviceRole: initResult.role, signalReady: true })
            updateCleanupIsPrimary(initResult.role === 'primary')
          } else {
            set({ signalReady: true })
            _pipelineRun = null
          }
          startHeartbeat(userId, initResult.deviceId)
          updateCleanupDeviceId(initResult.deviceId)

          const ls: LocalSession = {
            userId,
            email: get().user?.email ?? get().localSession?.email ?? '',
            deviceId: initResult.deviceId,
            createdAt: get().localSession?.createdAt ?? new Date().toISOString(),
            lastVerifiedAt: new Date().toISOString(),
          }
          set({ localSession: ls })
          persistLocalSession(ls)


          try { await profileP } catch { }

          if (get().isDevRole) {
            import('../lib/signal/systemIdentity').then(m =>
              m.drainSystemInbox().catch(e =>
                console.warn('system inbox drain failed:', e)
              )
            )
          }
          const { clinicId: assignedId, surrogateClinicIds: surrogateIds } = get()
          const clinicIds = [assignedId, ...surrogateIds].filter((x): x is string => !!x)
          if (clinicIds.length > 0) {
            (async () => {
              useCalendarStore.setState({ vaultReplayDone: false })

              useCalendarStore.getState().setFullReplayLiveIds([])

              const { anyFailed } = await provisionClinicVaults(
                userId, initResult.deviceId, clinicIds, { publishReconcile: true },
              ).catch(e => {
                diag('error', 'clinic vault provision failed', e)
                return { anyFailed: true }
              })

              if (anyFailed) {
                useCalendarStore.setState({ hydrationError: true })
                useCalendarStore.getState().setFullReplayLiveIds(null)
              }
              useCalendarStore.setState({ vaultReplayDone: true })
            })()
          } else {
            useCalendarStore.getState().setFullReplayLiveIds(null)
            useCalendarStore.setState({ vaultReplayDone: true })
          }

          initLoRaMesh(userId).catch(() => {})

          restoreBackup(userId)
            .catch(() => {})
            .finally(() => scheduleBackup(userId))
        } else {
          _pipelineRun = null
        }
      }).catch(e => {
        _pipelineRun = null
        diag('error', 'signal init failed', e)
        set({ signalReady: true })
        useCalendarStore.getState().setFullReplayLiveIds(null)
        useCalendarStore.setState({ vaultReplayDone: true })
      })

      if (!get().sessionReady) {
        profileP.finally(() => {
          if (!get().sessionReady) set({ sessionReady: true })
        })
        setTimeout(() => {
          if (!get().sessionReady) set({ sessionReady: true })
        }, 5_000)
      }
    }
  }

  const cachedRoles = loadRolesFromStorage()

  const hasLocalSession = !!loadLocalSessionSync()

  seededOwner = cachedRoles ? cachedRoles.userId ?? null : undefined

  return {
  user: null,
  loading: !hasLocalSession,
  isGuest: false,
  profile: loadProfileFromStorage(),
  roles: cachedRoles?.roles ?? [],
  clinicId: cachedRoles?.clinicId ?? null,
  surrogateClinicIds: cachedRoles?.surrogateClinicIds ?? [],
  supervisingClinicId: cachedRoles?.clinicId ?? null,
  isDevRole: cachedRoles?.isDevRole ?? false,
  isSupervisorRole: cachedRoles?.roles.includes('supervisor') ?? false,
  isProviderRole: cachedRoles?.roles.includes('provider') ?? false,
  isPasswordRecovery: readPwResetPending(),
  lockActive: false,
  needsPasswordSetup: false,
  clinicTextExpanders: [],
  clinicPlanOrderTags: null,
  clinicPlanInstructionTags: null,
  clinicPlanOrderSets: null,
  deviceRole: null,
  localSession: loadLocalSessionSync(),
  sessionReady: hasLocalSession,
  signalReady: hasLocalSession,
  membershipConfirmed: cachedRoles?.confirmed === true,
  profileReadFailed: false,
  needsReauth: false,
  vaultKeyPromptNeeded: false,

  init: () => {
    secureGet(LOCAL_SESSION_KEY).then(raw => {
      if (raw) {
        try {
          const ls = JSON.parse(raw) as LocalSession
          set({ localSession: ls })
        } catch { }
      }
    }).catch(() => {})

    loadProfileFromSecureStorage().then(cached => {
      if (identityDropped) return
      if (cached && Object.keys(cached).length > 0) {
        const current = get().profile
        if (Object.keys(current).length === 0) {
          set({ profile: cached })
        }
      }
    }).catch(() => {})

    loadRolesFromSecureStorage().then(cached => {
      if (identityDropped) return
      if (cached) {
        const signedIn = get().user?.id
        if (signedIn && cached.userId !== signedIn) return
        const currentRoles = get().roles
        if (currentRoles.length === 0) {
          set({
            roles: cached.roles,
            clinicId: cached.clinicId,
            surrogateClinicIds: cached.surrogateClinicIds ?? [],
            supervisingClinicId: get().supervisingClinicId ?? cached.clinicId,
            isDevRole: cached.isDevRole,
            isSupervisorRole: cached.roles.includes('supervisor'),
            isProviderRole: cached.roles.includes('provider'),
            membershipConfirmed: get().membershipConfirmed || cached.confirmed === true,
          })
          seededOwner = cached.userId ?? null
        }
      }
    }).catch(() => {})

    registerSessionCleanup()

    const applyAuthEvent = (event: string, session: Session | null) => {
      if (event === 'SIGNED_OUT') {
        const wasPrimary = get().deviceRole === 'primary'
        handleSignedOut(wasPrimary)
      } else if (session?.user) {
        if (seededOwner !== undefined && seededOwner !== session.user.id) {
          const ownsDevice = event === 'INITIAL_SESSION' || get().localSession?.userId === session.user.id
          if (seededOwner === null && ownsDevice) adoptRolesCache(session.user.id)
          else dropPriorIdentity()
        }
        set({ user: session.user, isGuest: false, needsReauth: false })
        handleSignedIn(session.user.id, session, event)
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      diag('boot', `auth ${event} session=${!!session} localSession=${!!get().localSession}`)
      if (event === 'INITIAL_SESSION') set({ loading: false })

      if (deferWhileHolding(() => applyAuthEvent(event, session))) return
      applyAuthEvent(event, session)

      if (event === 'INITIAL_SESSION' && !session) {
        const ls = get().localSession
        if (ls && navigator.onLine) {
          attemptSilentRestore(ls).then(result => {
            if (result === 'needs-reauth') set({ needsReauth: true })
          })
        }
      }
    })

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      const state = get()
      if (state.user || !state.localSession || state.needsReauth || !navigator.onLine) return
      attemptSilentRestore(state.localSession).then(result => {
        if (result === 'needs-reauth') set({ needsReauth: true })
      })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onVisibilityChange)

    return () => {
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onVisibilityChange)
    }
  },

  continueAsGuest: () => {
    set({ isGuest: true, user: null, sessionReady: true, signalReady: true, needsReauth: false })
  },

  signOut: async () => {
    _userInitiatedSignOut = true
    const userId = get().user?.id
    const role = get().deviceRole
    if (userId) {
      try {
        await unsubscribeFromPush().catch(() => {})

        if (role === 'primary') {
          await createBackup(userId).catch(() => {})
          await primaryLogoutAll()
        }
        const deviceId = await getLocalDeviceId()
        if (deviceId) {
          const cleanups: Promise<unknown>[] = [
            unregisterDevice(userId, deviceId),
            deleteKeyBundle(userId, deviceId),
          ]
          const { clinicId: assignedId, surrogateClinicIds: surrogateIds } = get()
          const clinicIdsForCleanup = [assignedId, ...surrogateIds].filter((x): x is string => !!x)
          if (clinicIdsForCleanup.length > 0) {
            const { makeClinicDeviceId } = await import('../lib/signal/clinicKeyManager')
            const clinicDeviceId = makeClinicDeviceId(userId, deviceId)
            for (const cId of clinicIdsForCleanup) {
              cleanups.push(
                unregisterDevice(cId, clinicDeviceId),
                deleteKeyBundle(cId, clinicDeviceId),
              )
            }
          }
          await Promise.all(cleanups)
        }
      } catch {
      }
    }

    await supabase.auth.signOut({ scope: 'local' })
    if (_pendingSignOutCleanup) {
      try { await _pendingSignOutCleanup } catch { }
      _pendingSignOutCleanup = null
    }
  },

  patchProfile: (fields) => {
    const next = { ...get().profile, ...fields }
    set({ profile: next })
    saveProfileToStorage(next)
  },

  setPasswordRecovery: (value) => {
    writePwResetPending(value)
    set({ isPasswordRecovery: value })
  },

  setNeedsPasswordSetup: (value) => {
    set({ needsPasswordSetup: value })
  },

  clearNeedsReauth: () => {
    set({ needsReauth: false })
  },

  setVaultKeyPromptNeeded: (value) => {
    set({ vaultKeyPromptNeeded: value })
  },

  setLockActive: (value) => {
    set({ lockActive: value })
  },

  discardLocalIdentity: async () => {
    _userInitiatedSignOut = true
    await supabase.auth.signOut({ scope: 'local' })
    if (_pendingSignOutCleanup) {
      try { await _pendingSignOutCleanup } catch { }
      _pendingSignOutCleanup = null
    }
  },

  setSupervisingClinic: (clinicId) => {
    const { clinicId: assigned, surrogateClinicIds: surrogates } = get()
    if (clinicId !== assigned && !surrogates.includes(clinicId)) return
    set({ supervisingClinicId: clinicId })
    void prefetchClinicKey(clinicId)
    invalidate('clinics', 'users', 'training', 'calendar')
  },

  refreshProfile: async (opts) => {
    const provisionVaults = opts?.provisionVaults ?? true
    const user = get().user
    if (!user) return

    const prevMembership = loadRolesFromStorage()

    try {
      const { profile, roles, clinicId, surrogateClinicIds, loanReadOk, needsPasswordSetup, clinicTextExpanders, clinicPlanOrderTags, clinicPlanInstructionTags, clinicPlanOrderSets } = await fetchProfileFromSupabase(user.id)
      const prevSup = get().supervisingClinicId
      const reachable = prevSup === clinicId || (prevSup !== null && surrogateClinicIds.includes(prevSup))
      const validSup = reachable ? prevSup : clinicId
      set({
        profile,
        roles,
        clinicId,
        surrogateClinicIds,
        supervisingClinicId: validSup,
        isDevRole: roles.includes('dev'),
        isSupervisorRole: roles.includes('supervisor'),
        isProviderRole: roles.includes('provider'),
        membershipConfirmed: true,
        profileReadFailed: false,
        needsPasswordSetup,
        clinicTextExpanders: clinicTextExpanders ?? [],
        clinicPlanOrderTags: clinicPlanOrderTags ?? null,
        clinicPlanInstructionTags: clinicPlanInstructionTags ?? null,
        clinicPlanOrderSets: clinicPlanOrderSets ?? null,
      })
      saveProfileToStorage(profile)
      saveRolesToStorage({ roles, clinicId, surrogateClinicIds, isDevRole: roles.includes('dev'), userId: user.id, confirmed: true })

      seededOwner = user.id

      if (loanReadOk) {
        const backlog = loadEvictionBacklog()
        const nextReach = new Set<string>([clinicId, ...surrogateClinicIds].filter((id): id is string => !!id))
        const fromPrev = prevMembership ? [prevMembership.clinicId, ...(prevMembership.surrogateClinicIds ?? [])] : []
        const dropped = [...new Set([...fromPrev, ...backlog])]
          .filter((id): id is string => !!id && !nextReach.has(id))
        let remaining = [...dropped]
        if (dropped.length > 0) {
          try {
            const { evictClinicData } = await import('../lib/clinicEviction')
            for (const id of dropped) {
              try {
                await evictClinicData(id)
                remaining = remaining.filter((x) => x !== id)
              } catch { }
            }
          } catch { }
        }
        saveEvictionBacklog(remaining)
      }

      if (provisionVaults && clinicId) {
        const deviceId = get().localSession?.deviceId
        if (deviceId) {
          const prevReach = new Set<string>(
            [prevMembership?.clinicId, ...(prevMembership?.surrogateClinicIds ?? [])]
              .filter((x): x is string => !!x),
          )
          const gained = [clinicId, ...surrogateClinicIds].filter((id) => !prevReach.has(id))
          if (gained.length > 0) {
            void provisionClinicVaults(user.id, deviceId, gained, { publishReconcile: false })
              .then(({ anyFailed }) => {
                if (anyFailed) useCalendarStore.setState({ hydrationError: true })
                invalidate('clinics', 'calendar', 'training', 'users')
              })
          }
        }
      }

      prefetchBarcodeKey().catch(() => {})

      resyncPushSubscription()
    } catch {
      set({ profileReadFailed: true })
    }
  },
}})

useAuthStore.getState().init()

export const selectIsAuthenticated = (state: AuthState) => !!state.user || !!state.localSession
