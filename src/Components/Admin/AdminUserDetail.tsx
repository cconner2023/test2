import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Building2, Check, X } from 'lucide-react'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { INSET, INSET_L, ROW_META } from '@/Components/primitives/rowDensity'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import {
  bustUserCache,
  createUser,
  isValidEmail,
  listUserLoans,
  setUserClinic,
  setUserLoans,
  setUserRoles,
  updateUserEmail,
  updateUserProfile,
} from '../../lib/adminService'
import type { AdminClinic, AdminUser } from '../../lib/adminService'
import { newAdminUser } from '../../lib/adminModel'
import { adminSetMemberSubCluster, fetchClinicSubClusters } from '../../lib/subClusterService'
import { validatePasswordComplexity } from '../../lib/constants'
import { fail } from '../../lib/result'
import { runSaveSteps, type SaveStep } from '../../lib/saveSteps'
import { invalidate, useInvalidation } from '../../stores/useInvalidationStore'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'
import { useSystemInboxDrain } from '../../Hooks/useSystemInboxDrain'
import { sameStringSet } from '../../Utilities/arrayEquals'
import { isAssignableRole } from '../../Utilities/roles'
import { ClinicPickerInput } from './AdminPickers'
import { SupervisorCreatedBadge, formatLastActive, lastActiveColor } from './adminUtils'
import { FIELD_TEXT, FieldRow } from './FieldRow'
import { ResetPasswordForm } from './ResetPasswordForm'
import { RolePicker } from './RolePicker'
import { UserIdentityFields, isUicValid, type UserIdentity } from './UserIdentityFields'
import { useUserActions } from './useUserActions'

interface AdminUserDetailProps {
  user: AdminUser | null
  notice?: string | null
  prefillClinicId?: string | null
  onCreated: (user: AdminUser, notice: string | null) => void
  onDeleted: (userId: string) => void
  onSelectClinic: (clinic: AdminClinic) => void
  onOpenConversation?: (peerId: string) => void
  onDirtyChange: (dirty: boolean) => void
  onHeaderActions: (node: ReactNode | null) => void
}

interface UserForm extends Record<string, unknown>, UserIdentity {
  email: string
  password: string
  clinicId: string
  loans: string[]
  roles: string[]
  section: string
}

