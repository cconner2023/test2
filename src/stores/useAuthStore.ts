/**
 * Zustand store for authentication
 *
 * Centralized user, loading, guest state, profile, and roles.
 * Components subscribe to individual slices (e.g. `useAuthStore(s => s.user)`)
 * for minimal re-renders.
 * The `init()` action sets up `supabase.auth.onAuthStateChange` and runs
 * automatically at module load — no useEffect needed.
 */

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

/**
 * Persisted marker for "user signed in via a recovery OTP and still owes us a
 * new password". The PASSWORD_RECOVERY auth event is in-memory only, so without
 * this a refresh silently drops the reset prompt and strands the user logged in
 * on the recovery session with their old password still valid. Persisting it
 * lets the non-blocking PasswordResetOverlay re-appear until they actually reset.
 * Cleared on successful reset and on sign-out (handleSignedOut clears storage).
 */
const PW_RESET_PENDING_KEY = 'adtmc_pw_reset_pending'
const readPwResetPending = (): boolean => {
  try { return localStorage.getItem(PW_RESET_PENDING_KEY) === '1' } catch { return false }
}
const writePwResetPending = (pending: boolean): void => {
  try {
    if (pending) localStorage.setItem(PW_RESET_PENDING_KEY, '1')
    else localStorage.removeItem(PW_RESET_PENDING_KEY)
  } catch { /* ignore */ }
}

/** Cached role metadata — persisted so role-gated features work offline. */
interface CachedRoles {
  roles: string[]
  clinicId: string | null
  /** Clinics the user is currently loaned to. Older caches won't have it. */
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
  /** Clinics the user is currently loaned to (max 4). Empty when home-only. */
  surrogateClinicIds: string[]
  /** Which clinic the supervisor is currently administering (Settings/ClinicPanel + SupervisorDrawer).
   * In-memory only (no persistence) — defaults to clinic_id on every load.
   * Server doesn't trust this — it gates by role + auth_clinic_ids(). */
  supervisingClinicId: string | null
  isDevRole: boolean
  isSupervisorRole: boolean
  isProviderRole: boolean
  isPasswordRecovery: boolean
  /**
   * True while any LockGate overlay is up. Set by LockGate, read by
   * PasswordResetOverlay so the two recovery surfaces are mutually exclusive:
   * behind a lock the reset is owned by RecoveryPasswordSetScreen, which grants
   * no app access and does not preserve the vault.
   */
  lockActive: boolean
  /** True for newly approved accounts that haven't set a permanent password yet. */
  needsPasswordSetup: boolean
  /**
   * True when localSession exists but the Supabase session is dead and silent
   * restore failed. Prompts the SessionReauthScreen overlay.
   */
  needsReauth: boolean
  /** Clinic-level note content (merged with user-level in consumers). */
  clinicTextExpanders: TextExpander[]
  clinicPlanOrderTags: UserTypes['planOrderTags'] | null
  clinicPlanInstructionTags: string[] | null
  clinicPlanOrderSets: UserTypes['planOrderSets'] | null
  deviceRole: DeviceRole | null
  /** Persistent local session — survives Supabase token expiry. Cleared only on deliberate logout. */
  localSession: LocalSession | null
  /** True once critical-path init (Signal + profile) completes. Starts true for returning users. */
  sessionReady: boolean
  /** True once Signal Protocol bundle is initialized. False only during first-login init. */
  signalReady: boolean
  /**
   * True when the vault drain bailed because the password-derived wrapping key
   * wasn't cached (live-session resume with no persisted key) AND messages are
   * actually waiting. Drives the blocking PasswordLockScreen reason="vault" re-auth
   * gate in LockGate.
   */
  vaultKeyPromptNeeded: boolean
}

interface AuthActions {
  /** Set up auth listener. Returns cleanup function. */
  init: () => () => void
  continueAsGuest: () => void
  signOut: () => Promise<void>
  /** Merge fields into the in-memory profile and persist to localStorage. No network. */
  patchProfile: (fields: Partial<UserTypes>) => void
  /** Re-fetch profile from Supabase and update store. */
  refreshProfile: (opts?: { provisionVaults?: boolean }) => Promise<void>
  /** Clear the password recovery flag (after user sets their password). */
  setPasswordRecovery: (value: boolean) => void
  /** Clear the first-time password setup flag (after new user sets their password). */
  setNeedsPasswordSetup: (value: boolean) => void
  /** Clear the reauth flag (e.g. after guest continuation). */
  clearNeedsReauth: () => void
  /** Set the vault-unlock prompt flag (cleared by the banner after a successful unlock). */
  setVaultKeyPromptNeeded: (value: boolean) => void
  /** Set the supervisor's active clinic context. No-op if id is not in caller's reach. */
  setSupervisingClinic: (clinicId: string) => void
  /** Track whether a lock overlay is up. LockGate owns this. */
  setLockActive: (value: boolean) => void
  /**
   * Destroy this browser's local identity WITHOUT touching the live Supabase
   * session, for the account-switch path where a foreign auth link has already
   * replaced the token. signOut() cannot be used there: its server-side cleanup
   * (unregisterDevice / deleteKeyBundle / primaryLogoutAll / createBackup) is
   * keyed on the outgoing user but authenticated with whatever token is live, so
   * it would fire the incumbent's cleanup as the incoming account. The incumbent's
   * server-side device rows are deliberately left stale.
   */
  discardLocalIdentity: () => Promise<void>
}

