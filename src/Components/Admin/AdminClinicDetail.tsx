import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Key, MessageSquare, Pencil, RefreshCw, Trash2, UserPlus } from 'lucide-react'
import { UserRow } from '../UserRow'
import { ClusterRosterSection, type ExtraRosterGroup } from '../ClusterRosterSection'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { INSET } from '@/Components/primitives/rowDensity'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import {
  bustUserCache,
  clinicHasVault,
  createClinic,
  getAllAccountRequests,
  listClinicLoans,
  rescueClinicAssociationsByLocation,
  rescueClinicVault,
  setUserClinic,
  updateClinic,
} from '../../lib/adminService'
import type { AdminClinic, AdminUser } from '../../lib/adminService'
import type { AccountRequest } from '../../lib/accountRequestService'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import {
  adminCreateSubCluster,
  adminDeleteSubCluster,
  adminRenameSubCluster,
  fetchClinicSubClusters,
  type SubCluster,
} from '../../lib/subClusterService'
import { useAuthStore } from '../../stores/useAuthStore'
import { invalidate, useInvalidation } from '../../stores/useInvalidationStore'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'
import { useSystemInboxDrain } from '../../Hooks/useSystemInboxDrain'
import { UicBadge } from './adminUtils'
import { ClusterFormFields, findUicConflict, type ClusterForm } from './ClusterFormFields'
import { ClusterMatches } from './ClusterMatches'
import { DetailHeaderActions } from './DetailHeaderActions'
import { RelatedClustersSection, type ClusterCreatePrefill } from './RelatedClustersSection'
import { SystemMessageComposePopover } from './SystemMessageComposePopover'
import { useDeleteCluster } from './useDeleteCluster'

const LOANED_IN = '__loaned_in__'
const LOANED_OUT = '__loaned_out__'
const subUnitIdOf = (u: AdminUser) => u.sub_cluster_id

const seedForm = (c: AdminClinic | null): ClusterForm => ({
  name: c?.name ?? '',
  locationId: c?.location_id ?? null,
  uics: c?.uics ?? [],
  uicDraft: '',
})

interface AdminClinicDetailProps {
  clinic: AdminClinic | null
  startEditing?: boolean
  notice?: string | null
  createPrefill?: ClusterCreatePrefill | null
  onSelectUser: (user: AdminUser) => void
  onSelectClinic: (clinic: AdminClinic) => void
  onSelectRequest: (request: AccountRequest) => void
  onCreateRelatedCluster: (prefill: ClusterCreatePrefill) => void
  onCreateUserInCluster: (clinicId: string) => void
  onCreated: (clinicId: string, notice: string | null) => void
  onDeleted: (clinicId: string) => void
  onDirtyChange: (dirty: boolean) => void
  onHeaderActions: (node: ReactNode | null) => void
}

