import { useEffect, useState, useCallback, useRef } from 'react'
import { clusterLabel } from '../../Utilities/clusterLabel'
import { rankForComponent } from '../../Utilities/rank'
import { type SupervisorAssignableRole } from '../../Utilities/roles'
import { Building2, Check, Pencil, Trash2, Camera, Send, ArrowRightLeft, KeyRound, AlertCircle } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import type { StackNav } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { PickerInput, TextInput } from '@/Components/primitives/FormInputs'
import { FieldLabel } from '@/Components/primitives/FieldCell'
import { RoleToggles } from './RoleToggles'
import { Skeleton } from '@/Components/primitives/Skeleton'
import { ResetPasswordForm } from '../Admin/ResetPasswordForm'
import { INSET, INSET_L } from '@/Components/primitives/rowDensity'
import {
  getMemberProfile,
  updateMemberProfile,
  setMemberRoles,
  removeSoldierFromClinic,
  loanSoldierToClinic,
  loanSoldierToAssociatedClinic,
  transferSoldierToClinic,
  endLoanFromClinic,
  supervisorResetUserPassword,
  supervisorUpdateUserEmail,
  type MemberProfileData,
} from '../../lib/supervisorService'
import { isValidEmail } from '../../lib/adminService'
import { getAssociatedClinicCode } from '../../lib/clinicAssociationService'
import { setMemberSubCluster } from '../../lib/subClusterService'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { supabase } from '../../lib/supabase'
import { useResetPasswordFlow } from '../../Hooks/useResetPasswordFlow'
import { useBarcodeScanner } from '../../Hooks/useBarcodeScanner'
import { invalidate } from '../../stores/useInvalidationStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { fail } from '../../lib/result'
import { runSaveSteps, type SaveStep } from '../../lib/saveSteps'
import { useConfirmAction } from '../../Hooks/useConfirmAction'

type Role = SupervisorAssignableRole

export type MemberEditAction = 'edit' | 'loans' | 'transfer' | 'reset'

interface TransferTarget {
  memberId: string
  member: string
  code?: string
  clinicId?: string
  clinicName?: string
}

interface MemberEditPopoverProps {
  isOpen: boolean
  surface?: 'overlay' | 'pane'
  memberId: string | null
  clinicId: string | null
  fallbackProfile?: MemberProfileData
  loanState?: 'loaned-in' | 'loaned-out' | 'home'
  loans?: { clinicId: string; clinicName: string }[]
  associatedClinics?: { clinicId: string; clinicName: string; uics: string[]; location: string | null }[]
  hideClusterActions?: boolean
  initialAction?: MemberEditAction
  onClose: () => void
  onChanged: () => void
}