// ---- Local Session helpers ----

/** Module-level flag: true only during deliberate user-initiated sign-out.
 *  Lives in JS memory only — cannot be spoofed across sessions. */
let _userInitiatedSignOut = false
let _pendingSignOutCleanup: Promise<void> | null = null

/** Which user the login pipeline in handleSignedIn last ran for, and when.
 *  auth-js emits SIGNED_IN on every hidden->visible tab change
 *  (_recoverAndRefresh) and once more at boot beside INITIAL_SESSION; without
 *  this the full pipeline (profile, Signal init, vault provisioning, backup
 *  restore) re-ran on each resume, ~20 requests apiece. Resume drains are owned
 *  by useSignalMessages (visibility / SUBSCRIBED / online), live profile edits by
 *  useProfileRealtime, so a same-user repeat only needs the token bookkeeping,
 *  unless the device sat unrefreshed long enough to be reaped (see
 *  PIPELINE_STALE_GAP_MS). Memory-only on purpose: a cold page load has none of the pipeline's
 *  in-memory state and must always run it. Cleared on sign-out and on a failed
 *  or unconfirmed Signal init so the next auth event retries. */
let _pipelineRun: { userId: string; at: number } | null = null
/** Long-lived tabs still re-run the pipeline this often, so the OTP top-up and
 *  signed-pre-key rotation checks in initSignalBundle keep firing. */
const PIPELINE_RERUN_MS = 6 * 60 * 60 * 1000
/** A resume whose device rows went this long without a heartbeat re-runs the
 *  pipeline: the 30-min stale-device reapers may have deleted this device's
 *  user_devices row and key bundle (personal linked and clinic), and only the
 *  pipeline re-registers them. 5 min under the TTL for reaper/clock slack. */
const PIPELINE_STALE_GAP_MS = 25 * 60 * 1000

/** Sync load from localStorage for instant hydration (prevents login screen flash).
 *  Exported so the boot-time auth-link exchange can name the incumbent account
 *  before it spends the token (App.tsx). */
export function loadLocalSessionSync(): LocalSession | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY)
    if (raw && !raw.startsWith('enc:')) {
      return JSON.parse(raw) as LocalSession
    }
  } catch { /* ignore */ }
  return null
}

/** Persist local session to both secureStorage (encrypted) and localStorage (plaintext backup). */
function persistLocalSession(ls: LocalSession) {
  secureSet(LOCAL_SESSION_KEY, JSON.stringify(ls)).catch(() => {})
  try { localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(ls)) } catch { /* ignore */ }
}

/** Remove local session from all storage layers. */
function clearLocalSessionStorage() {
  secureRemove(LOCAL_SESSION_KEY).catch(() => {})
  try { localStorage.removeItem(LOCAL_SESSION_KEY) } catch { /* ignore */ }
}

// ---- Profile helpers ----

/** Sync initial load: reads legacy plaintext from localStorage for instant render.
 *  New sessions start empty until the async encrypted read completes. */
function loadProfileFromStorage(): UserTypes {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    // Only read plaintext legacy entries (encrypted entries start with 'enc:')
    if (saved && !saved.startsWith('enc:')) {
      return JSON.parse(saved) as UserTypes
    }
  } catch { /* ignore */ }
  return {}
}

/** Async load from encrypted storage (secureStorage). */
async function loadProfileFromSecureStorage(): Promise<UserTypes | null> {
  try {
    const saved = await secureGet(STORAGE_KEY)
    if (saved) return JSON.parse(saved) as UserTypes
  } catch { /* ignore */ }
  return null
}

/** Persist profile to encrypted storage and remove any plaintext remnant. */
function saveProfileToStorage(profile: UserTypes) {
  secureSet(STORAGE_KEY, JSON.stringify(profile)).catch(() => {})
  // Remove any legacy plaintext entry
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
}

function clearProfileStorage() {
  secureRemove(STORAGE_KEY).catch(() => {})
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
}

// ---- App-content (note-blocks) egress cache ----
//
// The note-blocks JSONB (text expanders / plan tags / order sets / provider
// templates) is large and rarely changes between sessions, but was refetched in
// full on every session-init. We now version-gate it: profiles/clinics carry an
// `app_content_version` bumped ONLY when those columns change (DB trigger). The
// client caches the last-seen version + blob here (plain localStorage — this is
// operational, non-PHI text, already exported as plaintext elsewhere) and skips
// the heavy column fetch when the server version matches. Wiped on signout by
// the blanket localStorage.clear().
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
  } catch { /* ignore */ }
  return {}
}
function saveAppContentCache(cache: AppContentCache) {
  try { localStorage.setItem(APP_CONTENT_CACHE_KEY, JSON.stringify(cache)) } catch { /* ignore */ }
}

/** Assign cached note-blocks onto a profile, mirroring the `!= null` guards of
 *  the live parse (a null field means "none stored", leave it undefined). */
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

// ---- Roles helpers ----

/** Sync load from localStorage for instant hydration of role-gated features. */
function loadRolesFromStorage(): CachedRoles | null {
  try {
    const raw = localStorage.getItem(ROLES_STORAGE_KEY)
    if (raw && !raw.startsWith('enc:')) {
      return JSON.parse(raw) as CachedRoles
    }
  } catch { /* ignore */ }
  return null
}

