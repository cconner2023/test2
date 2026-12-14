
import { useEffect, useCallback, useMemo, useState, useRef, type ReactNode } from 'react'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { X, Plus, RefreshCw, Check, Trash2, ChevronRight, ChevronLeft, Pencil, Eye, Key, MessageSquare, ArrowUp, ArrowDown, Link2, UserPlus } from 'lucide-react'
import { UserRow } from '../UserRow'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { listClinics, listAllUsers, listLocations, updateClinic, createClinic, deleteClinic, rescueClinicAssociationsByLocation, listClinicLoans, clinicHasVault, rescueClinicVault, setUserClinic, getAllAccountRequests } from '../../lib/adminService'
import type { AdminUser, AdminClinic, AdminLocation } from '../../lib/adminService'
import type { AccountRequest } from '../../lib/accountRequestService'
import { TextInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import { UicPinInput } from '@/Components/DomainInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { Z } from '@/Components/primitives/BaseOverlay'
import { LocationPickerInput } from './AdminPickers'
import { invalidate, useInvalidation } from '../../stores/useInvalidationStore'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { SectionHeader } from '@/Components/primitives/Section'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { useAuthStore } from '../../stores/useAuthStore'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { SystemMessageComposePopover } from './SystemMessageComposePopover'
import { drainSystemInbox } from '../../lib/signal/systemIdentity'
import { createLogger } from '../../Utilities/Logger'
import { ClusterRosterSection, type ExtraRosterGroup } from '../ClusterRosterSection'
import {
  fetchClinicSubClusters,
  adminCreateSubCluster,
  adminRenameSubCluster,
  adminDeleteSubCluster,
  type SubCluster,
} from '../../lib/subClusterService'

const systemInboxLogger = createLogger('AdminClinicSystemInbox')

const LOANED_IN = '__loaned_in__'
const LOANED_OUT = '__loaned_out__'
const subUnitIdOf = (u: AdminUser) => u.sub_cluster_id

interface ClinicEditForm extends Record<string, unknown> {
  name: string
  locationId: string | null
  uics: string[]
  parentClinicId: string | null
  associatedClinicIds: string[]
}

const EMPTY_CLINIC_FORM: ClinicEditForm = {
  name: '',
  locationId: null,
  uics: [],
  parentClinicId: null,
  associatedClinicIds: [],
}

export type ClusterCreatePrefill =
  | { kind: 'sub-of'; parentId: string }
  | { kind: 'parent-of'; childId: string }
  | { kind: 'associated-with'; clinicId: string }

interface AdminClinicDetailProps {
  clinic: AdminClinic | null
  onClinicUpdated: (clinic: AdminClinic) => void
  onSelectUser?: (user: AdminUser) => void
  onEditUser?: (user: AdminUser) => void
  onSelectClinic?: (clinic: AdminClinic) => void
  startEditing?: boolean
  onDirtyChange?: (dirty: boolean) => void
  onHeaderActions?: (node: ReactNode | null) => void
  onCreated?: (clinicId: string) => void
  onDeleted?: () => void
  createPrefill?: ClusterCreatePrefill | null
  onCreateRelatedCluster?: (prefill: ClusterCreatePrefill) => void
  onCreateUserInCluster?: (clinicId: string) => void
  onSelectRequest?: (request: AccountRequest) => void
}

const AdminClinicDetail = ({
  clinic,
  onClinicUpdated,
  onSelectUser,
  onEditUser,
  onSelectClinic,
  startEditing = false,
  onDirtyChange,
  onHeaderActions,
  onCreated,
  onDeleted,
  createPrefill,
  onCreateRelatedCluster,
  onCreateUserInCluster,
  onSelectRequest,
}: AdminClinicDetailProps) => {
  const [clinics, setClinics] = useState<AdminClinic[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [locations, setLocations] = useState<AdminLocation[]>([])
  const [pendingRequests, setPendingRequests] = useState<AccountRequest[]>([])
  const requestsGen = useInvalidation('requests')
  const [loanedInUserIds, setLoanedInUserIds] = useState<string[]>([])
  const [loanedOutMap, setLoanedOutMap] = useState<Map<string, string[]>>(new Map())
  const usersGen = useInvalidation('users')

  const [subUnits, setSubUnits] = useState<SubCluster[]>([])
  const clinicIdForSubUnits = clinic?.id ?? null
  const loadSubUnits = useCallback(async () => {
    if (!clinicIdForSubUnits) { setSubUnits([]); return }
    const res = await fetchClinicSubClusters(clinicIdForSubUnits)
    if (res.ok) setSubUnits(res.data)
  }, [clinicIdForSubUnits])
  useEffect(() => { void loadSubUnits() }, [loadSubUnits])

  type RelKind = 'parent' | 'child' | 'peer'
  type RelAction =
    | { kind: 'row'; rect: DOMRect; target: AdminClinic; rel: RelKind }
    | { kind: 'add-parent' | 'add-child' | 'add-assoc' }
  const [relAction, setRelAction] = useState<RelAction | null>(null)
  const [relBusy, setRelBusy] = useState(false)
  const [assigningUserId, setAssigningUserId] = useState<string | null>(null)

  const form = useEntityForm<ClinicEditForm>(EMPTY_CLINIC_FORM)
  const { set: setField, bind: bindField, reset: resetForm, commit: commitForm } = form
  const {
    name: editName,
    locationId: editLocationId,
    uics: editUics,
    parentClinicId: editParentClinicId,
    associatedClinicIds: editAssociatedClinicIds,
  } = form.values
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uicDraft, setUicDraft] = useState('')
  const [uicError, setUicError] = useState<string | null>(null)
  const [uicOwner, setUicOwner] = useState<AdminClinic | null>(null)
  const [rescuing, setRescuing] = useState(false)
  const [rescueResult, setRescueResult] = useState<string | null>(null)
  const [vaultMissing, setVaultMissing] = useState(false)
  const [vaultProvisioning, setVaultProvisioning] = useState(false)

  const isDevRole = useAuthStore(s => s.isDevRole)
  const messagesCtx = useMessagesContext()
  const menuAnchorRef = useRef<HTMLSpanElement>(null)
  const [sysMsgAnchor, setSysMsgAnchor] = useState<DOMRect | null>(null)
  const [vaultResult, setVaultResult] = useState<string | null>(null)

  useEffect(() => {
    if (!isDevRole || !clinic?.id) return
    drainSystemInbox().catch(e =>
      systemInboxLogger.warn('clinic-detail drain failed:', e instanceof Error ? e.message : e)
    )
  }, [isDevRole, clinic?.id])

  const isCreateMode = clinic === null
  const [editing, setEditing] = useState(isCreateMode || startEditing)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const handleAddUic = useCallback(() => {
    if (uicDraft.length !== 6) return
    const upper = uicDraft.toUpperCase()
    if (editUics.includes(upper)) {
      setUicError('UIC already added.')
      setUicOwner(null)
      return
    }
    const owner = clinics.find(c => c.id !== clinic?.id && c.uics.includes(upper))
    if (owner) {
      setUicError(`UIC ${upper} is assigned to`)
      setUicOwner(owner)
      return
    }
    setField('uics', prev => [...prev, upper])
    setUicDraft('')
    setUicError(null)
    setUicOwner(null)
  }, [uicDraft, editUics, clinics, clinic?.id])

  const onClinicUpdatedRef = useRef(onClinicUpdated)
  onClinicUpdatedRef.current = onClinicUpdated

  const loadData = useCallback(async () => {
    const [fetchedClinics, fetchedUsers, fetchedLocations, fetchedRequests] = await Promise.all([
      listClinics(),
      listAllUsers(),
      listLocations(),
      getAllAccountRequests('pending'),
    ])
    setClinics(fetchedClinics)
    setUsers(fetchedUsers)
    setLocations(fetchedLocations)
    setPendingRequests(fetchedRequests)

    if (!isCreateMode && clinic?.id) {
      const refreshed = fetchedClinics.find((c) => c.id === clinic.id)
      if (refreshed) onClinicUpdatedRef.current(refreshed)

      const { inUserIds, outMap } = await listClinicLoans(clinic.id)
      setLoanedInUserIds(inUserIds)
      setLoanedOutMap(outMap)

      const has = await clinicHasVault(clinic.id)
      setVaultMissing(!has)
    }
  }, [isCreateMode, clinic?.id])

  useEffect(() => {
    loadData()
  }, [loadData, usersGen, requestsGen])

  const startEdit = useCallback(() => { if (!isCreateMode) setEditing(true) }, [isCreateMode])
  const cancelEdit = useCallback(() => {
    setError(null)
    setEditing(false)
  }, [])

  const prevEditingRef = useRef(false)
  useEffect(() => {
    if (editing && !prevEditingRef.current) {
      const seeded = isCreateMode && createPrefill
      resetForm({
        name: clinic?.name ?? '',
        locationId: clinic?.location_id ?? null,
        uics: [...(clinic?.uics ?? [])],
        parentClinicId: seeded
          ? (createPrefill.kind === 'sub-of' ? createPrefill.parentId : null)
          : (clinic?.parent_clinic_id ?? null),
        associatedClinicIds: seeded
          ? (createPrefill.kind === 'associated-with' ? [createPrefill.clinicId] : [])
          : [...(clinic?.associated_clinic_ids ?? [])],
      })
      setError(null)
    }
    prevEditingRef.current = editing
  }, [editing, clinic, isCreateMode, createPrefill, resetForm])

  useEffect(() => {
    onDirtyChange?.(editing && form.dirty)
  }, [editing, form.dirty, onDirtyChange])

  const handleSave = useCallback(async () => {
    if (!editName.trim()) {
      setError('Cluster name required.')
      return
    }
    setSaving(true)
    setError(null)

    const payload = {
      name: editName.trim(),
      uics: editUics,
      parent_clinic_id: editParentClinicId,
      associated_clinic_ids: editAssociatedClinicIds,
    }

    if (isCreateMode) {
      const result = await createClinic({ ...payload, location_id: editLocationId })
      if (result.success && result.id) {
        const warnings = [...(result.warnings ?? [])]
        if (createPrefill?.kind === 'parent-of') {
          const reparent = await updateClinic(createPrefill.childId, { parent_clinic_id: result.id })
          if (!reparent.success) {
            warnings.push(`Parent link failed: ${reparent.error}`)
          }
        }
        setSaving(false)
        if (warnings.length) {
          setError(`Cluster created, but: ${warnings.join('; ')}`)
        }
        commitForm()
        setEditing(false)
        onCreated?.(result.id)
      } else {
        setSaving(false)
        setError(!result.success ? result.error : 'Failed to create cluster')
      }
      return
    }

    const result = await updateClinic(clinic!.id, { ...payload, location_id: editLocationId })
    setSaving(false)
    if (result.success) {
      commitForm()
      setEditing(false)
      loadData()
      invalidate('clinics', 'users')
      if (result.warnings?.length) {
        setError(`Saved, but: ${result.warnings.join('; ')}`)
      }
    } else {
      setError(result.error || 'Failed to update clinic')
    }
  }, [editName, editLocationId, editUics, editParentClinicId, editAssociatedClinicIds, isCreateMode, clinic, loadData, onCreated, createPrefill, commitForm])

  const provisionInFlightRef = useRef(false)
  const handleProvisionVault = useCallback(async () => {
    if (!clinic?.id || provisionInFlightRef.current) return
    provisionInFlightRef.current = true
    setVaultProvisioning(true)
    setVaultResult(null)
    const result = await rescueClinicVault(clinic.id)
    provisionInFlightRef.current = false
    setVaultProvisioning(false)
    if (result.success) {
      setVaultMissing(false)
      setVaultResult('Vault provisioned.')
    } else {
      setVaultResult(`Vault provisioning failed: ${result.error}`)
    }
  }, [clinic?.id])

  const rescueInFlightRef = useRef(false)
  const handleRescueAssociations = useCallback(async () => {
    if (!clinic?.location_id || rescueInFlightRef.current) return
    rescueInFlightRef.current = true
    setRescuing(true)
    setRescueResult(null)
    const result = await rescueClinicAssociationsByLocation(clinic.location_id)
    rescueInFlightRef.current = false
    setRescuing(false)
    if (result.success) {
      setRescueResult(`Re-associated ${result.touched} clinic${result.touched === 1 ? '' : 's'} at this location.`)
      invalidate('clinics')
      loadData()
    } else {
      setRescueResult(`Rescue failed: ${result.error}`)
    }
  }, [clinic?.location_id, loadData])

  const handleSaveRef = useRef(handleSave)
  handleSaveRef.current = handleSave
  const canSave = !saving && !!editName.trim() && (isCreateMode || (editing && form.dirty))
  const menuItems = useMemo<ContextMenuItem[]>(() => !clinic ? [] : [
    { key: 'edit', label: 'Edit', icon: Pencil, onAction: startEdit },
    ...(isDevRole && messagesCtx ? [{
      key: 'send-msg',
      label: 'Send system message to this cluster',
      icon: MessageSquare,
      onAction: () => {
        const rect = menuAnchorRef.current?.getBoundingClientRect() ?? null
        setSysMsgAnchor(rect)
      },
    }] as ContextMenuItem[] : []),
    ...(clinic.location_id ? [{
      key: 'rescue',
      label: 'Rescue peer associations at this location',
      icon: RefreshCw,
      disabled: rescuing,
      onAction: handleRescueAssociations,
    }] as ContextMenuItem[] : []),
    ...(vaultMissing ? [{
      key: 'provision',
      label: "Provision this cluster's encryption identity",
      icon: Key,
      variant: 'danger',
      disabled: vaultProvisioning,
      onAction: handleProvisionVault,
    }] as ContextMenuItem[] : []),
    ...(onDeleted ? [{
      key: 'delete',
      label: 'Delete cluster',
      icon: Trash2,
      destructive: true,
      onAction: () => setConfirmDelete(true),
    }] as ContextMenuItem[] : []),
  ], [clinic, isDevRole, messagesCtx, rescuing, vaultMissing, vaultProvisioning, handleRescueAssociations, handleProvisionVault, onDeleted, startEdit])
  useEffect(() => {
    const save = canSave && (
      <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={() => handleSaveRef.current()} />
    )
    onHeaderActions?.(
      isCreateMode ? (save ? <HeaderPill>{save}</HeaderPill> : null)
      : editing ? (
        <HeaderPill multi={!!save}>
          <PillButton icon={ChevronLeft} iconSize={18} label="Back" onClick={cancelEdit} />
          {save}
        </HeaderPill>
      )
      : clinic ? (
        <HeaderPill>
          <span ref={menuAnchorRef} className="inline-flex">
            <OverlayHeaderMenu items={menuItems} />
          </span>
        </HeaderPill>
      ) : null)
    return () => onHeaderActions?.(null)
  }, [isCreateMode, editing, canSave, !!clinic, menuItems, cancelEdit, onHeaderActions]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDelete = useCallback(async () => {
    if (!clinic) return
    setDeleting(true)
    const r = await deleteClinic(clinic.id)
    setDeleting(false)
    setConfirmDelete(false)
    if (!r.success) { setError(r.error || `Failed to delete ${clinic.name}`); return }
    invalidate('clinics', 'users')
    onDeleted?.()
  }, [clinic, onDeleted])

  const refreshRel = useCallback(async () => {
    invalidate('clinics')
    await loadData()
  }, [loadData])

  const handleAssignSuggestedUser = useCallback(async (userId: string) => {
    if (!clinic?.id) return
    setAssigningUserId(userId)
    const r = await setUserClinic(userId, clinic.id)
    setAssigningUserId(null)
    if (r.success) {
      invalidate('users', 'clinics')
      loadData()
    } else {
      setError(r.error || 'Failed to set this cluster as the user’s home')
    }
  }, [clinic?.id, loadData])

  const handleSetParent = useCallback(async (newId: string | null) => {
    if (!clinic) return
    setRelBusy(true)
    const r = await updateClinic(clinic.id, { parent_clinic_id: newId })
    setRelBusy(false)
    setRelAction(null)
    if (r.success) refreshRel()
    else setError(r.error || 'Failed to update parent')
  }, [clinic, refreshRel])

  const handleAddChild = useCallback(async (childId: string) => {
    if (!clinic) return
    setRelBusy(true)
    const r = await updateClinic(childId, { parent_clinic_id: clinic.id })
    setRelBusy(false)
    setRelAction(null)
    if (r.success) refreshRel()
    else setError(r.error || 'Failed to add child cluster')
  }, [clinic, refreshRel])

  const handleRemoveChild = useCallback(async (childId: string) => {
    setRelBusy(true)
    const r = await updateClinic(childId, { parent_clinic_id: null })
    setRelBusy(false)
    setRelAction(null)
    if (r.success) refreshRel()
    else setError(r.error || 'Failed to remove sub-cluster')
  }, [refreshRel])

  const handleSetAssociated = useCallback(async (nextIds: string[]) => {
    if (!clinic) return
    setRelBusy(true)
    const r = await updateClinic(clinic.id, { associated_clinic_ids: nextIds })
    setRelBusy(false)
    setRelAction(null)
    if (r.success) refreshRel()
    else setError(r.error || 'Failed to update associated clusters')
  }, [clinic, refreshRel])

  const assignedUsers = useMemo(
    () => isCreateMode ? [] : users.filter((u) => u.clinic_id === clinic?.id),
    [users, clinic?.id, isCreateMode],
  )

  const parentClinic = useMemo(() => {
    if (isCreateMode || !clinic?.parent_clinic_id) return null
    return clinics.find((c) => c.id === clinic.parent_clinic_id) ?? null
  }, [clinics, clinic, isCreateMode])

  const subClinics = useMemo(() => {
    if (isCreateMode || !clinic) return []
    return clinics
      .filter((c) => c.parent_clinic_id === clinic.id)
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [clinics, clinic, isCreateMode])

  const associatedClinics = useMemo(() => {
    if (isCreateMode || !clinic) return []
    const ids = new Set(clinic.associated_clinic_ids ?? [])
    return clinics
      .filter((c) => ids.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [clinics, clinic, isCreateMode])

  const blockedDescendantIds = useMemo(() => {
    const blocked = new Set<string>()
    if (!clinic) return blocked
    blocked.add(clinic.id)
    let added = true
    while (added) {
      added = false
      for (const c of clinics) {
        if (c.parent_clinic_id && blocked.has(c.parent_clinic_id) && !blocked.has(c.id)) {
          blocked.add(c.id)
          added = true
        }
      }
    }
    return blocked
  }, [clinics, clinic])

  const loanedInUsers = useMemo(() => {
    if (isCreateMode) return []
    const idSet = new Set(loanedInUserIds)
    return users.filter(u => idSet.has(u.id) && u.clinic_id !== clinic?.id)
  }, [users, loanedInUserIds, clinic?.id, isCreateMode])

  const loanedOutUsers = useMemo(() => {
    if (isCreateMode) return []
    return assignedUsers.filter(u => (loanedOutMap.get(u.id)?.length ?? 0) > 0)
  }, [assignedUsers, loanedOutMap, isCreateMode])

  const loanGroups = useMemo<ExtraRosterGroup<AdminUser>[]>(() => [
    { id: LOANED_IN, name: 'Loaned in', items: loanedInUsers },
    { id: LOANED_OUT, name: 'Loaned out', items: loanedOutUsers },
  ], [loanedInUsers, loanedOutUsers])

  const renderRosterRow = useCallback((user: AdminUser, groupId: string) => {
    const targets = groupId !== LOANED_OUT ? [] : (loanedOutMap.get(user.id) ?? [])
      .map(id => clinics.find(c => c.id === id))
      .filter((c): c is AdminClinic => !!c)
    return (
      <UserRow
        key={user.id}
        firstName={user.first_name}
        lastName={user.last_name}
        middleInitial={user.middle_initial}
        rank={user.rank}
        lastActiveAt={user.last_active_at}
        subtitle={user.credential || user.email || ''}
        meta={targets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {targets.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={(e) => { e.stopPropagation(); onSelectClinic?.(t) }}
                disabled={!onSelectClinic}
                className="inline-flex items-center px-1.5 py-0.5 rounded text-[9pt] font-medium border bg-themeblue2/10 text-themeblue2 border-themeblue2/30 hover:bg-themeblue2/20 transition-colors disabled:cursor-default"
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
        showChevron={false}
        right={(
          <SectionMenu
            compact
            label={`${[user.first_name, user.last_name].filter(Boolean).join(' ') || 'User'} actions`}
            items={[
              ...(onSelectUser ? [{ key: 'view', label: 'View', icon: Eye, onAction: () => onSelectUser(user) }] : []),
              ...(onEditUser ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEditUser(user) }] : []),
            ]}
          />
        )}
        onClick={() => onSelectUser?.(user)}
      />
    )
  }, [loanedOutMap, clinics, onSelectClinic, onSelectUser, onEditUser])

  const rosterAddActions = useMemo<ContextMenuItem[]>(() => (
    onCreateUserInCluster && clinic
      ? [{ key: 'user', label: 'Create user', icon: UserPlus, onAction: () => onCreateUserInCluster(clinic.id) }]
      : []
  ), [onCreateUserInCluster, clinic])

  const relatedClusters = useMemo(() => {
    const rows: { clinic: AdminClinic; rel: RelKind }[] = []
    if (parentClinic) rows.push({ clinic: parentClinic, rel: 'parent' })
    for (const c of subClinics) rows.push({ clinic: c, rel: 'child' })
    for (const c of associatedClinics) rows.push({ clinic: c, rel: 'peer' })
    return rows
  }, [parentClinic, subClinics, associatedClinics])

  const relAddItems = useMemo<ContextMenuItem[]>(() => {
    const items: ContextMenuItem[] = []
    if (!parentClinic) {
      items.push({ key: 'parent', label: 'Set parent cluster', icon: ArrowUp, onAction: () => setRelAction({ kind: 'add-parent' }) })
    }
    items.push({ key: 'child', label: 'Add child cluster', icon: ArrowDown, onAction: () => setRelAction({ kind: 'add-child' }) })
    items.push({ key: 'peer', label: 'Add associated cluster', icon: Link2, onAction: () => setRelAction({ kind: 'add-assoc' }) })
    return items
  }, [parentClinic])

  const editFormBody = (
    <div>
      <TextInput value={editName} onChange={bindField('name')} placeholder="Cluster name" />
      <LocationPickerInput value={editLocationId} onChange={bindField('locationId')} allLocations={locations} />
      {clinic?.location && editLocationId === null && (
        <p className={`${INSET} py-2 text-[9pt] text-tertiary border-b border-primary/6`}>
          Legacy location: <span className="text-primary">{clinic.location}</span>
        </p>
      )}

      {editUics.length > 0 && (
        <div className={`${INSET} py-3 flex flex-wrap gap-1.5 border-b border-primary/6`}>
          {editUics.map((val, idx) => (
            <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-themeblue2/10 text-themeblue2 text-[10pt] font-medium border border-themeblue2/30">
              {val}
              <button type="button" onClick={() => setField('uics', prev => prev.filter((_, i) => i !== idx))} className="hover:text-themeredred transition-colors">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center border-b border-primary/6">
        <div className="flex-1 min-w-0">
          <UicPinInput value={uicDraft} onChange={(v) => { setUicDraft(v); setUicError(null); setUicOwner(null) }} spread />
        </div>
        {uicDraft.length === 6 && (
          <button
            type="button"
            onClick={handleAddUic}
            aria-label="Add UIC"
            className="shrink-0 w-9 h-9 mr-3 rounded-full bg-themeblue3 text-white flex items-center justify-center active:scale-95 transition-all"
          >
            <Plus size={16} />
          </button>
        )}
      </div>
      {uicError && (
        <p className={`${INSET} py-2 text-[10pt] text-themeredred border-b border-primary/6`}>
          {uicError}{' '}
          {uicOwner && (
            onSelectClinic ? (
              <button
                type="button"
                onClick={() => onSelectClinic(uicOwner)}
                className="font-semibold underline text-themeblue2"
              >
                {uicOwner.name}
              </button>
            ) : (
              <span className="font-semibold">{uicOwner.name}</span>
            )
          )}
        </p>
      )}
      {editUics.length > 0 && (() => {
        const uicSet = new Set(editUics)
        const suggested = users.filter(u => u.uic && uicSet.has(u.uic) && u.clinic_id !== clinic?.id)
        if (suggested.length === 0) return null
        const canAssign = !!clinic?.id
        return (
          <ErrorDisplay
            strip
            type="info"
            title={<>{suggested.length} user{suggested.length !== 1 ? 's' : ''} self-report these UICs but aren't assigned here</>}
            message={<>
            <p className="mb-1.5">
              {canAssign
                ? 'Tap a user to set this cluster as their home.'
                : 'Open a user to update their assigned clinic.'}
            </p>
            <div className="space-y-0.5">
              {suggested.map(u => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => canAssign ? handleAssignSuggestedUser(u.id) : onSelectUser?.(u)}
                  disabled={canAssign ? assigningUserId !== null : !onSelectUser}
                  className="w-full text-left text-[9pt] text-primary hover:text-themeblue2 transition-colors disabled:cursor-default"
                >
                  {assigningUserId === u.id ? 'Assigning… ' : ''}
                  {[u.rank, u.first_name, u.last_name].filter(Boolean).join(' ') || u.email}
                </button>
              ))}
            </div>
            </>}
          />
        )
      })()}

      {editUics.length > 0 && onSelectRequest && (() => {
        const uicSet = new Set(editUics)
        const matches = pendingRequests.filter(
          r => r.request_type === 'new_account' && r.uic && uicSet.has(r.uic.toUpperCase()),
        )
        if (matches.length === 0) return null
        return (
          <ErrorDisplay
            strip
            type="warning"
            title={<>{matches.length} pending request{matches.length !== 1 ? 's' : ''} self-report these UICs</>}
            message={<>
            <p className="mb-1.5">
              Tap a request to review and approve it into this cluster.
            </p>
            <div className="space-y-0.5">
              {matches.map(r => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRequest(r)}
                  className="w-full text-left text-[9pt] text-primary hover:text-themeyellow transition-colors"
                >
                  {[r.rank, r.first_name, r.last_name].filter(Boolean).join(' ') || r.email}
                </button>
              ))}
            </div>
            </>}
          />
        )
      })()}

    </div>
  )

  return (
    <div className={saving ? 'opacity-50 pointer-events-none' : undefined}>
      {error && <div className={`${INSET} mb-3`}><ErrorDisplay message={error} /></div>}

      <div className="relative mt-1">
        {clinic && messagesCtx && (
          <SystemMessageComposePopover
            anchorRect={sysMsgAnchor}
            title={`Message ${clinic.name}`}
            onClose={() => setSysMsgAnchor(null)}
            onSend={async (text) => messagesCtx.sendSystemMessageToClinic(clinic.id, text)}
          />
        )}
        <div>
        {editing ? (
          editFormBody
        ) : clinic ? (
          <div className={`${INSET} py-3`}>
            <p className="text-sm font-semibold text-primary">{clinic.name}</p>
            {(() => {
              const loc = clinic.location_id ? locations.find(l => l.id === clinic.location_id) : null
              if (loc) {
                return (
                  <p className="text-[9pt] text-tertiary mt-0.5">
                    {loc.display_name}
                    {loc.command && <span className="ml-1.5">· {loc.command}</span>}
                  </p>
                )
              }
              if (clinic.location) {
                return <p className="text-[9pt] text-tertiary mt-0.5">{clinic.location}</p>
              }
              return null
            })()}
            {clinic.uics.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {clinic.uics.map((uic) => (
                  <span key={uic} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9pt] md:text-[9pt] font-medium border bg-themeyellow/10 text-themeyellow border-themeyellow/30">
                    {uic}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : null}
        </div>
        {(rescuing || vaultProvisioning) ? (
          <p className={`${INSET} mt-1 text-[9pt] text-themeblue2 flex items-center gap-1.5`}>
            <RefreshCw size={12} className="animate-spin shrink-0" />
            {rescuing ? 'Rescuing peers…' : 'Provisioning vault…'}
          </p>
        ) : (rescueResult || vaultResult) && (
          <p className={`${INSET} mt-1 text-[9pt] text-themeblue2`}>{rescueResult || vaultResult}</p>
        )}
      </div>

      {!isCreateMode && !editing && clinic && (
        <ClusterRosterSection
          subUnits={subUnits}
          members={assignedUsers}
          subUnitIdOf={subUnitIdOf}
          extraGroups={loanGroups}
          renderItem={renderRosterRow}
          cardClassName=""
          headerClassName={INSET}
          emptyText="No users assigned."
          addActions={rosterAddActions}
          onCreateSubUnit={async (name) => {
            const r = await adminCreateSubCluster(clinic.id, name)
            if (r.success) { await loadSubUnits(); invalidate('subClusters') }
            else setError(r.error)
            return r.success
          }}
          onRenameSubUnit={async (id, name) => {
            const r = await adminRenameSubCluster(id, name)
            if (r.success) { await loadSubUnits(); invalidate('subClusters') }
            else setError(r.error)
            return r.success
          }}
          onDeleteSubUnit={async (id) => {
            const r = await adminDeleteSubCluster(id)
            if (r.success) { await loadSubUnits(); invalidate('subClusters', 'users') }
            else setError(r.error)
            return r.success
          }}
        />
      )}

      {!isCreateMode && !editing && clinic && (
        <section className="mt-4">
          <div className={INSET}>
            <SectionHeader action={<SectionMenu items={relAddItems} label="Related cluster actions" />}>
              Related clusters
            </SectionHeader>
          </div>
          <div className={relBusy ? 'opacity-50 pointer-events-none' : undefined}>
            {relatedClusters.length === 0 ? (
              <div className={`${INSET} py-3.5 text-[10pt] text-tertiary`}>No related clusters.</div>
            ) : (
              relatedClusters.map(({ clinic: node, rel: kind }) => {
                const chip =
                  kind === 'parent' ? { label: 'parent', cls: 'bg-themeblue3/10 text-themeblue3 border-themeblue3/30', Icon: ArrowUp }
                  : kind === 'child' ? { label: 'child', cls: 'bg-themeblue2/10 text-themeblue2 border-themeblue2/30', Icon: ArrowDown }
                  : { label: 'peer', cls: 'bg-tertiary/10 text-tertiary border-tertiary/30', Icon: Link2 }
                return (
                  <button
                    key={`${kind}:${node.id}`}
                    type="button"
                    onClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      setRelAction({ kind: 'row', rect, target: node, rel: kind })
                    }}
                    className={`flex items-center gap-3 w-full ${INSET} py-3.5 text-left transition-all active:scale-95 hover:bg-themeblue2/5`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-primary truncate">{node.name}</p>
                      {node.uics.length > 0 && (
                        <p className="text-[9pt] text-tertiary mt-0.5 truncate">{node.uics.join(' · ')}</p>
                      )}
                    </div>
                    <span
                      aria-label={chip.label}
                      title={chip.label}
                      className={`shrink-0 inline-flex items-center justify-center w-6 h-6 rounded border ${chip.cls}`}
                    >
                      <chip.Icon size={12} />
                    </span>
                    <ChevronRight size={16} className="text-tertiary shrink-0" />
                  </button>
                )
              })
            )}
          </div>
        </section>
      )}

      {relAction?.kind === 'row' && (() => {
        const { target, rel } = relAction
        const removeLabel =
          rel === 'parent' ? 'Remove parent' :
          rel === 'child' ? 'Remove child cluster' :
          'Remove from associated'
        const onRemove = () => {
          if (rel === 'parent') return handleSetParent(null)
          if (rel === 'child') return handleRemoveChild(target.id)
          return handleSetAssociated(
            (clinic?.associated_clinic_ids ?? []).filter(id => id !== target.id),
          )
        }
        const items: ContextMenuItem[] = []
        if (onSelectClinic) {
          items.push({
            key: 'open',
            label: 'Open cluster',
            icon: ChevronRight,
            onAction: () => { setRelAction(null); onSelectClinic(target) },
          })
        }
        items.push({
          key: 'remove',
          label: removeLabel,
          icon: Trash2,
          destructive: true,
          onAction: onRemove,
        })
        return (
          <AnchoredMenu
            isOpen
            anchorRect={relAction.rect}
            layout="list"
            items={items}
            onClose={() => setRelAction(null)}
          />
        )
      })()}

      <PaneStack
        isOpen={relAction?.kind === 'add-parent' || relAction?.kind === 'add-child' || relAction?.kind === 'add-assoc'}
        onClose={() => setRelAction(null)}
        initial={{ key: 'pick' }}
        width={320}
        screens={{
          pick: {
            title:
              relAction?.kind === 'add-parent' ? 'Set parent cluster' :
              relAction?.kind === 'add-child' ? 'Add child cluster' :
              relAction?.kind === 'add-assoc' ? 'Add associated cluster' :
              '',
            flush: true,
            searchPlaceholder: 'Search by name or UIC...',
            render: (_p, _nav, filter) => {
              if (!relAction || !clinic) return null
              if (relAction.kind !== 'add-parent' && relAction.kind !== 'add-child' && relAction.kind !== 'add-assoc') return null
              const q = filter.toLowerCase()
              const associatedIds = new Set(clinic.associated_clinic_ids ?? [])
              const filtered = clinics.filter(c => {
                if (c.id === clinic.id) return false
                if (relAction.kind === 'add-parent') {
                  if (blockedDescendantIds.has(c.id)) return false
                }
                if (relAction.kind === 'add-child') {
                  if (blockedDescendantIds.has(c.id)) return false
                  if (c.parent_clinic_id) return false
                }
                if (relAction.kind === 'add-assoc') {
                  if (associatedIds.has(c.id)) return false
                }
                if (!filter) return true
                return c.name.toLowerCase().includes(q) || c.uics.some(u => u.toLowerCase().includes(q))
              })
              if (filtered.length === 0) {
                return <p className="text-[9pt] text-tertiary text-center py-4">No clusters available.</p>
              }
              const onPick = (id: string) => {
                if (relAction.kind === 'add-parent') return handleSetParent(id)
                if (relAction.kind === 'add-child') return handleAddChild(id)
                return handleSetAssociated([...(clinic.associated_clinic_ids ?? []), id])
              }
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
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-primary truncate">{c.name}</p>
                        {c.uics.length > 0 && (
                          <p className="text-[9pt] text-tertiary truncate">{c.uics.join(' · ')}</p>
                        )}
                      </div>
                      <Plus size={14} className="text-tertiary shrink-0" />
                    </button>
                  ))}
                </div>
              )
            },
            footer: onCreateRelatedCluster && clinic && relAction && (relAction.kind === 'add-parent' || relAction.kind === 'add-child' || relAction.kind === 'add-assoc') ? (
              <FooterPill>
                <ActionButton
                  icon={Plus}
                  label={
                    relAction.kind === 'add-parent' ? 'Create new parent cluster' :
                    relAction.kind === 'add-child' ? 'Create new child cluster' :
                    'Create new associated cluster'
                  }
                  onClick={() => {
                    const kind = relAction.kind
                    setRelAction(null)
                    if (kind === 'add-parent') onCreateRelatedCluster({ kind: 'parent-of', childId: clinic.id })
                    else if (kind === 'add-child') onCreateRelatedCluster({ kind: 'sub-of', parentId: clinic.id })
                    else onCreateRelatedCluster({ kind: 'associated-with', clinicId: clinic.id })
                  }}
                />
              </FooterPill>
            ) : undefined,
          },
        }}
      />

      <ConfirmDialog
        visible={confirmDelete}
        title={`Delete ${clinic?.name || 'cluster'}?`}
        subtitle="Permanent. All associated data removed."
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

export { AdminClinicDetail }