export function MemberEditPopover({
  isOpen,
  surface = 'overlay',
  memberId,
  clinicId,
  fallbackProfile,
  loanState = 'home',
  loans,
  associatedClinics,
  hideClusterActions = false,
  initialAction,
  onClose,
  onChanged,
}: MemberEditPopoverProps) {
  const [fetchedLoans, setFetchedLoans] = useState<{ clinicId: string; clinicName: string }[]>([])
  useEffect(() => {
    if (loans || !isOpen || !memberId) return
    let cancelled = false
    supabase
      .from('profile_clinic_loans')
      .select('clinic_id, clinic:clinics(name)')
      .eq('user_id', memberId)
      .then(({ data }) => {
        if (cancelled) return
        const rows = (data ?? []) as Array<{ clinic_id: string; clinic: { name: string } | null }>
        setFetchedLoans(rows
          .filter((r) => !!r.clinic)
          .map((r) => ({ clinicId: r.clinic_id, clinicName: r.clinic!.name })))
      })
    return () => { cancelled = true }
  }, [loans, isOpen, memberId])
  const activeLoans = loans ?? fetchedLoans
  const [profile, setProfile] = useState<MemberProfileData | null>(null)
  const [loading, setLoading] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [rank, setRank] = useState('')
  const [component, setComponent] = useState('')
  const [roles, setRoles] = useState<Role[]>(['medic'])
  const [editEmail, setEditEmail] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ranksByComponent, setRanksByComponent] = useState<Record<string, readonly string[]> | null>(null)
  const [componentOptions, setComponentOptions] = useState<string[]>([])
  const navRef = useRef<StackNav | null>(null)

  const { subClusters } = useSubClusters()
  const primaryClinicId = useAuthStore((s) => s.clinicId)
  const [sectionId, setSectionId] = useState('')
  const [origSectionId, setOrigSectionId] = useState('')
  useEffect(() => {
    if (!isOpen || !memberId) { setSectionId(''); setOrigSectionId(''); return }
    let cancelled = false
    supabase.from('profiles').select('sub_cluster_id').eq('id', memberId).single().then(({ data }) => {
      if (cancelled) return
      const v = (data?.sub_cluster_id as string | null) ?? ''
      setSectionId(v); setOrigSectionId(v)
    })
    return () => { cancelled = true }
  }, [isOpen, memberId])

  useEffect(() => {
    if (isOpen && !ranksByComponent) {
      import('../../Data/User').then((mod) => {
        setRanksByComponent(mod.ranksByComponent)
        setComponentOptions(mod.components)
      })
    }
  }, [isOpen, ranksByComponent])

  const seedEdit = useCallback((p: MemberProfileData) => {
    setRank(p.rank ?? '')
    setComponent(p.component ?? '')
    setRoles((p.roles ?? ['medic']) as Role[])
    setEditEmail(p.email ?? '')
  }, [])

  const fallbackRef = useRef(fallbackProfile)
  fallbackRef.current = fallbackProfile
  const [loadFailed, setLoadFailed] = useState(false)
  useEffect(() => {
    if (!isOpen || !memberId) return
    let cancelled = false
    setLoading(true)
    setEditMode(false)
    setError(null)
    setLoadFailed(false)
    getMemberProfile(memberId).then((result) => {
      if (cancelled) return
      const fallback = fallbackRef.current
      if (!result.success) {
        setLoadFailed(true)
        setEditMode(false)
        setError(`The profile did not load: ${result.error}`)
      }
      const next: MemberProfileData = result.success
        ? {
            firstName: result.firstName,
            lastName: result.lastName,
            middleInitial: result.middleInitial,
            credential: result.credential,
            component: result.component,
            rank: result.rank,
            uic: result.uic,
            roles: result.roles,
            email: result.email ?? fallback?.email ?? null,
            homeClinicId: result.homeClinicId ?? fallback?.homeClinicId ?? null,
            homeClinicName: result.homeClinicName ?? fallback?.homeClinicName ?? null,
          }
        : (fallback ?? {
            firstName: null,
            lastName: null,
            middleInitial: null,
            credential: null,
            component: null,
            rank: null,
            uic: null,
            roles: ['medic'],
            email: null,
            homeClinicId: null,
            homeClinicName: null,
          })
      setProfile(next)
      seedEdit(next)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [isOpen, memberId, seedEdit])

  const memberHomeClinic = profile?.homeClinicId ?? (loanState === 'loaned-in' ? null : clinicId)
  const sectionApplicable = !!primaryClinicId && memberHomeClinic === primaryClinicId && subClusters.length > 0

  const handleClose = useCallback(() => {
    setEditMode(false)
    setSaving(false)
    setError(null)
    setLoansMode(false)
    onClose()
  }, [onClose])

  const cancelEdit = () => {
    if (profile) seedEdit(profile)
    setSectionId(origSectionId)
    setError(null)
    setEditMode(false)
  }

  const newEmail = editEmail.trim()
  const componentChanged = component !== (profile?.component ?? '')
  const rankChanged = rank !== (profile?.rank ?? '')
  const rolesChanged = [...roles].sort().join() !== [...(profile?.roles ?? ['medic'])].sort().join()
  const emailChanged = newEmail.toLowerCase() !== (profile?.email ?? '').toLowerCase()
  const sectionChanged = sectionApplicable && sectionId !== origSectionId
  const emailInvalid = emailChanged && !isValidEmail(newEmail)
  const canSave = !saving && !emailInvalid
    && (componentChanged || rankChanged || rolesChanged || emailChanged || sectionChanged)

  const handleSave = async () => {
    if (!memberId || !canSave) return
    setSaving(true)
    setError(null)
    const steps: SaveStep[] = []
    if (emailChanged) steps.push({ label: 'email', run: () => supervisorUpdateUserEmail(memberId, newEmail) })
    if (componentChanged || rankChanged) {
      steps.push({
        label: 'rank and component',
        run: () => updateMemberProfile(memberId, {
          component: componentChanged ? component : undefined,
          rank: rankChanged ? rank : undefined,
        }),
      })
    }
    if (rolesChanged) steps.push({ label: 'roles', run: () => setMemberRoles(memberId, roles) })
    if (sectionChanged) steps.push({ label: 'section', run: () => setMemberSubCluster(memberId, sectionId || null) })
    const failure = await runSaveSteps(steps)
    invalidate('users', 'clinics')
    setSaving(false)
    onChanged()
    if (failure) setError(failure)
    else handleClose()
  }

  const handleConfirmDelete = useCallback(async () => {
    if (!memberId) return
    setSaving(true)
    setError(null)
    const r = loanState === 'loaned-in' && clinicId
      ? await endLoanFromClinic(memberId, clinicId)
      : await removeSoldierFromClinic(memberId)
    setSaving(false)
    setConfirmDelete(false)
    if (!r.success) {
      setError(r.error)
      return
    }
    invalidate('users', 'clinics')
    onChanged()
    handleClose()
  }, [memberId, clinicId, loanState, onChanged, handleClose])

  const [loansMode, setLoansMode] = useState(false)
  const [selectedLoanIds, setSelectedLoanIds] = useState<Set<string>>(new Set())
  const [rowState, setRowState] = useState<Map<string, 'idle' | 'busy' | 'done' | 'error'>>(new Map())
  const [rowError, setRowError] = useState<Map<string, string>>(new Map())
  const [loansApplying, setLoansApplying] = useState(false)
  const [pendingCode, setPendingCode] = useState('')

  useEffect(() => {
    if (!loansMode) return
    setSelectedLoanIds(new Set(activeLoans.map((l) => l.clinicId)))
  }, [loansMode, activeLoans])

  useEffect(() => {
    if (!loansMode) return
    setRowState(new Map())
    setRowError(new Map())
    setPendingCode('')
  }, [loansMode])

  const toggleLoanSelection = useCallback((cId: string) => {
    if (loansApplying) return
    setSelectedLoanIds((prev) => {
      const next = new Set(prev)
      if (next.has(cId)) next.delete(cId)
      else next.add(cId)
      return next
    })
  }, [loansApplying])

  const homeClinicId = profile?.homeClinicId ?? null
  const homeClinicName = profile?.homeClinicName ?? null
  const loanRows = (() => {
    const map = new Map<string, { clinicId: string; clinicName: string; subtitle?: string }>()
    for (const c of activeLoans) {
      if (c.clinicId === homeClinicId) continue
      map.set(c.clinicId, { clinicId: c.clinicId, clinicName: c.clinicName })
    }
    for (const c of associatedClinics ?? []) {
      if (c.clinicId === homeClinicId) continue
      if (!map.has(c.clinicId)) {
        const subtitle = [c.uics.join(', '), c.location].filter(Boolean).join(' · ')
        map.set(c.clinicId, { clinicId: c.clinicId, clinicName: c.clinicName, subtitle: subtitle || undefined })
      }
    }
    return Array.from(map.values())
  })()

  const isLoanedInView = loanState === 'loaned-in'
  const canToggleRow = useCallback((cId: string) => {
    if (loansApplying) return false
    if (isLoanedInView) return cId === clinicId
    return true
  }, [loansApplying, isLoanedInView, clinicId])

  const postSaveCount = selectedLoanIds.size + (pendingCode ? 1 : 0)
  const overCap = postSaveCount > 4
  const loansChanged = !!pendingCode
    || selectedLoanIds.size !== activeLoans.length
    || activeLoans.some((l) => !selectedLoanIds.has(l.clinicId))

  const applyLoanChanges = useCallback(async () => {
    if (!memberId || loansApplying) return
    if (overCap) return
    setLoansApplying(true)
    setRowState(new Map())
    setRowError(new Map())

    const original = new Set(activeLoans.map((l) => l.clinicId))
    const additions = Array.from(selectedLoanIds).filter((id) => !original.has(id))
    const removals = Array.from(original).filter((id) => !selectedLoanIds.has(id))

    const markRow = (cId: string, state: 'idle' | 'busy' | 'done' | 'error', err?: string) => {
      setRowState((prev) => new Map(prev).set(cId, state))
      if (err) setRowError((prev) => new Map(prev).set(cId, err))
    }

    for (const cId of removals) {
      markRow(cId, 'busy')
      const r = await endLoanFromClinic(memberId, cId)
      markRow(cId, r.success ? 'done' : 'error', r.success ? undefined : r.error)
    }
    for (const cId of additions) {
      markRow(cId, 'busy')
      const r = await loanSoldierToAssociatedClinic(memberId, cId)
      markRow(cId, r.success ? 'done' : 'error', r.success ? undefined : r.error)
    }
    if (pendingCode) {
      markRow('__pending__', 'busy')
      const r = await loanSoldierToClinic(memberId, pendingCode)
      markRow('__pending__', r.success ? 'done' : 'error', r.success ? undefined : r.error)
      if (r.success) setPendingCode('')
    }

    invalidate('users', 'clinics')
    onChanged()
    const { data } = await supabase
      .from('profile_clinic_loans')
      .select('clinic_id, clinic:clinics(name)')
      .eq('user_id', memberId)
    const rows = (data ?? []) as Array<{ clinic_id: string; clinic: { name: string } | null }>
    const refreshed = rows
      .filter((r) => !!r.clinic)
      .map((r) => ({ clinicId: r.clinic_id, clinicName: r.clinic!.name }))
    setFetchedLoans(refreshed)
    setSelectedLoanIds(new Set(refreshed.map((l) => l.clinicId)))
    setLoansApplying(false)
  }, [memberId, loansApplying, overCap, activeLoans, selectedLoanIds, pendingCode, onChanged])

  const resetPw = useResetPasswordFlow(supervisorResetUserPassword)
  const [resetError, setResetError] = useState<string | null>(null)

  const closeReset = useCallback(() => {
    setResetError(null)
    resetPw.reset()
    resetPw.cancelConfirm()
  }, [resetPw])

  const handleResetSubmit = useCallback(async () => {
    if (!resetPw.confirmingUserId) return
    const r = await resetPw.submit()
    if (!r.success) {
      setResetError(r.error)
      return
    }
    closeReset()
    navRef.current?.pop()
  }, [resetPw, closeReset])

  const [moveCode, setMoveCode] = useState('')

  const appliedActionRef = useRef<MemberEditAction | null>(null)
  useEffect(() => {
    if (!isOpen) { appliedActionRef.current = null; return }
    if (!initialAction || appliedActionRef.current === initialAction) return
    appliedActionRef.current = initialAction
    if (initialAction === 'edit') { setEditMode(true); return }
    if (initialAction === 'loans') { setLoansMode(true); navRef.current?.push('loans'); return }
    if (initialAction === 'transfer') { navRef.current?.push('transfer'); return }
    resetPw.reset()
    setResetError(null)
    navRef.current?.push('reset')
  }, [isOpen, initialAction, resetPw])
  const [scanning, setScanning] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const {
    isScanning,
    error: scanError,
    result: scanResult,
    startScanning,
    stopScanning,
    clearResult,
  } = useBarcodeScanner()

  const closeMove = useCallback(() => {
    if (scanning) {
      stopScanning()
      setScanning(false)
    }
    setMoveCode('')
  }, [scanning, stopScanning])

  const { request: requestTransfer, dialog: transferDialog } = useConfirmAction<TransferTarget>({
    title: (t) => `Transfer ${t.member} to ${t.clinicName ?? `the cluster with code ${t.code}`}?`,
    subtitle: 'The home cluster changes. All loans end.',
    confirmLabel: 'Transfer',
    variant: 'warning',
    run: async (t) => {
      let code = t.code
      if (t.clinicId) {
        const found = await getAssociatedClinicCode(t.clinicId)
        if (!found.success) return found
        code = found.code ?? undefined
      }
      if (!code) return fail('That cluster has no active code. Its supervisor must refresh the code.')
      return transferSoldierToClinic(t.memberId, code)
    },
    onDone: () => {
      invalidate('users', 'clinics')
      onChanged()
      closeMove()
      handleClose()
    },
  })

  const askTransfer = (target: Pick<TransferTarget, 'code' | 'clinicId' | 'clinicName'>) => {
    if (!memberId) return
    const member = [profile?.rank, profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || 'this member'
    requestTransfer({ ...target, memberId, member })
  }

  const handleToggleScan = useCallback(() => {
    if (scanning) {
      setScanning(false)
      stopScanning()
    } else {
      setScanning(true)
      requestAnimationFrame(() => {
        if (videoRef.current) startScanning(videoRef.current)
      })
    }
  }, [scanning, startScanning, stopScanning])

  useEffect(() => {
    if (!scanResult) return
    setScanning(false)
    stopScanning()
    askTransfer({ code: scanResult })
    clearResult()
  }, [scanResult]) // eslint-disable-line react-hooks/exhaustive-deps

  const removeLabel = loanState === 'loaned-in' ? 'End loan' : 'Remove'
  const removeSubtitle =
    loanState === 'loaned-in'
      ? 'Sends this soldier back to their home cluster.'
      : loanState === 'loaned-out'
        ? 'Recalls the loan and removes this soldier from the cluster.'
        : 'They will no longer be associated with this cluster.'

  const title = (() => {
    if (!profile) return ''
    const last = profile.lastName ?? ''
    const first = profile.firstName ?? ''
    const mi = profile.middleInitial ? ` ${profile.middleInitial}.` : ''
    return `${profile.rank ? profile.rank + ' ' : ''}${last}, ${first}${mi}`
  })()

  const detailActions: ContextMenuItem[] = []
  if (profile && !editMode) {
    if (!loadFailed) {
      detailActions.push({
        key: 'edit',
        icon: Pencil,
        label: 'Edit',
        onAction: () => setEditMode(true),
      })
    }
    if (!hideClusterActions) {
      detailActions.push({
        key: 'loans',
        icon: Send,
        label: activeLoans.length > 0 ? `Loans (${activeLoans.length}/4)` : 'Loans',
        onAction: () => { setLoansMode(true); navRef.current?.push('loans') },
      })
    }
    if (!hideClusterActions && loanState !== 'loaned-in') {
      detailActions.push({
        key: 'transfer',
        icon: ArrowRightLeft,
        label: 'Transfer',
        onAction: () => navRef.current?.push('transfer'),
      })
    }
    detailActions.push({
      key: 'reset',
      icon: KeyRound,
      label: 'Reset password',
      onAction: () => {
        resetPw.reset()
        setResetError(null)
        navRef.current?.push('reset')
      },
    })
    if (!hideClusterActions) {
      detailActions.push({
        key: 'remove',
        icon: Trash2,
        label: removeLabel,
        destructive: true,
        onAction: () => setConfirmDelete(true),
      })
    }
  }
  const detailHeaderLeft = detailActions.length > 0
    ? <OverlayHeaderMenu items={detailActions} align="left" />
    : undefined

  const detailBody = (
    <>
      {!profile ? null : (
            <div>
              {(error || (editMode && emailInvalid)) && (
                <div className={`${INSET} py-2`}>
                  <ErrorPill>{error ?? 'Enter a valid email address.'}</ErrorPill>
                </div>
              )}
              {[
                { label: 'Credential', value: profile.credential || '—' },
                { label: 'UIC', value: profile.uic || '—' },
              ].map((row) => (
                <div key={row.label} className={`flex items-center justify-between border-b border-primary/6 ${INSET} py-3`}>
                  <FieldLabel className="w-24">{row.label}</FieldLabel>
                  <span className="text-sm text-primary truncate ml-3">{row.value}</span>
                </div>
              ))}

              <div className={`flex items-center justify-between gap-3 border-b border-primary/6 ${INSET} py-3`}>
                <FieldLabel className="w-24">Email</FieldLabel>
                {editMode ? (
                  <TextInput
                    bare
                    type="email"
                    value={editEmail}
                    onChange={setEditEmail}
                    placeholder="Email"
                    inputClassName="flex-1 min-w-0 bg-transparent text-right text-sm text-primary placeholder:text-tertiary focus:outline-none ml-3"
                  />
                ) : (
                  <span className="text-sm text-primary truncate ml-3">{profile.email || '—'}</span>
                )}
              </div>

              <div className={`flex items-center justify-between gap-3 border-b border-primary/6 ${editMode ? INSET_L : `${INSET} py-3`}`}>
                <FieldLabel className="w-24">Component</FieldLabel>
                {editMode ? (
                  <div className="flex-1 min-w-0 max-w-[200px]">
                    <PickerInput
                      value={component}
                      onChange={(val) => {
                        setComponent(val)
                        setRank(prev => rankForComponent(ranksByComponent?.[val], prev))
                      }}
                      options={componentOptions}
                      placeholder="Component"
                    />
                  </div>
                ) : (
                  <span className="text-sm text-primary truncate">{profile.component || '—'}</span>
                )}
              </div>

              <div className={`flex items-center justify-between gap-3 border-b border-primary/6 ${editMode && component && ranksByComponent ? INSET_L : `${INSET} py-3`}`}>
                <FieldLabel className="w-24">Rank</FieldLabel>
                {editMode ? (
                  component && ranksByComponent ? (
                    <div className="flex-1 min-w-0 max-w-[200px]">
                      <PickerInput
                        value={rank}
                        onChange={setRank}
                        options={ranksByComponent[component] ?? []}
                        placeholder="Rank"
                      />
                    </div>
                  ) : (
                    <span className="text-[9pt] text-tertiary italic">component required</span>
                  )
                ) : (
                  <span className="text-sm text-primary truncate">{profile.rank || '—'}</span>
                )}
              </div>

              <div className={`flex items-center justify-between gap-3 border-b border-primary/6 ${INSET} py-3`}>
                <FieldLabel className="w-24">Roles</FieldLabel>
                {editMode ? (
                  <RoleToggles roles={roles} onChange={setRoles} />
                ) : (
                  <span className="text-sm text-primary truncate capitalize">
                    {(profile.roles ?? ['medic']).join(', ')}
                  </span>
                )}
              </div>

              {sectionApplicable && (
                <div className={`flex items-center justify-between gap-3 border-t border-primary/6 ${editMode ? INSET_L : `${INSET} py-3`}`}>
                  <FieldLabel className="w-24">Section</FieldLabel>
                  {editMode ? (
                    <div className="flex-1 min-w-0 max-w-[200px]">
                      <PickerInput
                        value={sectionId}
                        onChange={setSectionId}
                        options={[{ value: '', label: 'HQ / Unassigned' }, ...subClusters.map((s) => ({ value: s.id, label: s.name }))]}
                        placeholder="HQ / Unassigned"
                      />
                    </div>
                  ) : (
                    <span className="text-sm text-primary truncate">
                      {subClusters.find((s) => s.id === sectionId)?.name ?? 'HQ / Unassigned'}
                    </span>
                  )}
                </div>
              )}

            </div>
          )}
    </>
  )

  const transferBody = (
          <div>
            {associatedClinics && associatedClinics.length > 0 && (
              <div className="border-b border-primary/6">
                <p className={`${INSET} pt-3 pb-1 text-[9pt] font-semibold text-tertiary uppercase tracking-widest`}>Associated</p>
                <div className="ml-(--inset-l) mr-(--inset-r) px-2 pb-2 space-y-1">
                  {associatedClinics.map((c) => {
                    return (
                      <button
                        key={c.clinicId}
                        type="button"
                        onClick={() => askTransfer({ clinicId: c.clinicId, clinicName: clusterLabel(c.clinicId, c.clinicName) })}
                        className="w-full flex items-center gap-3 py-2 px-2 rounded-lg text-left transition-all hover:bg-secondary/5 active:scale-95"
                      >
                        <div className="w-8 h-8 rounded-full flex items-center justify-center bg-tertiary/10 shrink-0">
                          <Building2 size={14} className="text-tertiary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-primary truncate">{clusterLabel(c.clinicId, c.clinicName)}</p>
                          {(c.uics.length > 0 || c.location) && (
                            <p className="text-[9pt] text-tertiary truncate">
                              {[c.uics.join(', '), c.location].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div className={`flex items-center gap-3 border-b border-primary/6 ${INSET} py-3`}>
              <FieldLabel className="w-24">Code</FieldLabel>
              <TextInput
                bare
                value={moveCode}
                onChange={(val) => setMoveCode(val.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && moveCode) askTransfer({ code: moveCode })
                }}
                placeholder="Enter cluster code"
                maxLength={8}
                inputClassName="flex-1 bg-transparent font-mono tracking-[0.15em] text-primary placeholder:font-sans placeholder:tracking-normal placeholder:text-tertiary focus:outline-none text-sm min-w-0"
              />
            </div>

            {scanning && (
              <div className={`${INSET} py-3`}>
                <div className="relative w-full aspect-4/3 rounded-lg overflow-hidden bg-black/5 border border-tertiary/10">
                  <video
                    ref={videoRef}
                    className="absolute inset-0 w-full h-full object-cover"
                    playsInline
                    muted
                  />
                  {!isScanning && !scanError && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <p className="text-[10pt] text-tertiary">Starting camera…</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {scanError && <p className={`${INSET} py-2 text-[10pt] text-themeredred`}>{scanError}</p>}

            <p className={`${INSET} py-2 text-[9pt] text-tertiary border-t border-primary/6`}>
              Select a cluster, enter its code, or scan its code.
            </p>
          </div>
  )

  const loansBody = (
          <div>
            <p className={`${INSET} pt-3 pb-1 text-[9pt] font-semibold text-tertiary uppercase tracking-widest`}>
              {`Loans (${postSaveCount}/4)`}
            </p>
            {overCap && <p className={`${INSET} pb-2 text-[10pt] text-themeredred`}>The limit is 4 loans. Remove one to save.</p>}
            {homeClinicId && homeClinicName && (
              <div className="ml-(--inset-l) mr-(--inset-r) px-2 pb-1">
                <div className="w-full flex items-center gap-3 py-2 px-2 rounded-lg bg-themeblue3/5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-primary truncate">{clusterLabel(homeClinicId, homeClinicName)}</p>
                  </div>
                  <span className="shrink-0 text-[9pt] font-semibold text-themeblue3 uppercase tracking-widest">Home</span>
                </div>
              </div>
            )}
            {loanRows.length === 0 ? (
              <p className={`${INSET} py-3 text-[10pt] text-tertiary`}>No clusters available. Use the code field below to loan to an unrelated cluster.</p>
            ) : (
              <div className="ml-(--inset-l) mr-(--inset-r) px-2 pb-2 space-y-1">
                {loanRows.map((c) => {
                  const checked = selectedLoanIds.has(c.clinicId)
                  const toggleable = canToggleRow(c.clinicId)
                  const state = rowState.get(c.clinicId) ?? 'idle'
                  const err = rowError.get(c.clinicId)
                  const handleRowActivate = () => {
                    if (!toggleable) return
                    toggleLoanSelection(c.clinicId)
                  }
                  return (
                    <div
                      key={c.clinicId}
                      role="button"
                      tabIndex={toggleable ? 0 : -1}
                      aria-disabled={!toggleable}
                      onClick={handleRowActivate}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleRowActivate()
                        }
                      }}
                      className={`w-full flex items-center gap-3 py-2 px-2 rounded-lg text-left transition-all ${
                        toggleable ? 'cursor-pointer hover:bg-secondary/5 active:scale-95' : ''
                      } ${checked ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3' : ''}`}
                    >
                      <div className="w-8 h-8 rounded-full flex items-center justify-center bg-tertiary/10 shrink-0">
                        {state === 'busy'
                          ? <Skeleton className="w-full h-full rounded-full" />
                          : state === 'error'
                            ? <AlertCircle size={14} className="text-themeredred" />
                            : <Building2 size={14} className="text-tertiary" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-primary truncate">{clusterLabel(c.clinicId, c.clinicName)}</p>
                        {(c.subtitle || err) && (
                          <p className={`text-[9pt] truncate ${err ? 'text-themeredred' : 'text-tertiary'}`}>
                            {err ?? c.subtitle}
                          </p>
                        )}
                      </div>
                      {checked && <Check size={14} className="text-themeblue2 shrink-0" />}
                    </div>
                  )
                })}
              </div>
            )}

            {!isLoanedInView && (
              <div className="border-t border-primary/6">
                <p className={`${INSET} pt-3 pb-1 text-[9pt] font-semibold text-tertiary uppercase tracking-widest`}>Add by code</p>
                <div className={`flex items-center border-b border-primary/6 ${INSET} py-3`}>
                  <TextInput
                    bare
                    value={pendingCode}
                    onChange={(val) => setPendingCode(val.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8))}
                    placeholder="Cluster code"
                    maxLength={8}
                    disabled={loansApplying}
                    inputClassName="flex-1 bg-transparent font-mono tracking-[0.15em] text-primary placeholder:font-sans placeholder:tracking-normal placeholder:text-tertiary focus:outline-none text-sm min-w-0 disabled:opacity-40"
                  />
                  {rowState.get('__pending__') === 'busy' && <Skeleton className="w-14 h-2.5 rounded-full ml-2 shrink-0" />}
                </div>
                {rowError.get('__pending__') && (
                  <p className={`${INSET} py-2 text-[10pt] text-themeredred`}>{rowError.get('__pending__')}</p>
                )}
              </div>
            )}

            <p className={`${INSET} py-2 text-[9pt] text-tertiary border-t border-primary/6`}>
              {isLoanedInView
                ? 'You can only end the loan from your own cluster. The home-cluster supervisor manages other loans.'
                : 'Tap a row to add or end a loan. Then tap Save.'}
            </p>
          </div>
  )

  const resetBody = memberId ? (
          <div>
            <ResetPasswordForm value={resetPw.value} onChange={resetPw.setValue} />
            {resetError && (
              <div className={`${INSET} py-2`}>
                <ErrorPill>{resetError}</ErrorPill>
              </div>
            )}
          </div>
  ) : null

  const screens = {
    detail: {
      title,
      flush: true,
      headerLeft: detailHeaderLeft,
      onBack: editMode ? cancelEdit : undefined,
      headerActions: editMode && canSave ? (
        <PillButton icon={Check} iconSize={18} label="Save" accent="success" onClick={() => void handleSave()} />
      ) : undefined,
      render: () => (
        <>
          {detailBody}
          <ConfirmDialog
            visible={confirmDelete}
            title={`${removeLabel}?`}
            subtitle={removeSubtitle}
            confirmLabel={removeLabel}
            variant="danger"
            processing={saving}
            onConfirm={handleConfirmDelete}
            onCancel={() => setConfirmDelete(false)}
          />
        </>
      ),
    },
    loans: {
      title: 'Loans',
      flush: true,
      previewMaxHeight: '60dvh',
      onBack: (nav: StackNav) => { if (!loansApplying) { setLoansMode(false); nav.pop() } },
      headerActions: loansChanged && !overCap && !loansApplying ? (
        <PillButton icon={Check} iconSize={18} label="Save" accent="success" onClick={() => void applyLoanChanges()} />
      ) : undefined,
      render: () => loansBody,
    },
    transfer: {
      title: 'Transfer to cluster',
      flush: true,
      previewMaxHeight: '60dvh',
      onBack: (nav: StackNav) => { closeMove(); nav.pop() },
      footer: (
        <FooterPill>
          <ActionButton
            icon={Camera}
            label={scanning ? 'Stop scan' : 'Scan QR'}
            variant={scanning ? 'success' : 'default'}
            onClick={handleToggleScan}
          />
        </FooterPill>
      ),
      headerActions: moveCode ? (
        <PillButton icon={Check} iconSize={18} label="Transfer" accent="success" onClick={() => askTransfer({ code: moveCode })} />
      ) : undefined,
      render: () => <>{transferBody}{transferDialog}</>,
    },
    reset: {
      title: 'Reset password',
      flush: true,
      maxWidth: 380,
      onBack: (nav: StackNav) => { closeReset(); nav.pop() },
      headerActions: memberId && !resetPw.processing && resetPw.valid ? (
        <PillButton icon={Check} label="Reset password" accent="success" onClick={() => resetPw.requestConfirm(memberId)} />
      ) : undefined,
      render: () => (
        <>
          {resetBody}
          <ConfirmDialog
            visible={!!resetPw.confirmingUserId}
            title={`Reset password for ${title || 'this user'}?`}
            subtitle="The new password takes effect immediately. The user is not notified."
            confirmLabel="Reset"
            variant="danger"
            processing={resetPw.processing}
            onConfirm={handleResetSubmit}
            onCancel={resetPw.cancelConfirm}
          />
        </>
      ),
    },
  }

  const busy = loading || !profile || saving || loansApplying

  if (surface === 'pane') {
    return (
      <PaneStack
        isOpen={isOpen}
        onClose={handleClose}
        navRef={navRef}
        initial={{ key: 'detail' }}
        screens={screens}
        loading={busy}
      />
    )
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={handleClose}
      navRef={navRef}
      initial={{ key: 'detail' }}
      screens={screens}
      maxWidth={360}
      previewMaxHeight="55dvh"
      loading={busy}
    />
  )
}