/** Async load from encrypted storage. */
async function loadRolesFromSecureStorage(): Promise<CachedRoles | null> {
  try {
    const raw = await secureGet(ROLES_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as CachedRoles
  } catch { /* ignore */ }
  return null
}

/** Persist roles to encrypted storage and localStorage (for sync hydration on next open). */
function saveRolesToStorage(cached: CachedRoles) {
  const json = JSON.stringify(cached)
  secureSet(ROLES_STORAGE_KEY, json).catch(() => {})
  try { localStorage.setItem(ROLES_STORAGE_KEY, json) } catch { /* ignore */ }
}

function clearRolesStorage() {
  secureRemove(ROLES_STORAGE_KEY).catch(() => {})
  try { localStorage.removeItem(ROLES_STORAGE_KEY) } catch { /* ignore */ }
}

/**
 * Fetch a full profile from Supabase for the given user ID.
 * Returns the UserTypes profile and the roles array.
 */
async function fetchProfileFromSupabase(userId: string): Promise<{ profile: UserTypes; roles: string[]; clinicId: string | null; surrogateClinicIds: string[]; loanReadOk: boolean; needsPasswordSetup: boolean; clinicTextExpanders: TextExpander[] | null; clinicPlanOrderTags: UserTypes['planOrderTags'] | null; clinicPlanInstructionTags: string[] | null; clinicPlanOrderSets: UserTypes['planOrderSets'] | null }> {
  const profile: UserTypes = {}
  let roles: string[] = []
  let clinicId: string | null = null
  let surrogateClinicIds: string[] = []
  // Confidence flag for the loan read — membership eviction must NOT fire on a
  // failed/partial loan fetch (would falsely evict a still-valid loan clinic).
  let loanReadOk = true
  let clinicContentVer = 0
  let needsPasswordSetup = false
  let clinicTextExpanders: TextExpander[] | null = null
  let clinicPlanOrderTags: UserTypes['planOrderTags'] | null = null
  let clinicPlanInstructionTags: string[] | null = null
  let clinicPlanOrderSets: UserTypes['planOrderSets'] | null = null

  // Version-gated app-content cache (see helpers above). Loaded once; the heavy
  // note-blocks columns are fetched only when the server version diverges.
  const appCache = loadAppContentCache()
  let appCacheDirty = false

  // Fetch core profile + clinic name.
  // Disambiguate the embedded clinic relation by FK name — profiles now has
  // two FKs to clinics (clinic_id + surrogate_clinic_id) and PostgREST
  // refuses to resolve `clinics(name)` when multiple FKs target the same table.
  // Note-blocks columns (text_expanders / plan_* / provider_note_templates) are
  // intentionally NOT selected here — they're version-gated below via
  // app_content_version so the large JSONB only rides the wire when it changed.
  // The home clinic's app_content_version and the loan rows are embedded so the
  // profile load is one request, not three. The loans embed needs the FK hint
  // (profile_clinic_loans has two FKs to profiles: user_id and created_by).
  const PROFILE_SELECT = 'first_name, last_name, middle_initial, credential, component, rank, uic, roles, clinic_id, surrogate_clinic_id, sub_cluster_id, clinic:clinics!profiles_clinic_id_fkey(name, app_content_version), loans:profile_clinic_loans!profile_clinic_loans_user_id_fkey(clinic_id, created_at, clinic:clinics(name)), ack_version_accepted, notify_dev_alerts, notify_calendar_assignments, notify_tracking_board, app_content_version, needs_password_setup, favorite_medications, overview_widgets, theme, swipe_actions, allow_calls, seed_algorithm_note, avatar_id, avatar_blob, avatar_ref, note_template_clinic_ids'
  const { data, error: fetchError } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', userId)
    .single()

  if (fetchError) {
    // Surface the failure instead of silently leaving the store empty.
    // Common cause: schema/embedded-resource changes (multiple FKs to same table).
    console.error('fetchProfileFromSupabase failed:', fetchError.message)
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
    // Intra-clinic sub-cluster (platoon/squad). null = HQ bucket. Render-only lens.
    profile.subClusterId = ((data as Record<string, unknown>).sub_cluster_id as string | null) ?? null
    // Avatar lives on the same row. Map with ?? null (not undefined) so a loaded
    // profile with no avatar is distinguishable from "not loaded yet" (undefined).
    profile.avatarId = ((data as Record<string, unknown>).avatar_id as string | null) ?? null
    profile.avatarBlob = (((data as Record<string, unknown>).avatar_ref ?? (data as Record<string, unknown>).avatar_blob) as AvatarBlob | null) ?? null
    // Template-source subscriptions (loaned users pick which clinics' note content
    // they merge). Folded into PROFILE_SELECT — the column is present on both
    // backends — so it no longer costs a second GET /profiles per login. `!= null`
    // guard keeps it a no-op if a row somehow lacks the field (→ home-only default).
    const noteTemplateIds = (data as Record<string, unknown>).note_template_clinic_ids as string[] | null | undefined
    if (noteTemplateIds != null) profile.noteTemplateClinicIds = noteTemplateIds

    // Active loan clinics come from the embedded `loans` (oldest first).
    // Falls back to the legacy single-slot profiles.surrogate_clinic_id when
    // there are none. A non-array embed means the loans weren't readable, which
    // must not be mistaken for "no loans" (loanReadOk gates membership-loss
    // handling in refreshProfile).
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

    // PIN hydration. The hash lives in profile_pins (own-row RLS), not on profiles,
    // because profiles rows are readable by clinic peers and a 4-digit PIN cracks
    // offline.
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
    if (sec.favorite_medications != null) profile.favoriteMedications = sec.favorite_medications as string[]
    if ('overview_widgets' in sec) profile.overviewWidgets = sec.overview_widgets as UserTypes['overviewWidgets']
    if (typeof sec.theme === 'string') profile.theme = sec.theme
    if (sec.swipe_actions != null) profile.swipeActions = sec.swipe_actions as UserTypes['swipeActions']
    profile.allowCalls = sec.allow_calls !== false // default true when null/undefined
    profile.seedAlgorithmNote = sec.seed_algorithm_note === true // default false when null/undefined
    if (sec.needs_password_setup === true) needsPasswordSetup = true

    // ── Personal note-blocks (version-gated) ──────────────────────────────
    // The version rode in on the main select (no extra round trip). Fetch the
    // heavy columns only when it diverges from the cache; else serve cached.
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
        // Fetch failed — fall back to (stale) cache rather than blank the fields.
        applyProfileAppContent(profile, cachedP)
      }
    }
  }

  // ── Clinic-level note-blocks (version-gated) ────────────────────────────
  // The version rode in on the profile select's clinic embed; the heavy columns
  // are fetched only on a cache miss. This also
  // adds cross-session caching for clinic content, which was refetched every init.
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
        // Fetch failed — fall back to (stale) cache.
        clinicTextExpanders = cachedC.textExpanders
        clinicPlanOrderTags = cachedC.planOrderTags
        clinicPlanInstructionTags = cachedC.planInstructionTags
        clinicPlanOrderSets = cachedC.planOrderSets
      }
    }
  }

  if (appCacheDirty) saveAppContentCache(appCache)

  // (note_template_clinic_ids is now read as part of PROFILE_SELECT above.)

  return { profile, roles, clinicId, surrogateClinicIds, loanReadOk, needsPasswordSetup, clinicTextExpanders, clinicPlanOrderTags, clinicPlanInstructionTags, clinicPlanOrderSets }
}

