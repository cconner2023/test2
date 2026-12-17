import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Mail, Trash2 } from 'lucide-react'
import { TextInput, TextArea } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { INSET } from '@/Components/primitives/rowDensity'
import { CardLabel } from '@/Components/primitives/Section'
import { isAssignableRole } from '../../Utilities/roles'
import {
  approveAccountRequest,
  deleteAccountRequest,
  isValidEmail,
  sendApprovalEmail,
  setUserClinic,
  setUserRoles,
  updateAccountRequestEmail,
  updateUserProfile,
} from '../../lib/adminService'
import type { AdminUser } from '../../lib/adminService'
import type { AccountRequest } from '../../lib/accountRequestService'
import { newAdminUser } from '../../lib/adminModel'
import { buildMailtoHref } from '../../lib/mailto'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import { runSaveSteps, type SaveStep } from '../../lib/saveSteps'
import { invalidate } from '../../stores/useInvalidationStore'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'
import { ClinicPickerInput } from './AdminPickers'
import { FIELD_TEXT, FieldRow } from './FieldRow'
import { RolePicker } from './RolePicker'
import { UserIdentityFields, isUicValid, type UserIdentity } from './UserIdentityFields'

const isMilEmail = (e: string) => (e.trim().toLowerCase().split('@')[1] ?? '').endsWith('.mil')

interface RequestForm extends Record<string, unknown>, UserIdentity {
  email: string
  clinicId: string
  roles: string[]
  intro: string
}

const seedForm = (r: AccountRequest): RequestForm => ({
  email: r.email || '',
  firstName: r.first_name || '',
  lastName: r.last_name || '',
  middleInitial: r.middle_initial || '',
  credential: r.credential || '',
  component: r.component || '',
  rank: r.rank || '',
  uic: r.uic || '',
  clinicId: '',
  roles: ['medic'],
  intro: '',
})

interface RequestDetailProps {
  request: AccountRequest
  onApproved: (user: AdminUser) => void
  onClose: () => void
  onDirtyChange: (dirty: boolean) => void
  onHeaderActions: (node: ReactNode | null) => void
}