export function AdminClinicDetail({
  clinic,
  startEditing = false,
  notice = null,
  createPrefill,
  onSelectUser,
  onSelectClinic,
  onSelectRequest,
  onCreateRelatedCluster,
  onCreateUserInCluster,
  onCreated,
  onDeleted,
  onDirtyChange,
  onHeaderActions,
}: AdminClinicDetailProps) {
  const isCreateMode = clinic === null
  const clinicId = clinic?.id ?? null
  const { users, clinics, locations, loaded } = useAdminLists()
  const [editing, setEditing] = useState(isCreateMode || startEditing)
  const form = useEntityForm<ClusterForm>(seedForm(clinic))
  const { values, set, reset, commit, dirty } = form
  const { busy, error, setError, run } = useRunAction()
  const [success, setSuccess] = useState<string | null>(null)
  const [composeOpen, setComposeOpen] = useState(false)
  const isDevRole = useAuthStore(s => s.isDevRole)
  const messagesCtx = useMessagesContext()
  const { request: requestDelete, dialog: deleteDialog } = useDeleteCluster(onDeleted)
  useSystemInboxDrain(clinicId)

  useEffect(() => { if (notice) setError(notice) }, [notice, setError])

  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    if (clinic && !dirtyRef.current) reset(seedForm(clinic))
  }, [clinic, reset])

  useEffect(() => { onDirtyChange(editing && dirty) }, [editing, dirty, onDirtyChange])

  const requestsGen = useInvalidation('requests')
  const [requests, setRequests] = useState<AccountRequest[]>([])
  useEffect(() => {
    if (!clinicId) return
    let cancelled = false
    void getAllAccountRequests('pending')
      .then(rows => { if (!cancelled) setRequests(rows) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [clinicId, requestsGen])

  const subClustersGen = useInvalidation('subClusters')
  const [subUnits, setSubUnits] = useState<SubCluster[]>([])
  useEffect(() => {
    if (!clinicId) return
    let cancelled = false
    void fetchClinicSubClusters(clinicId).then(res => { if (!cancelled && res.ok) setSubUnits(res.data) })
    return () => { cancelled = true }
  }, [clinicId, subClustersGen])

  const peopleGen = useInvalidation('users', 'clinics')
  const [loans, setLoans] = useState<{ inUserIds: string[]; outMap: Map<string, string[]> }>({ inUserIds: [], outMap: new Map() })
  const [vaultMissing, setVaultMissing] = useState(false)
  useEffect(() => {
    if (!clinicId) return
    let cancelled = false
    void listClinicLoans(clinicId).then(res => { if (!cancelled) setLoans(res) })
    void clinicHasVault(clinicId).then(has => { if (!cancelled) setVaultMissing(!has) })
    return () => { cancelled = true }
  }, [clinicId, peopleGen])

  const canSave = !busy && dirty && !!values.name.trim() && !values.uicDraft && !findUicConflict(values.uics, clinics, clinicId)

  const create = async (): Promise<ServiceResult> => {
    const result = await createClinic({
      name: values.name.trim(),
      uics: values.uics,
      location_id: values.locationId,
      parent_clinic_id: createPrefill?.kind === 'sub-of' ? createPrefill.parentId : null,
      associated_clinic_ids: createPrefill?.kind === 'associated-with' ? [createPrefill.clinicId] : [],
    })
    if (!result.success) return result
    if (!result.id) return fail('The server did not return the new cluster.')
    const warnings = [...(result.warnings ?? [])]
    if (createPrefill?.kind === 'parent-of') {
      const reparent = await updateClinic(createPrefill.childId, { parent_clinic_id: result.id })
      if (!reparent.success) warnings.push(`the parent link failed: ${reparent.error}`)
    }
    commit()
    invalidate('clinics', 'users')
    onCreated(result.id, warnings.length > 0 ? `Cluster created, but ${warnings.join(', ')}` : null)
    return succeed()
  }

  const update = async (id: string): Promise<ServiceResult> => {
    const result = await updateClinic(id, {
      name: values.name.trim(),
      uics: values.uics,
      location_id: values.locationId,
    })
    if (!result.success) return result
    commit()
    setEditing(false)
    invalidate('clinics', 'users')
    return result.warnings?.length ? fail(`Saved, but ${result.warnings.join(', ')}`) : succeed()
  }

  const startEdit = () => {
    reset(seedForm(clinic))
    setError(null)
    setSuccess(null)
    setEditing(true)
  }
  const cancelEdit = () => {
    reset(seedForm(clinic))
    setError(null)
    setEditing(false)
  }

  const provisionVault = async (id: string) => {
    setSuccess(null)
    if (!await run(() => rescueClinicVault(id))) return
    setVaultMissing(false)
    setSuccess('Vault provisioned.')
  }

  const rescuePeers = async (locationId: string) => {
    setSuccess(null)
    let touched = 0
    const done = await run(async () => {
      const result = await rescueClinicAssociationsByLocation(locationId)
      if (result.success) touched = result.touched
      return result
    })
    if (!done) return
    setSuccess(`${touched} cluster${touched === 1 ? '' : 's'} associated again at this location.`)
    invalidate('clinics')
  }

  const assignHome = async (userId: string) => {
    if (!clinicId) return
    if (await run(() => setUserClinic(userId, clinicId))) invalidate('users', 'clinics')
  }

  const changeSubUnit = async (action: () => Promise<ServiceResult>) => {
    const done = await run(action)
    if (done) invalidate('subClusters', 'users')
    return done
  }

  const actionsRef = useRef({ save: () => {}, startEdit, cancelEdit, provisionVault, rescuePeers })
  actionsRef.current = {
    save: () => void run(() => (clinicId ? update(clinicId) : create())),
    startEdit,
    cancelEdit,
    provisionVault,
    rescuePeers,
  }

  const canMessage = isDevRole && !!messagesCtx
  const menuItems = useMemo<ContextMenuItem[]>(() => {
    if (!clinic) return []
    const { id, location_id: locationId } = clinic
    const items: ContextMenuItem[] = [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => actionsRef.current.startEdit() }]
    if (canMessage) items.push({ key: 'message', label: 'Message cluster', icon: MessageSquare, onAction: () => setComposeOpen(true) })
    if (locationId) items.push({ key: 'rescue', label: 'Associate peers again', icon: RefreshCw, onAction: () => void actionsRef.current.rescuePeers(locationId) })
    if (vaultMissing) items.push({ key: 'provision', label: 'Provision encryption identity', icon: Key, onAction: () => void actionsRef.current.provisionVault(id) })
    items.push({ key: 'delete', label: 'Delete cluster', icon: Trash2, destructive: true, onAction: () => requestDelete(clinic) })
    return items
  }, [clinic, canMessage, vaultMissing, requestDelete])

  useEffect(() => {
    onHeaderActions(busy ? null : (
      <DetailHeaderActions
        mode={isCreateMode ? 'create' : editing ? 'edit' : 'view'}
        canSave={canSave}
        onSave={() => actionsRef.current.save()}
        onBack={() => actionsRef.current.cancelEdit()}
        items={menuItems}
      />
    ))
    return () => onHeaderActions(null)
  }, [isCreateMode, editing, busy, canSave, menuItems, onHeaderActions])

  const assigned = useMemo(() => users.filter(u => clinicId !== null && u.clinic_id === clinicId), [users, clinicId])
  const loanGroups = useMemo<ExtraRosterGroup<AdminUser>[]>(() => [
    { id: LOANED_IN, name: 'Loaned in', items: users.filter(u => loans.inUserIds.includes(u.id) && u.clinic_id !== clinicId) },
    { id: LOANED_OUT, name: 'Loaned out', items: assigned.filter(u => (loans.outMap.get(u.id)?.length ?? 0) > 0) },
  ], [users, assigned, loans, clinicId])

  const renderRosterRow = useCallback((user: AdminUser, groupId: string) => {
    const targets = groupId === LOANED_OUT ? clinics.filter(c => loans.outMap.get(user.id)?.includes(c.id)) : []
    return (
      <UserRow
        key={user.id}
        firstName={user.first_name}
        lastName={user.last_name}
        middleInitial={user.middle_initial}
        rank={user.rank}
        lastActiveAt={user.last_active_at}
        subtitle={user.credential || user.email || ''}
        meta={targets.length > 0 && <p className="text-[9pt] text-themeblue2 truncate">{targets.map(t => t.name).join(' · ')}</p>}
        showChevron={false}
        onClick={() => onSelectUser(user)}
      />
    )
  }, [loans, clinics, onSelectUser])

  const location = locations.find(l => l.id === clinic?.location_id)
  const locationText = location ? [location.display_name, location.command].filter(Boolean).join(' · ') : clinic?.location

  return (
    <div className="pt-1">
      {(error || success) && (
        <div className={`${INSET} mb-3`}>
          <ErrorDisplay
            type={error ? 'error' : 'success'}
            message={error ?? success}
            onDismiss={() => { setError(null); setSuccess(null) }}
          />
        </div>
      )}

      {editing ? (
        <div className={busy ? 'opacity-50 pointer-events-none' : undefined}>
          <ClusterFormFields
            form={values}
            set={set}
            clinic={clinic}
            clinics={clinics}
            locations={locations}
            onSelectClinic={onSelectClinic}
          />
        </div>
      ) : clinic && (
        <div className={busy ? 'opacity-50 pointer-events-none' : undefined}>
          <div className={`${INSET} py-3`}>
            <p className="text-sm font-semibold text-primary">{clinic.name}</p>
            {locationText && <p className="text-[9pt] text-tertiary mt-0.5">{locationText}</p>}
            {clinic.uics.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">{clinic.uics.map(uic => <UicBadge key={uic} uic={uic} />)}</div>
            )}
          </div>
          <ClusterMatches
            clinic={clinic}
            users={users}
            requests={requests}
            onAssign={user => void assignHome(user.id)}
            onSelectRequest={onSelectRequest}
          />
          <ClusterRosterSection
            subUnits={subUnits}
            members={assigned}
            subUnitIdOf={subUnitIdOf}
            extraGroups={loanGroups}
            renderItem={renderRosterRow}
            cardClassName=""
            headerClassName={INSET}
            loading={!loaded}
            emptyText="No users assigned."
            addActions={[{ key: 'user', label: 'Create user', icon: UserPlus, onAction: () => onCreateUserInCluster(clinic.id) }]}
            onCreateSubUnit={name => changeSubUnit(() => adminCreateSubCluster(clinic.id, name))}
            onRenameSubUnit={(id, name) => changeSubUnit(() => adminRenameSubCluster(id, name))}
            onDeleteSubUnit={id => changeSubUnit(async () => {
              const result = await adminDeleteSubCluster(id)
              if (result.success) await bustUserCache()
              return result
            })}
          />
          <RelatedClustersSection
            clinic={clinic}
            clinics={clinics}
            onSelectClinic={onSelectClinic}
            onCreateRelatedCluster={onCreateRelatedCluster}
          />
        </div>
      )}

      {clinic && messagesCtx && (
        <SystemMessageComposePopover
          isOpen={composeOpen}
          title={`Message ${clinic.name}`}
          onClose={() => setComposeOpen(false)}
          onSend={text => messagesCtx.sendSystemMessageToClinic(clinic.id, text)}
        />
      )}
      {deleteDialog}
    </div>
  )
}