/**
 * Provision the clinic-vault persona for a set of clinic ids: derive the wrapping
 * key, ensure the vault peer exists, drain unread, and register this browser as a
 * clinic linked device. Idempotent per clinic (safe to re-run).
 *
 * Called from TWO paths:
 *  - Login (handleSignedIn) with publishReconcile:true — the drain is authoritative
 *    truth for the calendar drop-stale prune.
 *  - Mid-session (refreshProfile) when a supervisor transfer / loan add grows the
 *    reachable set, with publishReconcile:false — APPEND-ONLY. A mid-session drain
 *    must never arm the prune: it would blank the warm calendar behind it and, for
 *    a single newly-gained clinic, wrongly drop every other clinic's cached events
 *    (they aren't in this partial live-id union).
 *
 * Without the mid-session call a supervisor-transferred user keeps their new
 * clinic_id but has no vault key for it until next login — calendar/roster/property/
 * clinic-messages all decrypt to nothing (the "unusable while transferring" gap).
 */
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
        // Clinic exists but has no key — skip; don't block other clinics.
        continue
      }

      // Derive wrapping key + ensure vault peer + drain unread.
      // Per-clinic key cache means dual membership doesn't conflict.
      // One vault-row read feeds all three steps. On a failed read pass nothing,
      // so each step re-reads and keeps its own fail-closed handling.
      const vaultRead = await readClinicVaultRow(cId)
      const knownRow = vaultRead.ok ? vaultRead.data : undefined
      await deriveAndCacheClinicVaultKey(cId, clinicRow.encryption_key, knownRow)
      await ensureClinicVaultExists(cId, clinicRow.encryption_key, knownRow)
      await processClinicVaultMessages(cId, {
        publishReconcile: opts.publishReconcile,
        vaultRow: knownRow ?? undefined,
      })

      // Register this browser as a clinic linked device. clinicDeviceId is
      // `clinic-{userId}-{personalDeviceId}` — same value across clinics. The
      // same device gets a row under each clinic's user_id.
      const { clinicDeviceId } = await initClinicDeviceBundle(userId, cId, deviceId)
      useMessagingStore.getState().setClinicDeviceId(clinicDeviceId)
      updateHeartbeatClinicDevice(cId, clinicDeviceId)
      updateCleanupClinicDeviceId(clinicDeviceId)

      // Server-side TTL cleanup of stale clinic devices (per clinic)
      cleanupStaleClinicDevices(cId).catch(() => {})
    } catch (e) {
      anyFailed = true
      console.error(`Clinic vault init failed for ${cId}:`, e)
    }
  }
  return { anyFailed }
}