export function RequestDetail({ request, onApproved, onClose, onDirtyChange, onHeaderActions }: RequestDetailProps) {
  const isSupport = request.request_type === 'support'
  const canApprove = request.status === 'pending' && !isSupport

  const { clinics } = useAdminLists()
  const { values, set, bind, dirty } = useEntityForm<RequestForm>(seedForm(request))
  const { busy, error, run } = useRunAction()
  const [approved, setApproved] = useState<{ userId: string; email: string } | null>(null)
  const emailSent = useRef(false)
  const removal = useConfirmAction<AccountRequest>({
    title: () => (isSupport ? 'Dismiss this request?' : 'Delete this request?'),
    subtitle: 'Permanent.',
    confirmLabel: isSupport ? 'Dismiss' : 'Delete',
    run: r => deleteAccountRequest(r.id),
    onDone: () => {
      invalidate('requests')
      onClose()
    },
  })

  useEffect(() => { onDirtyChange(canApprove && (dirty || approved !== null)) }, [canApprove, dirty, approved, onDirtyChange])

  const uicOwner = values.uic.length === 6 ? clinics.find(c => c.uics.includes(values.uic.toUpperCase())) ?? null : null

  const homeId = values.clinicId || uicOwner?.id || ''
  const ready = canApprove && isValidEmail(values.email)
    && !!values.firstName.trim() && !!values.lastName.trim()
    && isUicValid(values.uic, true) && values.roles.length > 0

  const approve = async (): Promise<ServiceResult> => {
    const roles = values.roles.filter(isAssignableRole)

    let account = approved
    if (!account) {
      const email = values.email.trim().toLowerCase()
      if (email !== (request.email || '').toLowerCase()) {
        const updated = await updateAccountRequestEmail(request.id, email)
        if (!updated.success) return updated
      }
      const result = await approveAccountRequest(request.id)
      if (!result.success) return result
      account = { userId: result.userId, email: result.email }
      setApproved(account)
    }

    const { userId, email } = account
    const steps: SaveStep[] = [
      {
        label: 'profile',
        run: () => updateUserProfile(userId, {
          firstName: values.firstName,
          lastName: values.lastName,
          middleInitial: values.middleInitial,
          credential: values.credential,
          component: values.component,
          rank: values.rank,
          uic: values.uic,
        }),
      },
      { label: 'roles', run: () => setUserRoles(userId, roles) },
    ]
    if (homeId) steps.push({ label: 'cluster', run: () => setUserClinic(userId, homeId) })
    if (email && !emailSent.current) {
      steps.push({
        label: 'approval email',
        run: async () => {
          const sent = await sendApprovalEmail(
            email,
            isMilEmail(email) ? undefined : { text: values.intro, rank: values.rank, lastName: values.lastName },
          )
          emailSent.current = sent.success
          return sent
        },
      })
    }
    const failure = await runSaveSteps(steps)
    invalidate('requests', 'users')
    if (failure) return fail(`The account exists. ${failure} Tap Approve to try again.`)
    onApproved(newAdminUser({
      id: userId,
      email,
      first_name: values.firstName.trim(),
      last_name: values.lastName.trim(),
      middle_initial: values.middleInitial || null,
      credential: values.credential || null,
      component: values.component || null,
      rank: values.rank || null,
      uic: values.uic,
      roles,
      clinic_id: homeId || null,
    }))
    return succeed()
  }

  const approveRef = useRef(() => {})
  approveRef.current = () => void run(approve)

  const { request: requestRemoval } = removal
  useEffect(() => {
    const items: ContextMenuItem[] = []
    if (request.email) {
      const salutation = (isSupport ? [request.first_name, request.last_name] : [request.rank, request.last_name]).filter(Boolean).join(' ')
      items.push({
        key: 'email',
        label: 'Email',
        icon: Mail,
        href: buildMailtoHref({ to: request.email, subject: '[inquiry] -  Medical Operations Web Application', body: `${salutation},\n\n` }),
      })
    }
    if (!approved) {
      items.push({ key: 'remove', label: isSupport ? 'Dismiss' : 'Delete', icon: Trash2, destructive: true, onAction: () => requestRemoval(request) })
    }
    onHeaderActions(
      <HeaderPill multi={ready && items.length > 0}>
        {ready && <PillButton icon={Check} accent="success" label="Approve" busy={busy} onClick={() => approveRef.current()} />}
        {items.length > 0 && <OverlayHeaderMenu items={items} />}
      </HeaderPill>,
    )
    return () => onHeaderActions(null)
  }, [request, isSupport, ready, approved, busy, requestRemoval, onHeaderActions])

  return (
    <div>
      {error && <div className={`${INSET} pb-3`}><ErrorDisplay message={error} /></div>}

      {!canApprove && (
        <div className={`${INSET} py-3 space-y-2`}>
          {request.notes && <p className="text-[10pt] text-primary whitespace-pre-wrap">{request.notes}</p>}
          <p className="text-[10pt] text-tertiary">Submitted: {new Date(request.requested_at).toLocaleString()}</p>
        </div>
      )}

      {canApprove && (
        <div className={busy ? 'opacity-50 pointer-events-none' : undefined}>
          <div className={`${INSET} py-3 border-b border-primary/6`}>
            <CardLabel label="Justification">
              <p className={`text-[10pt] whitespace-pre-wrap ${request.notes ? 'text-primary' : 'text-tertiary italic'}`}>
                {request.notes || 'No justification provided'}
              </p>
            </CardLabel>
          </div>
          <UserIdentityFields values={values} onChange={(key, value) => set(key, value)} uicRequired />
          <FieldRow label="Email" hint={values.email && !isValidEmail(values.email) ? 'Enter a valid email address.' : undefined}>
            <TextInput
              bare
              inputClassName={FIELD_TEXT}
              ariaLabel="Email"
              value={approved?.email ?? values.email}
              onChange={bind('email')}
              placeholder="Required"
              type="email"
              required
              disabled={approved !== null}
            />
          </FieldRow>
          <RolePicker roles={values.roles} onChange={bind('roles')} />
          <FieldRow label="Cluster">
            <ClinicPickerInput value={homeId} onChange={bind('clinicId')} allClinics={clinics} />
          </FieldRow>
          {!isMilEmail(values.email) && (
            <TextArea
              value={values.intro}
              onChange={bind('intro')}
              placeholder={`Custom intro (optional), sent as "${[values.rank, values.lastName].filter(Boolean).join(' ') || 'Rank Last'}, …"`}
              maxLength={1000}
              autoGrow
            />
          )}
        </div>
      )}

      {removal.dialog}
    </div>
  )
}