const seedForm = (u: AdminUser | null, prefillClinicId?: string | null): UserForm => ({
  email: u?.email ?? '',
  password: '',
  firstName: u?.first_name ?? '',
  lastName: u?.last_name ?? '',
  middleInitial: u?.middle_initial ?? '',
  credential: u?.credential ?? '',
  component: u?.component ?? '',
  rank: u?.rank ?? '',
  uic: u?.uic ?? '',
  clinicId: u?.clinic_id ?? prefillClinicId ?? '',
  loans: [],
  roles: (u?.roles ?? ['medic']).filter(isAssignableRole),
  section: u?.sub_cluster_id ?? '',
})

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function AdminUserDetail({
  user,
  notice = null,
  prefillClinicId,
  onCreated,
  onDeleted,
  onSelectClinic,
  onOpenConversation,
  onDirtyChange,
  onHeaderActions,
}: AdminUserDetailProps) {
  const isCreateMode = user === null
  const { clinics } = useAdminLists()
  const form = useEntityForm<UserForm>(seedForm(user, prefillClinicId))
  const { values, set, bind, reset, hydrate, commit, dirty, isDirty } = form
  const { busy: saving, error, setError, run } = useRunAction()
  const { buildItems, overlays } = useUserActions({ onOpenConversation, onDeleted })
  useSystemInboxDrain(user?.id ?? null)

  useEffect(() => { if (notice) setError(notice) }, [notice, setError])

  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const loansRef = useRef(values.loans)
  loansRef.current = values.loans
  const loansDirtyRef = useRef(false)
  loansDirtyRef.current = isDirty('loans')
  useEffect(() => {
    if (user && !dirtyRef.current) reset({ ...seedForm(user), loans: loansRef.current })
  }, [user, reset])

  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])

  const userId = user?.id ?? null
  const loansGen = useInvalidation('users', 'clinics')
  const [loans, setLoans] = useState<string[] | null>(null)
  const [loansFailed, setLoansFailed] = useState(false)
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void listUserLoans(userId).then(ids => {
      if (cancelled) return
      setLoans(ids)
      setLoansFailed(ids === null)
      if (ids && !loansDirtyRef.current) hydrate({ loans: ids })
    })
    return () => { cancelled = true }
  }, [userId, loansGen, hydrate])

  const clinicId = user?.clinic_id ?? null
  const subClustersGen = useInvalidation('subClusters')
  const [sections, setSections] = useState<{ value: string; label: string }[]>([])
  useEffect(() => {
    if (!clinicId) { setSections([]); return }
    let cancelled = false
    void fetchClinicSubClusters(clinicId).then(res => {
      if (!cancelled) setSections(res.ok ? res.data.map(s => ({ value: s.id, label: s.name })) : [])
    })
    return () => { cancelled = true }
  }, [clinicId, subClustersGen])

  const uicOwner = values.uic.length === 6 ? clinics.find(c => c.uics.includes(values.uic)) ?? null : null
  const uicMove = user && uicOwner && uicOwner.id !== user.clinic_id && values.uic !== (user.uic ?? '') ? uicOwner : null
  const homeId = values.clinicId || (isCreateMode && uicOwner?.id) || ''
  const homeMoved = !!user && values.clinicId !== (user.clinic_id ?? '')
  const keptLoans = values.loans.filter(id => id !== values.clinicId)
  const loanClinics = clinics.filter(c => keptLoans.includes(c.id))
  const emailOk = isValidEmail(values.email) || (!isCreateMode && sameEmail(values.email, user.email))
  const canSave = !saving && dirty && emailOk
    && !!values.firstName.trim() && !!values.lastName.trim()
    && values.roles.length > 0
    && isUicValid(values.uic)
    && (!isCreateMode || validatePasswordComplexity(values.password) === null)

  const create = async () => {
    const roles = values.roles.filter(isAssignableRole)
    const result = await createUser({
      email: values.email.trim(),
      tempPassword: values.password,
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      middleInitial: values.middleInitial,
      credential: values.credential,
      component: values.component,
      rank: values.rank,
      uic: values.uic,
      roles,
    })
    if (!result.success) return result
    if (!result.userId) {
      invalidate('users')
      return { success: false as const, error: 'The server created the user but returned no record. Find the user in the directory.' }
    }
    const placed = homeId ? await setUserClinic(result.userId, homeId) : null
    const clinic = placed?.success ? clinics.find(c => c.id === homeId) : undefined
    commit()
    invalidate('users', 'clinics')
    onCreated(newAdminUser({
      id: result.userId,
      email: values.email.trim().toLowerCase(),
      first_name: values.firstName.trim(),
      last_name: values.lastName.trim(),
      middle_initial: values.middleInitial || null,
      credential: values.credential || null,
      component: values.component || null,
      rank: values.rank || null,
      uic: values.uic || null,
      roles,
      clinic_id: clinic?.id ?? null,
      clinic_name: clinic?.name ?? null,
    }), placed && !placed.success ? `User created, but the cluster was not set: ${placed.error}` : null)
    return { success: true as const }
  }

  const update = async (target: AdminUser) => {
    const roles = values.roles.filter(isAssignableRole)
    const steps: SaveStep[] = [{
      label: 'profile',
      run: () => updateUserProfile(target.id, {
        firstName: values.firstName,
        lastName: values.lastName,
        middleInitial: values.middleInitial,
        credential: values.credential,
        component: values.component,
        rank: values.rank,
        uic: values.uic === (target.uic ?? '') ? undefined : values.uic,
      }),
    }]
    if (!sameEmail(values.email, target.email)) {
      steps.push({ label: 'email', run: () => updateUserEmail(target.id, values.email.trim().toLowerCase()) })
    }
    if ([...roles].sort().join() !== [...(target.roles ?? [])].sort().join()) {
      steps.push({ label: 'roles', run: () => setUserRoles(target.id, roles) })
    }
    if (!uicMove && loans && (homeMoved || !sameStringSet(keptLoans, loans))) {
      steps.push({
        label: 'clusters',
        run: async () => {
          if (homeMoved) {
            const moved = await setUserClinic(target.id, values.clinicId)
            if (!moved.success || (keptLoans.length === 0 && loans.length === 0)) return moved
          }
          const kept = await setUserLoans(target.id, keptLoans)
          return kept.success || !homeMoved ? kept : fail(`home cluster set, but the loans ended: ${kept.error}`)
        },
      })
    }
    if (!uicMove && !homeMoved && values.section !== (target.sub_cluster_id ?? '')) {
      steps.push({
        label: 'section',
        run: async () => {
          const result = await adminSetMemberSubCluster(target.id, values.section || null)
          if (result.success) await bustUserCache()
          return result
        },
      })
    }
    const failure = await runSaveSteps(steps)
    if (!failure) commit()
    invalidate('users', 'clinics')
    return failure ? { success: false as const, error: failure } : { success: true as const }
  }

  const saveRef = useRef(() => {})
  saveRef.current = () => void run(() => (user ? update(user) : create()))

  const homeClinic = clinics.find(c => c.id === user?.clinic_id) ?? null
  const openClusterRef = useRef(onSelectClinic)
  openClusterRef.current = onSelectClinic

  useEffect(() => {
    const items: ContextMenuItem[] = user ? [
      ...(homeClinic ? [{ key: 'cluster', label: 'Open cluster', icon: Building2, onAction: () => openClusterRef.current(homeClinic) }] : []),
      ...buildItems(user),
    ] : []
    onHeaderActions(saving || (!canSave && items.length === 0) ? null : (
      <HeaderPill multi={canSave && items.length > 0}>
        {canSave && <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={() => saveRef.current()} />}
        {items.length > 0 && <OverlayHeaderMenu items={items} />}
      </HeaderPill>
    ))
    return () => onHeaderActions(null)
  }, [saving, canSave, user, homeClinic, buildItems, onHeaderActions])

  const emailChanged = !!user && !sameEmail(values.email, user.email)

  return (
    <div className="pt-1">
      {error && <div className={`${INSET} mb-4`}><ErrorDisplay message={error} onDismiss={() => setError(null)} /></div>}

      {user && (
        <div className={`${INSET} pb-2 flex items-center gap-2 ${ROW_META}`}>
          <span className={`w-2 h-2 rounded-full shrink-0 ${lastActiveColor(user.last_active_at)}`} />
          <span className="flex-1 min-w-0 truncate">Last active: {formatLastActive(user.last_active_at)}</span>
          {user.supervisor_created && <SupervisorCreatedBadge />}
        </div>
      )}

      <div className={saving ? 'opacity-50 pointer-events-none' : undefined}>
        <UserIdentityFields values={values} onChange={(key, value) => set(key, value)} />
        <FieldRow
          label="Email"
          note={emailChanged ? `Current: ${user.email}` : undefined}
          hint={values.email && !emailOk ? 'Enter a valid email address.' : undefined}
        >
          <TextInput
            bare
            inputClassName={FIELD_TEXT}
            ariaLabel="Email"
            value={values.email}
            onChange={bind('email')}
            placeholder="Required"
            type="email"
            required
          />
        </FieldRow>
        {isCreateMode && (
          <div className="border-b border-primary/6 pb-3">
            <ResetPasswordForm value={values.password} onChange={bind('password')} />
          </div>
        )}
        <RolePicker roles={values.roles} onChange={bind('roles')} />

        {uicMove ? (
          <ErrorDisplay strip type="warning" message={`This UIC moves the user to ${uicMove.name}. All loans end.`} />
        ) : (
          <>
            <FieldRow label="Cluster" hint={loansFailed ? 'The loans did not load. Open this user again before you change a cluster.' : undefined}>
              {isCreateMode || loans ? (
                <ClinicPickerInput value={homeId} onChange={bind('clinicId')} allClinics={clinics} />
              ) : (
                <p className={`${INSET} py-3 text-base md:text-sm truncate ${homeClinic ? 'text-primary' : 'text-tertiary'}`}>{homeClinic?.name ?? 'Unassigned'}</p>
              )}
            </FieldRow>
            {sections.length > 0 && !homeMoved && (
              <FieldRow label="Section">
                <PickerInput
                  value={values.section}
                  onChange={bind('section')}
                  options={[{ value: '', label: 'HQ / Unassigned' }, ...sections]}
                  placeholder="HQ / Unassigned"
                />
              </FieldRow>
            )}
            {user && loans && values.clinicId && (
              <FieldRow label="Loans">
                {loanClinics.map(c => (
                  <div key={c.id} className={`flex items-center gap-2 ${INSET_L} pr-2 py-1.5 border-b border-primary/6`}>
                    <button type="button" onClick={() => onSelectClinic(c)} className="flex-1 min-w-0 text-left active:opacity-70">
                      <span className="block text-base md:text-sm text-primary truncate">{c.name}</span>
                      {c.uics.length > 0 && <span className={`block ${ROW_META} truncate`}>{c.uics.join(' · ')}</span>}
                    </button>
                    <PillButton icon={X} iconSize={16} label={`End loan to ${c.name}`} onClick={() => set('loans', prev => prev.filter(id => id !== c.id))} />
                  </div>
                ))}
                <ClinicPickerInput
                  value=""
                  onChange={id => { if (id) set('loans', [...keptLoans, id]) }}
                  allClinics={clinics}
                  excludeIds={[values.clinicId, ...keptLoans]}
                  placeholder="Add loan cluster"
                />
              </FieldRow>
            )}
          </>
        )}
      </div>

      {overlays}
    </div>
  )
}