export const useAuthStore = create<AuthState & AuthActions>()((set, get) => {
  const handleSignedOut = (wasPrimary: boolean) => {
    // Both branches stop the heartbeat, so the restore's SIGNED_IN must re-run
    // the full pipeline.
    _pipelineRun = null
    // ---- Involuntary sign-out (token expiry, iOS background kill) ----
    // Preserve local session and all local data. Only clear the Supabase
    // user object so sync pauses. The app remains usable offline.
    // If online with a valid local session, try to silently restore; if that
    // fails, surface the reauth overlay so the user can re-authenticate.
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

    // ---- Deliberate sign-out: full destructive cleanup ----
    _userInitiatedSignOut = false
    stopHeartbeat()
    // Drop the cached device role so a different account on this browser can't
    // inherit a stale 'primary'. (Involuntary sign-out above returns early and
    // keeps it — that's the flaky/offline path we want to preserve through.)
    clearPersistedDeviceRole()

    // NOTE: Supabase key cleanup (unregisterDevice + deleteKeyBundle) is done
    // in signOut() BEFORE the auth token is invalidated.  By this point the
    // token is already dead, so we only clear local state here.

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
      needsReauth: false,
      vaultKeyPromptNeeded: false,
      isPasswordRecovery: false,
    })
    writePwResetPending(false)
    clearLocalSessionStorage()
    clearProfileStorage()
    clearRolesStorage()
    removePin()
    removeBiometric()
    clearPasswordVerification().catch(() => {})
    clearServiceWorkerCaches().catch(() => {})

    // Clear vault wrapping key
    clearVaultKey()
    resetVaultCursor()
    clearClinicVaultKey()
    clearSystemIdentity()
    // Clear clinic device in-memory cache (IDB destruction handled below per device role)
    import('../lib/signal/clinicKeyManager').then(m => m.clearClinicIdentityCache()).catch(() => {})
    // Aggressively clear backup state first (detaches onMessageSaved callback)
    clearBackupKey()
    // Clear in-memory session cache
    clearAllSessions()
    // Clear clinic encryption key cache
    clearKeyStore().catch(() => {})

    // Calendar events IDB: clear events but PRESERVE tombstones across both
    // logout types. Tombstones prevent vault replay from resurrecting deleted
    // events — destroying the DB wipes them, creating a resurrection vector.
    clearCalendarEvents().catch(() => {})
    clearAllPendingVaultSends().catch(() => {})

    // Same contract for map overlays. The projection (offlineDb mapOverlays)
    // is wiped by clearAllUserData below; overlay tombstones live in the
    // adtmc-map-overlay-events DB and must be preserved across logout.
    clearAllPendingOverlaySends().catch(() => {})

    // Same contract for property: the projections (offlineDb propertyItems /
    // propertyLocations / custodyLedger / propertyDiscrepancies / locationTags)
    // are wiped by clearAllUserData below; property tombstones live in the
    // adtmc-property-events DB and must be preserved across logout.
    clearAllPendingPropertySends().catch(() => {})
    clearAllPendingAuditSends().catch(() => {})

    // Wipe in-memory messaging state. clearAll() resets conversations,
    // unreadCounts, peerProfiles, etc. — without this, a subsequent signIn
    // (same browser, different account) merges the prior account's
    // peerProfiles into the new account's hydration (see hydrateFromIdb).
    import('./useMessagingStore').then(m => m.useMessagingStore.getState().clearAll()).catch(() => {})

    // IDB cleanup is awaited by signOut() before it resolves, preventing a
    // subsequent signIn from racing leftover account-A data into account-B
    // hydration (shared DB names — see MESSAGE_DB_NAME). The promise is
    // stored on _pendingSignOutCleanup; signOut() awaits it post-auth.signOut.
    _pendingSignOutCleanup = (async () => {
      if (wasPrimary) {
        // Primary logout: destroy entire IDB databases (nuke containers + encryption key).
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
            try { indexedDB.deleteDatabase(dbName(dbNames[i])) } catch { /* last resort */ }
          }
        })
      } else {
        // Linked/provisional logout: purge data from stores but keep
        // database containers and the device encryption key intact.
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
            try { indexedDB.deleteDatabase(dbName(dbNames[i])) } catch { /* last resort */ }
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

    // Aggressively wipe browser storage, but preserve keys that should survive
    // sign-out: FCM token (so push subscriptions survive involuntary SIGNED_OUT
    // events, e.g. iOS PWA kills) and theme (user appearance preference is
    // device-level, not account-level).
    const fcmToken = localStorage.getItem('adtmc_fcm_token')
    const savedTheme = localStorage.getItem('theme')
    const diagLog = localStorage.getItem('diag_log')
    try { localStorage.clear() } catch { /* ignore */ }
    try { sessionStorage.clear() } catch { /* ignore */ }
    if (fcmToken) {
      try { localStorage.setItem('adtmc_fcm_token', fcmToken) } catch { /* ignore */ }
    }
    if (savedTheme) {
      try { localStorage.setItem('theme', savedTheme) } catch { /* ignore */ }
    }
    if (diagLog) {
      try { localStorage.setItem('diag_log', diagLog) } catch { /* ignore */ }
    }
  }

  const handleSignedIn = (userId: string, session: { access_token: string }, event: string) => {
    // Detect password recovery flow (user verified a recovery OTP). We treat this
    // as a REAL login — the pipeline below (shared with SIGNED_IN/INITIAL_SESSION)
    // runs in full so sessionReady/signalReady resolve and the user lands in the
    // app. The only extra is a persisted flag that drives the non-blocking
    // PasswordResetOverlay; it survives refresh until the user sets a new password.
    if (event === 'PASSWORD_RECOVERY') {
      writePwResetPending(true)
      set({ isPasswordRecovery: true })
    }
    // Keep cleanup handler's token in sync for pagehide
    if (session.access_token) {
      updateCleanupToken(session.access_token)
    }
    // Persist Supabase auth to IDB for service worker (sign-in + token refresh)
    if (session.access_token) {
      const url = import.meta.env.VITE_SUPABASE_URL as string
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
      persistSupabaseAuth(url, session.access_token, anonKey).catch(() => {})
    }
    // Update local session lastVerifiedAt on any successful auth event (including token refresh)
    const currentLS = get().localSession
    if (currentLS) {
      const updated = { ...currentLS, lastVerifiedAt: new Date().toISOString() }
      set({ localSession: updated })
      persistLocalSession(updated)
    }
    // Fetch profile and initialize Signal on sign-in or session resume.
    // PASSWORD_RECOVERY runs the same pipeline so a recovery login is a full,
    // usable session (no stuck "Loading profile…" gate) — the reset is then
    // surfaced non-blockingly via PasswordResetOverlay, not a blocking screen.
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
      // Login owns clinic-vault provisioning below (with the calendar-replay
      // prune). Tell refreshProfile to skip its mid-session provisioning so the
      // two don't race / double-drain on the same login.
      const profileP = get().refreshProfile({ provisionVaults: false })
      // Barcode key alongside the profile, not behind it: refreshProfile only
      // reaches its own prefetch after the profile fetch succeeds, so a failed
      // profile fetch on lie-fi would leave the first decode with no key.
      prefetchBarcodeKey().catch(() => {})

      // Initialize Signal Protocol keys independently of profile fetch.
      // Signal init runs in the background — the app unlocks after profile only.
      // Messaging surfaces read `signalReady` to show a subtle init state.
      initSignalBundle(userId).then(async initResult => {
        diag('boot', `signal init role=${initResult?.role ?? 'null'} hasPrimary=${initResult?.hasPrimary ?? 'n/a'}`)
        if (initResult) {
          // role === null means registration was unconfirmed (e.g. flaky connection).
          // Don't overwrite a known deviceRole or flip cleanup-isPrimary — doing so
          // is what false-fired the provisional install modal on bad cell service.
          if (initResult.role) {
            set({ deviceRole: initResult.role, signalReady: true })
            updateCleanupIsPrimary(initResult.role === 'primary')
          } else {
            set({ signalReady: true })
            // Unconfirmed registration: let the next auth event retry it.
            _pipelineRun = null
          }
          startHeartbeat(userId, initResult.deviceId)
          updateCleanupDeviceId(initResult.deviceId)

          // Create or update the persistent local session
          const ls: LocalSession = {
            userId,
            email: get().user?.email ?? get().localSession?.email ?? '',
            deviceId: initResult.deviceId,
            createdAt: get().localSession?.createdAt ?? new Date().toISOString(),
            lastVerifiedAt: new Date().toISOString(),
          }
          set({ localSession: ls })
          persistLocalSession(ls)

          // Personal vault inbox: no login drain. Every device reads its vault
          // tail from its own cursor (useSignalMessages), restore-first.

          // Initialize clinic vault devices (clinic persona — parallel to personal vault).
          // Iterates assigned + surrogate so a loaned medic sees both clinics overlaid.
          // Await profile so clinic ids are available on new devices (no localStorage cache).
          try { await profileP } catch { /* profile may have failed — ids may still be cached */ }

          // System-identity reply drain (dev-only). Fires once profile resolves
          // so isDevRole is known. ensureSystemIdentity self-gates on the
          // is_dev() RPC, so a non-dev call short-circuits to err without RLS
          // damage — the explicit role check just skips the work entirely.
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
              // Reset the vault-replay gate before draining. Cache-first paint
              // (useCalendarSync) owns `hydrated` now and is NOT reset here —
              // logout already clears it, and resetting it mid-session would
              // re-blank a warm calendar behind the drain.
              useCalendarStore.setState({ vaultReplayDone: false })

              // Every clinic drain is now snapshot + tail (authoritative truth),
              // so always arm the reconcile accumulator with [] — each clinic's
              // healthy drain appends its resolved live ids; a partial/unhealthy
              // drain poisons it to null (no prune). No per-device cursor / mode.
              useCalendarStore.getState().setFullReplayLiveIds([])

              // Login owns the calendar prune — publishReconcile:true.
              const { anyFailed } = await provisionClinicVaults(
                userId, initResult.deviceId, clinicIds, { publishReconcile: true },
              )

              // Unlock calendar after all clinics drained. Surface partial failures.
              if (anyFailed) {
                useCalendarStore.setState({ hydrationError: true })
                // A clinic that never drained isn't in the live-id union, so the
                // prune would wrongly drop its cached events — disable it.
                useCalendarStore.getState().setFullReplayLiveIds(null)
              }
              useCalendarStore.setState({ vaultReplayDone: true })
            })()
          } else {
            // No clinic — no vault to replay; unlock calendar immediately.
            // No full drain ran, so there is no authoritative set to prune by.
            useCalendarStore.getState().setFullReplayLiveIds(null)
            useCalendarStore.setState({ vaultReplayDone: true })
          }

          // Initialize LoRa mesh subsystem (lazy — no-ops if flag is off)
          initLoRaMesh(userId).catch(() => {})

          // Server-side encrypted backup: restore first — the vault inbox waits
          // on it to seed a new device's cursor from the snapshot watermark.
          // All device roles restore so conversations survive logout/re-login.
          restoreBackup(userId)
            .catch(() => {})
            .finally(() => scheduleBackup(userId))
        } else {
          _pipelineRun = null
        }
      }).catch(e => {
        _pipelineRun = null
        diag('error', 'signal init failed', e)
        set({ signalReady: true }) // Mark ready even on failure — don't block UI permanently
        // Signal init failed — no trustworthy full-replay set, so never prune.
        useCalendarStore.getState().setFullReplayLiveIds(null)
        useCalendarStore.setState({ vaultReplayDone: true })
      })

      // Progressive unlock: first login gates UI on profile only (not Signal).
      // Guard on sessionReady directly rather than isFirstSession — localSession can
      // be pre-populated by the async secureGet in init() before INITIAL_SESSION fires,
      // causing isFirstSession to incorrectly evaluate false and leaving the loader stuck.
      if (!get().sessionReady) {
        profileP.finally(() => {
          if (!get().sessionReady) set({ sessionReady: true })
        })
        // Safety net: never block the UI longer than 5 seconds
        setTimeout(() => {
          if (!get().sessionReady) set({ sessionReady: true })
        }, 5_000)
      }
    }
  }

  const cachedRoles = loadRolesFromStorage()

  const hasLocalSession = !!loadLocalSessionSync()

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
  needsReauth: false,
  vaultKeyPromptNeeded: false,

  init: () => {
    // Hydrate local session from encrypted storage (upgrade over sync localStorage read)
    secureGet(LOCAL_SESSION_KEY).then(raw => {
      if (raw) {
        try {
          const ls = JSON.parse(raw) as LocalSession
          set({ localSession: ls })
        } catch { /* ignore corrupt data */ }
      }
    }).catch(() => {})

    // Hydrate profile from encrypted storage (fast, runs before Supabase fetch)
    loadProfileFromSecureStorage().then(cached => {
      if (cached && Object.keys(cached).length > 0) {
        const current = get().profile
        // Only hydrate if the sync load returned empty
        if (Object.keys(current).length === 0) {
          set({ profile: cached })
        }
      }
    }).catch(() => {})

    // Hydrate roles from encrypted storage (upgrade over sync localStorage read)
    loadRolesFromSecureStorage().then(cached => {
      if (cached) {
        const currentRoles = get().roles
        // Only hydrate if the sync load returned empty
        if (currentRoles.length === 0) {
          set({
            roles: cached.roles,
            clinicId: cached.clinicId,
            surrogateClinicIds: cached.surrogateClinicIds ?? [],
            supervisingClinicId: get().supervisingClinicId ?? cached.clinicId,
            isDevRole: cached.isDevRole,
            isSupervisorRole: cached.roles.includes('supervisor'),
            isProviderRole: cached.roles.includes('provider'),
          })
        }
      }
    }).catch(() => {})

    // Register browser-mode cleanup (no-ops if PWA)
    registerSessionCleanup()

    const applyAuthEvent = (event: string, session: Session | null) => {
      if (event === 'SIGNED_OUT') {
        // Capture role BEFORE clearing state (handleSignedOut nulls it)
        const wasPrimary = get().deviceRole === 'primary'
        handleSignedOut(wasPrimary)
      } else if (session?.user) {
        set({ user: session.user, isGuest: false, needsReauth: false })
        handleSignedIn(session.user.id, session, event)
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      diag('boot', `auth ${event} session=${!!session} localSession=${!!get().localSession}`)
      // Released before the gate check so a held link still paints its own screen
      // instead of parking the app on the loading gate until LockGate's timeout.
      if (event === 'INITIAL_SESSION') set({ loading: false })

      // An auth-email link opened on a browser that already holds a DIFFERENT
      // account must not reach the store: nothing here compares the incoming user
      // to localSession, so accepting it would run handleSignedIn against the
      // incumbent's IDB. The gate parks the event until the user chooses, then
      // either replays it or discards it. See lib/authLinkGate.ts.
      if (deferWhileHolding(() => applyAuthEvent(event, session))) return
      applyAuthEvent(event, session)

      if (event === 'INITIAL_SESSION' && !session) {
        // No active session on app open — check if we can restore from localSession
        const ls = get().localSession
        if (ls && navigator.onLine) {
          attemptSilentRestore(ls).then(result => {
            if (result === 'needs-reauth') set({ needsReauth: true })
          })
        }
      }
    })

    // Visibility-change safety net: if the app resumes with a dead session that
    // didn't fire SIGNED_OUT (e.g. token expired while the tab was hidden and
    // Supabase's internal refresh already gave up), catch it here.
    // Also on 'online': an involuntary sign-out while offline (or a refresh
    // that hit a captive portal) returns 'retry' and leaves the refresh token
    // intact — reconnecting is the moment to try again.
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
    // Force-delete keys from Supabase BEFORE signing out.
    // After signOut the auth token is dead and these calls would fail silently.
    const userId = get().user?.id
    const role = get().deviceRole
    if (userId) {
      try {
        // Remove this device's push subscription (browser + Supabase row)
        await unsubscribeFromPush().catch(() => {})

        if (role === 'primary') {
          // Primary logout: flush a final backup so conversations survive re-login
          await createBackup(userId).catch(() => {})
          // Then destroy all linked devices + sessions
          await primaryLogoutAll()
        }
        // Then clean up own device (both primary and linked)
        const deviceId = await getLocalDeviceId()
        if (deviceId) {
          const cleanups: Promise<unknown>[] = [
            unregisterDevice(userId, deviceId),
            deleteKeyBundle(userId, deviceId),
          ]
          // Also clean up clinic device registration + key bundle for every clinic
          // the user belongs to (assigned + surrogate). Same clinicDeviceId across
          // clinics; one registration row per clinic.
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
        // Best-effort — continue with sign-out even if cleanup fails
      }
    }

    await supabase.auth.signOut({ scope: 'local' })
    // onAuthStateChange → handleSignedOut clears local state and kicks off
    // IDB cleanup, storing the promise on _pendingSignOutCleanup. Await it
    // so a subsequent signIn (same browser, different account) can't race
    // residual rows into the wrong user's hydration. Shared DB names make
    // this race a cross-account data-leak vector — see MESSAGE_DB_NAME.
    if (_pendingSignOutCleanup) {
      try { await _pendingSignOutCleanup } catch { /* allSettled inside, but be defensive */ }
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
    // handleSignedOut's deliberate branch is purely local — every server call
    // lives in signOut() above, which is why this can reuse the event without
    // firing the outgoing user's device cleanup as the incoming account.
    // The caller must drop the link gate first, or the SIGNED_OUT that drives
    // the wipe is parked instead of applied.
    _userInitiatedSignOut = true
    await supabase.auth.signOut({ scope: 'local' })
    if (_pendingSignOutCleanup) {
      try { await _pendingSignOutCleanup } catch { /* allSettled inside, but be defensive */ }
      _pendingSignOutCleanup = null
    }
  },

  setSupervisingClinic: (clinicId) => {
    const { clinicId: assigned, surrogateClinicIds: surrogates } = get()
    if (clinicId !== assigned && !surrogates.includes(clinicId)) return
    set({ supervisingClinicId: clinicId })
    // Cache the key for the cluster now, while the toggle is a deliberate online
    // act. Audit events are sealed with the SUPERVISING clinic's key, so without
    // this the first grade in a loaned cluster is the thing that discovers the
    // key is missing — and a supervisor grading in a bay with no signal has no
    // way to fetch it then.
    void prefetchClinicKey(clinicId)
    invalidate('clinics', 'users', 'training', 'calendar')
  },

  refreshProfile: async (opts) => {
    const provisionVaults = opts?.provisionVaults ?? true
    const user = get().user
    if (!user) return

    // Prior reachable membership (from the last persisted roles blob) — diffed
    // below to detect clusters the user was removed from while away, and clusters
    // newly gained (supervisor transfer / loan add) that need vault provisioning.
    const prevMembership = loadRolesFromStorage()

    try {
      const { profile, roles, clinicId, surrogateClinicIds, loanReadOk, needsPasswordSetup, clinicTextExpanders, clinicPlanOrderTags, clinicPlanInstructionTags, clinicPlanOrderSets } = await fetchProfileFromSupabase(user.id)
      // Keep supervisingClinicId valid against the new reach. If the prior choice
      // is no longer reachable (loan ended, home clinic changed), fall back to
      // the assigned clinic.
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
        needsPasswordSetup,
        clinicTextExpanders: clinicTextExpanders ?? [],
        clinicPlanOrderTags: clinicPlanOrderTags ?? null,
        clinicPlanInstructionTags: clinicPlanInstructionTags ?? null,
        clinicPlanOrderSets: clinicPlanOrderSets ?? null,
      })
      saveProfileToStorage(profile)
      saveRolesToStorage({ roles, clinicId, surrogateClinicIds, isDevRole: roles.includes('dev') })

      // Clean-break eviction: any clinic we previously had local data for that is
      // no longer reachable means the user was removed from that cluster. RLS has
      // already cut server access; nuke the device-side cluster cache so nothing
      // stale lingers. Guarded so a failed/partial profile read never triggers a
      // false eviction: require a real home clinic (home is NOT NULL — null means
      // the read failed), a trustworthy loan read, and a prior membership to diff.
      if (clinicId && loanReadOk && prevMembership) {
        const nextReach = new Set<string>([clinicId, ...surrogateClinicIds])
        const dropped = [prevMembership.clinicId, ...(prevMembership.surrogateClinicIds ?? [])]
          .filter((id): id is string => !!id && !nextReach.has(id))
        if (dropped.length > 0) {
          const { evictClinicData } = await import('../lib/clinicEviction')
          for (const id of dropped) {
            await evictClinicData(id).catch(() => { /* best-effort per clinic */ })
          }
        }
      }

      // Mid-session vault provisioning for NEWLY reachable clusters. When a
      // supervisor transfers/loans this user, useProfileRealtime fires a
      // refreshProfile — but state alone doesn't derive the new clinic's vault
      // key, so its calendar/roster/property/messages stay undecryptable until
      // next login. Provision the gained clusters here, APPEND-ONLY (login owns
      // the prune). Skipped when handleSignedIn is the caller (it provisions with
      // the reconcile). Guarded on deviceId (mid-session localSession) and a real
      // home clinic: a PCS to ZERO clusters (abandon → clinicId null) has nothing
      // to provision — the app stays usable on personal data + empty clinic
      // surfaces, not a hung shell.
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
                // Fresh clinic data landed in the store via the drain — nudge
                // dependent surfaces to re-read.
                invalidate('clinics', 'calendar', 'training', 'users')
              })
          }
        }
      }

      // Login starts the barcode key fetch itself; this is the retry point for
      // a fetch or disk write that failed then (memory hit is free; deduped).
      prefetchBarcodeKey().catch(() => {})

      // Re-sync any existing browser push subscription to the DB so the
      // backend can deliver pushes even if a prior logout left the browser
      // subscription orphaned (browser sub alive, DB row deleted).
      resyncPushSubscription()
    } catch {
      // Profile fetch failed — keep existing state
    }
  },
}})

// Auto-initialize auth listener at module load (no useEffect delay)
useAuthStore.getState().init()

/** Derived selector: true when a real user is authenticated (Supabase session or persistent local session). */
export const selectIsAuthenticated = (state: AuthState) => !!state.user || !!state.localSession
