
import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { Building2, ChevronRight, ChevronLeft, Check, RefreshCw, Trash2, Home, Plus, ArrowRightLeft, Pencil, MoreHorizontal, type LucideIcon } from 'lucide-react'
import { credentials, components, ranksByComponent } from '../../Data/User'
import type { Component } from '../../Data/User'
import { UserRow } from '../UserRow'
import { TextInput, PickerInput, MultiPickerInput, PasswordInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import { UicPinInput } from '@/Components/DomainInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { SectionHeader } from '@/Components/primitives/Section'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { Z } from '@/Components/primitives/BaseOverlay'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { RoleBadge, SupervisorCreatedBadge } from './adminUtils'
import { HudLoader } from '@/Components/primitives/HudLoader'
import type { StepResult } from './StepResults'
import { useUserActions } from './useUserActions'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { rankForComponent } from '../../Utilities/rank'
import { ASSIGNABLE_ROLES, isAssignableRole, roleOptions } from '../../Utilities/roles'
import { drainSystemInbox } from '../../lib/signal/systemIdentity'
import { createLogger } from '../../Utilities/Logger'

const systemInboxLogger = createLogger('AdminUserSystemInbox')
import {
  listAllUsers,
  listClinics,
  deleteUser,
  updateUserProfile,
  setUserRoles,
  setUserClinic,
  setUserLoans,
  listUserLoans,
  createUser,
  updateUserEmail,
  isValidEmail,
} from '../../lib/adminService'
import type { AdminUser, AdminClinic } from '../../lib/adminService'
import { ClinicPickerInput } from './AdminPickers'
import { fetchClinicSubClusters, adminSetMemberSubCluster } from '../../lib/subClusterService'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/useAuthStore'
import { invalidate } from '../../stores/useInvalidationStore'


interface AdminUserDetailProps {
  user: AdminUser | null
  onUserUpdated: (user: AdminUser) => void
  onCreated?: (user: AdminUser) => void
  onSelectClinic?: (clinic: AdminClinic) => void
  startEditing?: boolean
  onDirtyChange?: (dirty: boolean) => void
  onHeaderActions?: (node: ReactNode | null) => void
  onDeleted?: () => void
  prefillClinicId?: string | null
  onOpenConversation?: (peerId: string) => void
}

interface UserEditForm extends Record<string, unknown> {
  email: string
  firstName: string
  lastName: string
  middleInitial: string
  credential: string
  component: string
  rank: string
  uic: string
  clinicId: string
  loanClinicIds: Set<string>
  roles: string[]
  section: string
}

const EMPTY_USER_FORM: UserEditForm = {
  email: '',
  firstName: '',
  lastName: '',
  middleInitial: '',
  credential: '',
  component: '',
  rank: '',
  uic: '',
  clinicId: '',
  loanClinicIds: new Set(),
  roles: [],
  section: '',
}


export function AdminUserDetail({
  user,
  onUserUpdated,
  onCreated,
  onSelectClinic,
  startEditing = false,
  onDirtyChange,
  onHeaderActions,
  onDeleted,
  prefillClinicId,
  onOpenConversation,
}: AdminUserDetailProps) {
  const currentUser = useAuthStore(s => s.user)
  const currentUserId = currentUser?.id ?? null
  const isDevRole = useAuthStore(s => s.isDevRole)

  useEffect(() => {
    if (!isDevRole || !user?.id) return
    drainSystemInbox().catch(e =>
      systemInboxLogger.warn('user-detail drain failed:', e instanceof Error ? e.message : e)
    )
  }, [isDevRole, user?.id])

  const [clinics, setClinics] = useState<AdminClinic[]>([])
  const [viewLoanClinicIds, setViewLoanClinicIds] = useState<string[]>([])

  const isCreateMode = user === null
  const [editing, setEditing] = useState(isCreateMode || startEditing)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const { buildItems, overlays: userActionOverlays } = useUserActions({ currentUserId, onOpenConversation })
  const addLoanFabRef = useRef<HTMLSpanElement>(null)

  type ClusterAction =
    | { kind: 'loan-row'; rect: DOMRect; clinic: AdminClinic }
    | { kind: 'home-row'; rect: DOMRect; clinic: AdminClinic }
    | { kind: 'pick-home'; rect: DOMRect }
    | { kind: 'add-loan'; rect: DOMRect }
  const [clusterAction, setClusterAction] = useState<ClusterAction | null>(null)
  const [clusterBusy, setClusterBusy] = useState(false)

  const [sectionOpts, setSectionOpts] = useState<{ value: string; label: string }[]>([])
  const [currentSection, setCurrentSection] = useState('')

  const form = useEntityForm<UserEditForm>(EMPTY_USER_FORM)
  const {
    set: setField,
    bind: bindField,
    reset: resetForm,
    hydrate: hydrateForm,
    commit: commitForm,
    isDirty: isFieldDirty,
  } = form
  const {
    email: editEmail,
    firstName: editFirstName,
    lastName: editLastName,
    middleInitial: editMiddleInitial,
    credential: editCredential,
    component: editComponent,
    rank: editRank,
    uic: editUic,
    clinicId: editClinicId,
    loanClinicIds: editLoanClinicIds,
    roles: editRoles,
    section: editSection,
  } = form.values
  const originalLoanClinicIds = form.baseline.loanClinicIds

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stepResults, setStepResults] = useState<StepResult[]>([])

  const [createEmail, setCreateEmail] = useState('')
  const [createPassword, setCreatePassword] = useState('')

  const componentRanks = (editComponent ? ranksByComponent[editComponent as Component] : []) ?? []


  const onUserUpdatedRef = useRef(onUserUpdated)
  onUserUpdatedRef.current = onUserUpdated

  const loadData = useCallback(async () => {
    if (isCreateMode) {
      const clinicData = await listClinics()
      setClinics(clinicData)
      return
    }
    const [userData, clinicData, loanData] = await Promise.all([
      listAllUsers(),
      listClinics(),
      user?.id ? listUserLoans(user.id) : Promise.resolve<string[]>([]),
    ])
    setClinics(clinicData)
    setViewLoanClinicIds(loanData)

    const refreshed = userData.find((u) => u.id === user?.id)
    if (refreshed) onUserUpdatedRef.current(refreshed)
  }, [isCreateMode, user?.id])

  useEffect(() => { loadData() }, [loadData])

  const userClinicId = user?.clinic_id ?? null
  const userIdForSection = user?.id ?? null
  useEffect(() => {
    if (!userClinicId || !userIdForSection) { setSectionOpts([]); setCurrentSection(''); return }
    let cancelled = false
    void (async () => {
      const [listRes, profRes] = await Promise.all([
        fetchClinicSubClusters(userClinicId),
        supabase.from('profiles').select('sub_cluster_id').eq('id', userIdForSection).single(),
      ])
      if (cancelled) return
      setSectionOpts(listRes.ok ? listRes.data.map(s => ({ value: s.id, label: s.name })) : [])
      setCurrentSection((profRes.data?.sub_cluster_id as string | null) ?? '')
    })()
    return () => { cancelled = true }
  }, [userClinicId, userIdForSection])

  useEffect(() => {
    if (editing && !isFieldDirty('section')) setField('section', currentSection)
  }, [currentSection, editing, isFieldDirty, setField])

  const startEdit = useCallback(() => { if (!isCreateMode) setEditing(true) }, [isCreateMode])
  const cancelEdit = useCallback(() => {
    setStepResults([])
    setError(null)
    setEditing(false)
  }, [])

  const prevEditingRef = useRef(false)
  useEffect(() => {
    if (editing && !prevEditingRef.current) {
      resetForm({
        email: user?.email || '',
        firstName: user?.first_name || '',
        lastName: user?.last_name || '',
        middleInitial: user?.middle_initial || '',
        credential: user?.credential || '',
        component: user?.component || '',
        rank: user?.rank || '',
        uic: user?.uic || '',
        clinicId: user?.clinic_id || (user === null ? (prefillClinicId || '') : ''),
        loanClinicIds: new Set(),
        roles: user?.roles?.filter(isAssignableRole) ?? ['medic'],
        section: currentSection,
      })
      if (user?.id) {
        listUserLoans(user.id).then(ids => hydrateForm({ loanClinicIds: new Set<string>(ids) }))
      }

      setCreateEmail('')
      setCreatePassword('')
      setError(null)
      setStepResults([])
    }
    prevEditingRef.current = editing
  }, [editing, user, prefillClinicId, currentSection, resetForm, hydrateForm])

  useEffect(() => {
    onDirtyChange?.(editing && form.dirty)
  }, [editing, form.dirty, onDirtyChange])


  const handleComponentChange = useCallback((val: string) => {
    setField('component', val)
    setField('rank', prev => rankForComponent(ranksByComponent[val as Component], prev))
  }, [setField])

  const handleSave = useCallback(async () => {
    const chosenRoles = editRoles.filter(isAssignableRole)
    if (chosenRoles.length === 0) {
      setError('Select at least one role.')
      return
    }

    if (isCreateMode) {
      if (!createEmail || !editFirstName || !editLastName) {
        setError('Email, first name, and last name required.')
        return
      }
      if (createPassword.length < 12) {
        setError('Minimum 12 characters.')
        return
      }
      setSaving(true)
      setError(null)
      const result = await createUser({
        email: createEmail,
        tempPassword: createPassword,
        firstName: editFirstName,
        lastName: editLastName,
        middleInitial: editMiddleInitial || undefined,
        credential: editCredential || undefined,
        component: editComponent || undefined,
        rank: editRank || undefined,
        uic: editUic || undefined,
        roles: chosenRoles,
      })
      setSaving(false)
      if (!result.success) {
        setError(result.error || 'Failed to create user')
        return
      }
      if (result.userId) {
        if (editClinicId) {
          await setUserClinic(result.userId, editClinicId)
        }
        const clinicName = editClinicId
          ? clinics.find(c => c.id === editClinicId)?.name ?? null
          : null
        const optimistic: AdminUser = {
          id: result.userId,
          email: createEmail,
          first_name: editFirstName,
          last_name: editLastName,
          middle_initial: editMiddleInitial || null,
          credential: editCredential || null,
          component: editComponent || null,
          rank: editRank || null,
          uic: editUic || null,
          roles: chosenRoles,
          clinic_id: editClinicId || null,
          clinic_name: clinicName,
          sub_cluster_id: null,
          surrogate_clinic_id: null,
          surrogate_clinic_name: null,
          created_at: new Date().toISOString(),
          last_active_at: null,
          avatar_id: null,
          supervisor_created: false,
        }
        onCreated?.(optimistic)
        invalidate('users', 'clinics')
      } else {
        setError('Failed to create user')
      }
      return
    }

    if (!user) return

    const trimmedEmail = editEmail.trim().toLowerCase()
    const emailChanged = trimmedEmail !== (user.email || '').toLowerCase()
    if (emailChanged && !isValidEmail(editEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setSaving(true)
    setError(null)

    const oldSorted = [...(user.roles || [])].sort().join(',')
    const newSorted = [...chosenRoles].sort().join(',')
    const rolesChanged = oldSorted !== newSorted

    const originalClinicId = user.clinic_id || ''
    const clinicChanged = editClinicId !== originalClinicId

    const sameLoans = editLoanClinicIds.size === originalLoanClinicIds.size
      && Array.from(editLoanClinicIds).every((id) => originalLoanClinicIds.has(id))
    const loansChanged = clinicChanged || !sameLoans

    const plan: StepResult[] = [
      { key: 'profile', label: 'Profile fields applied', ok: false, pending: true },
    ]
    if (emailChanged) {
      plan.push({ key: 'email', label: 'Email updated', ok: false, pending: true })
    }
    if (rolesChanged) {
      plan.push({ key: 'roles', label: `Roles set (${chosenRoles.join(', ')})`, ok: false, pending: true })
    }
    if (clinicChanged) {
      plan.push({
        key: 'clinic',
        label: editClinicId ? 'Cluster assignment updated' : 'Cluster assignment cleared',
        ok: false,
        pending: true,
      })
    }
    if (loansChanged) {
      plan.push({ key: 'loans', label: 'Loans updated', ok: false, pending: true })
    }

    const prior = stepResults
    const next: StepResult[] = plan.map(p => {
      const priorRow = prior.find(s => s.key === p.key)
      return priorRow?.ok ? priorRow : p
    })
    setStepResults([...next])

    const upsert = (r: StepResult) => {
      const idx = next.findIndex(s => s.key === r.key)
      if (idx >= 0) next[idx] = r
      else next.push(r)
      setStepResults([...next])
    }
    const alreadyOk = (key: string) => next.find(s => s.key === key)?.ok === true

    if (!alreadyOk('profile')) {
      const r = await updateUserProfile(user.id, {
        firstName: editFirstName || undefined,
        lastName: editLastName || undefined,
        middleInitial: editMiddleInitial,
        credential: editCredential,
        component: editComponent,
        rank: editRank,
        uic: editUic || undefined,
      })
      upsert({
        key: 'profile',
        label: 'Profile fields applied',
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update profile'),
      })
    }

    if (emailChanged && !alreadyOk('email')) {
      const r = await updateUserEmail(user.id, trimmedEmail)
      upsert({
        key: 'email',
        label: 'Email updated',
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update email'),
      })
    }

    if (rolesChanged && !alreadyOk('roles')) {
      const r = await setUserRoles(user.id, chosenRoles)
      upsert({
        key: 'roles',
        label: `Roles set (${chosenRoles.join(', ')})`,
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update roles'),
      })
    }

    if (clinicChanged && !alreadyOk('clinic')) {
      const r = await setUserClinic(user.id, editClinicId || null)
      upsert({
        key: 'clinic',
        label: editClinicId ? 'Cluster assignment updated' : 'Cluster assignment cleared',
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update clinic'),
      })
    }

    if (loansChanged && !alreadyOk('loans')) {
      const loanIds = clinicChanged
        ? Array.from(editLoanClinicIds).filter((id) => id !== editClinicId)
        : Array.from(editLoanClinicIds)
      const r = await setUserLoans(user.id, loanIds)
      upsert({
        key: 'loans',
        label: loanIds.length === 0 ? 'Loans cleared' : `Loans set (${loanIds.length})`,
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update loans'),
      })
    }

    if (editSection !== currentSection && !alreadyOk('section')) {
      const r = await adminSetMemberSubCluster(user.id, editSection || null)
      if (r.success) setCurrentSection(editSection)
      upsert({
        key: 'section',
        label: editSection ? 'Section updated' : 'Section cleared (HQ)',
        ok: r.success,
        error: r.success ? undefined : (r.error || 'Failed to update section'),
      })
    }

    invalidate('users', 'clinics')

    const anyFailed = next.some(s => !s.ok)
    if (!anyFailed) {
      commitForm()
      await new Promise(resolve => setTimeout(resolve, 600))
      setStepResults([])
      setSaving(false)
      setEditing(false)
      loadData()
      return
    }

    setSaving(false)
    setError(`Couldn't finish: ${next.filter(s => !s.ok).map(s => s.label).join(', ')}. Tap Save to retry.`)
  }, [user, editEmail, editFirstName, editLastName, editMiddleInitial, editCredential, editComponent, editRank, editUic, editClinicId, editLoanClinicIds, originalLoanClinicIds, editRoles, editSection, currentSection, loadData, isCreateMode, createEmail, createPassword, onCreated, stepResults, commitForm])

  const handleSaveRef = useRef(handleSave)
  handleSaveRef.current = handleSave
  const busy = saving || stepResults.some(s => s.pending)
  const hasFailures = stepResults.some(s => !s.ok)
  const namesOk = !!editFirstName.trim() && !!editLastName.trim() && editRoles.length > 0
  const canSave = isCreateMode
    ? namesOk && isValidEmail(createEmail) && createPassword.length >= 12
    : editing && namesOk && (form.dirty || hasFailures)
      && (editEmail.trim().toLowerCase() === (user?.email || '').toLowerCase() || isValidEmail(editEmail))
  useEffect(() => {
    const save = canSave && (
      <PillButton
        icon={hasFailures ? RefreshCw : Check}
        iconSize={18}
        accent="success"
        label={hasFailures ? 'Retry failed' : 'Save'}
        onClick={() => handleSaveRef.current()}
      />
    )
    onHeaderActions?.(busy ? null
      : isCreateMode ? (save ? <HeaderPill>{save}</HeaderPill> : null)
      : editing ? (
        <HeaderPill multi={!!save}>
          <PillButton icon={ChevronLeft} iconSize={18} label="Back" onClick={cancelEdit} />
          {save}
        </HeaderPill>
      )
      : user ? (
        <HeaderPill>
          <OverlayHeaderMenu items={[
            { key: 'edit', label: 'Edit', icon: Pencil, onAction: startEdit },
            ...buildItems(user, {
              onDelete: onDeleted && currentUserId !== user.id ? () => setConfirmDelete(true) : undefined,
            }),
          ]} />
        </HeaderPill>
      ) : null)
    return () => onHeaderActions?.(null)
  }, [isCreateMode, editing, busy, canSave, hasFailures, user, buildItems, onDeleted, currentUserId, startEdit, cancelEdit, onHeaderActions]) // eslint-disable-line react-hooks/exhaustive-deps

  const userName = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || 'user'

  const handleDelete = async () => {
    if (!user) return
    setDeleting(true)
    const r = await deleteUser(user.id)
    setDeleting(false)
    setConfirmDelete(false)
    if (!r.success) { setError(r.error || `Failed to delete ${userName}`); return }
    invalidate('users', 'clinics', 'requests')
    onDeleted?.()
  }

  const refreshClusters = useCallback(async () => {
    invalidate('users', 'clinics')
    await loadData()
  }, [loadData])

  const swapHome = useCallback(async (newId: string) => {
    if (!user) return
    setClusterBusy(true)
    const preservedLoans = viewLoanClinicIds
    const r = await setUserClinic(user.id, newId)
    if (r.success) {
      const nextLoans = preservedLoans.filter(id => id !== newId)
      if (nextLoans.length > 0) await setUserLoans(user.id, nextLoans)
    }
    setClusterBusy(false)
    setClusterAction(null)
    if (r.success) refreshClusters()
    else setError(r.error || 'Failed to set home cluster')
  }, [user, viewLoanClinicIds, refreshClusters])

  const handleEndLoan = useCallback(async (clinicId: string) => {
    if (!user) return
    setClusterBusy(true)
    const next = viewLoanClinicIds.filter(id => id !== clinicId)
    const r = await setUserLoans(user.id, next)
    setClusterBusy(false)
    setClusterAction(null)
    if (r.success) refreshClusters()
    else setError(r.error || 'Failed to end loan')
  }, [user, viewLoanClinicIds, refreshClusters])

  const handleAddLoan = useCallback(async (clinicId: string) => {
    if (!user) return
    setClusterBusy(true)
    const next = [...viewLoanClinicIds, clinicId]
    const r = await setUserLoans(user.id, next)
    setClusterBusy(false)
    setClusterAction(null)
    if (r.success) refreshClusters()
    else setError(r.error || 'Failed to add loan')
  }, [user, viewLoanClinicIds, refreshClusters])

  const clusterRow = (clinic: AdminClinic | null, title: string, kind: string, onMenu: (rect: DOMRect) => void) => (
    <div
      key={clinic?.id ?? 'none'}
      className={`flex items-center gap-3 w-full ${INSET} py-3.5 transition-colors hover:bg-themeblue2/5`}
    >
      <button
        type="button"
        onClick={e => {
          if (clinic && onSelectClinic) onSelectClinic(clinic)
          else onMenu(e.currentTarget.getBoundingClientRect())
        }}
        className="flex items-center gap-3 flex-1 min-w-0 text-left active:opacity-70"
      >
        <span className={`w-9 h-9 rounded-full ${clinic ? 'bg-themeblue2/10' : 'bg-themeblue2/5'} flex items-center justify-center shrink-0`}>
          <Building2 size={18} className={clinic ? 'text-themeblue2' : 'text-tertiary'} />
        </span>
        <div className="flex-1 min-w-0">
          <p className={`text-[10pt] font-medium truncate ${clinic ? 'text-primary' : 'text-tertiary'}`}>{title}</p>
          <p className="text-[9pt] text-tertiary mt-0.5 truncate">
            {kind}{clinic && clinic.uics.length > 0 ? ` · ${clinic.uics.join(', ')}` : ''}
          </p>
        </div>
      </button>
      <button
        type="button"
        aria-label={`${title} actions`}
        onClick={e => onMenu(e.currentTarget.getBoundingClientRect())}
        className="w-7 h-7 -mr-1 rounded-full flex items-center justify-center text-tertiary hover:text-primary hover:bg-themeblue2/8 active:scale-95 transition-all shrink-0"
      >
        <MoreHorizontal size={15} />
      </button>
    </div>
  )

  const clusterPickList = (filter: string, exclude: Set<string>, onPick: (id: string) => void, Icon: LucideIcon, emptyText: string) => {
    const q = filter.toLowerCase()
    const filtered = clinics.filter(c => !exclude.has(c.id)
      && (!filter || c.name.toLowerCase().includes(q) || c.uics.some(u => u.toLowerCase().includes(q))))
    if (filtered.length === 0) return <p className="text-[9pt] text-tertiary text-center py-4">{emptyText}</p>
    return (
      <div role="listbox">
        {filtered.map(c => (
          <button
            key={c.id}
            type="button"
            role="option"
            onClick={() => onPick(c.id)}
            className={`w-full text-left ${INSET} py-2.5 hover:bg-primary/5 active:bg-primary/10 transition-colors flex items-center gap-2`}
          >
            <span className="w-7 h-7 rounded-full bg-themeblue2/10 flex items-center justify-center shrink-0">
              <Building2 size={14} className="text-themeblue2" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[10pt] text-primary truncate">{c.name}</p>
              {c.uics.length > 0 && <p className="text-[9pt] text-tertiary truncate">{c.uics.join(' · ')}</p>}
            </div>
            <Icon size={14} className="text-tertiary shrink-0" />
          </button>
        ))}
      </div>
    )
  }


  return (
    <div className="pt-1">
      {error && <div className={`${INSET} mb-4`}><ErrorDisplay message={error} /></div>}

      {busy ? (
        <div className="flex items-center justify-center py-16">
          <HudLoader size={120} />
        </div>
      ) : editing ? (
        <div>
          {isCreateMode ? (
            <>
              <TextInput value={createEmail} onChange={setCreateEmail} placeholder="Email *" type="email" required />
              <PasswordInput value={createPassword} onChange={setCreatePassword} placeholder="Temporary password (min 12 chars)" />
            </>
          ) : (
            <TextInput
              value={editEmail}
              onChange={bindField('email')}
              placeholder="Email *"
              type="email"
              required
              currentValue={user && editEmail !== (user.email || '') ? user.email : undefined}
              hint={editEmail.length > 0 && !isValidEmail(editEmail) ? 'Enter a valid email address.' : undefined}
            />
          )}
          <TextInput value={editFirstName} onChange={bindField('firstName')} placeholder="First Name *" required />
          <div className="flex items-stretch border-b border-primary/6">
            <div className="flex-1 min-w-0">
              <TextInput value={editLastName} onChange={bindField('lastName')} placeholder="Last Name *" required />
            </div>
            <div className="w-16 shrink-0 border-l border-primary/6">
              <TextInput value={editMiddleInitial} onChange={v => setField('middleInitial', v.toUpperCase().slice(0, 1))} placeholder="MI" maxLength={1} />
            </div>
          </div>
          <PickerInput value={editCredential} onChange={bindField('credential')} options={credentials} placeholder="Credential" />
          <PickerInput value={editComponent} onChange={handleComponentChange} options={components} placeholder="Component" />
          {editComponent && <PickerInput value={editRank} onChange={bindField('rank')} options={componentRanks} placeholder="Rank" />}
          <UicPinInput value={editUic} onChange={bindField('uic')} spread />
          {isCreateMode && <ClinicPickerInput value={editClinicId} onChange={bindField('clinicId')} allClinics={clinics} placeholder="Cluster" />}
          <MultiPickerInput
            value={editRoles}
            onChange={bindField('roles')}
            options={roleOptions(ASSIGNABLE_ROLES)}
            placeholder="Roles *"
            required
          />
          {!isCreateMode && sectionOpts.length > 0 && (
            <PickerInput
              value={editSection}
              onChange={bindField('section')}
              options={[{ value: '', label: 'HQ / Unassigned' }, ...sectionOpts]}
              placeholder="Section"
            />
          )}
        </div>
      ) : user ? (
        <div>
            <UserRow
              firstName={user.first_name}
              lastName={user.last_name}
              middleInitial={user.middle_initial}
              rank={user.rank}
              lastActiveAt={user.last_active_at}
              subtitle={[user.credential, user.uic, user.email].filter(Boolean).join(' · ')}
              meta={(user.roles?.length > 0 || user.supervisor_created) && (
                <div className="flex flex-wrap items-center gap-1">
                  {user.roles.map(r => <RoleBadge key={r} role={r} />)}
                  {user.supervisor_created && <SupervisorCreatedBadge />}
                </div>
              )}
              showChevron={false}
              right={(
                <SectionMenu
                  compact
                  label={`${userName} actions`}
                  items={[
                    { key: 'edit', label: 'Edit', icon: Pencil, onAction: startEdit },
                    ...buildItems(user, {
                      onDelete: onDeleted && currentUserId !== user.id ? () => setConfirmDelete(true) : undefined,
                    }),
                  ]}
                />
              )}
            />
        </div>
      ) : null}

      {!editing && !busy && !isCreateMode && user && (() => {
        const homeClinic = user.clinic_id ? clinics.find(c => c.id === user.clinic_id) ?? null : null
        const loanClinics = viewLoanClinicIds
          .map(id => clinics.find(c => c.id === id))
          .filter((c): c is AdminClinic => !!c)
        return (
          <section className="mt-4">
            <div className={INSET}>
              <SectionHeader
                action={(
                  <SectionMenu
                    ref={addLoanFabRef}
                    items={[{
                      key: 'add-loan',
                      label: 'Add loan',
                      icon: Plus,
                      onAction: () => {
                        const rect = addLoanFabRef.current?.getBoundingClientRect() ?? null
                        if (rect) setClusterAction({ kind: 'add-loan', rect })
                      },
                    }]}
                  />
                )}
              >
                Clusters
              </SectionHeader>
            </div>
            <div className={clusterBusy ? 'opacity-50 pointer-events-none' : undefined}>
              {clusterRow(
                homeClinic,
                homeClinic ? homeClinic.name : 'Assign home cluster',
                'Home',
                rect => setClusterAction(homeClinic ? { kind: 'home-row', rect, clinic: homeClinic } : { kind: 'pick-home', rect }),
              )}
              {loanClinics.map(c => clusterRow(c, c.name, 'Loan', rect => setClusterAction({ kind: 'loan-row', rect, clinic: c })))}
            </div>
          </section>
        )
      })()}

      {clusterAction?.kind === 'home-row' && (() => {
        const c = clusterAction.clinic
        const rect = clusterAction.rect
        const items: ContextMenuItem[] = []
        if (onSelectClinic) {
          items.push({
            key: 'open',
            label: 'Open cluster',
            icon: ChevronRight,
            onAction: () => { setClusterAction(null); onSelectClinic(c) },
          })
        }
        items.push({
          key: 'change',
          label: 'Change home',
          icon: ArrowRightLeft,
          onAction: () => setClusterAction({ kind: 'pick-home', rect }),
        })
        return (
          <AnchoredMenu
            isOpen
            anchorRect={clusterAction.rect}
            layout="list"
            items={items}
            onClose={() => setClusterAction(curr => curr?.kind === 'home-row' ? null : curr)}
          />
        )
      })()}

      {clusterAction?.kind === 'loan-row' && (() => {
        const c = clusterAction.clinic
        const items: ContextMenuItem[] = [
          {
            key: 'end',
            label: 'End loan',
            icon: Trash2,
            destructive: true,
            onAction: () => handleEndLoan(c.id),
          },
          {
            key: 'promote',
            label: 'Make home cluster',
            icon: Home,
            onAction: () => swapHome(c.id),
          },
        ]
        if (onSelectClinic) {
          items.push({
            key: 'open',
            label: 'Open cluster',
            icon: ChevronRight,
            onAction: () => { setClusterAction(null); onSelectClinic(c) },
          })
        }
        return (
          <AnchoredMenu
            isOpen
            anchorRect={clusterAction.rect}
            layout="list"
            items={items}
            onClose={() => setClusterAction(null)}
          />
        )
      })()}

      <PaneStack
        isOpen={clusterAction?.kind === 'pick-home'}
        onClose={() => setClusterAction(null)}
        initial={{ key: 'pick' }}
        width={320}
        screens={{
          pick: {
            title: 'Set home cluster',
            flush: true,
            searchPlaceholder: 'Search by name or UIC...',
            render: (_p, _nav, filter) => clusterPickList(
              filter,
              new Set(user?.clinic_id ? [user.clinic_id] : []),
              swapHome,
              ArrowRightLeft,
              'No clusters match.',
            ),
          },
        }}
      />

      <PaneStack
        isOpen={clusterAction?.kind === 'add-loan'}
        onClose={() => setClusterAction(null)}
        initial={{ key: 'pick' }}
        width={320}
        screens={{
          pick: {
            title: 'Add loan cluster',
            flush: true,
            searchPlaceholder: 'Search by name or UIC...',
            render: (_p, _nav, filter) => clusterPickList(
              filter,
              new Set([...(user?.clinic_id ? [user.clinic_id] : []), ...viewLoanClinicIds]),
              handleAddLoan,
              Plus,
              'No clusters available.',
            ),
          },
        }}
      />

      {userActionOverlays}

      <ConfirmDialog
        visible={confirmDelete}
        title={`Delete ${userName}?`}
        subtitle="Permanent. All data removed — notes, training, sync queue."
        confirmLabel="Delete"
        variant="danger"
        processing={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
        zIndex={Z.POPOVER + 30}
      />
    </div>
  )
}
