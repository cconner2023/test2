import { useCallback, useEffect, useRef } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import type { StackScreen, StackNav } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { INSET } from '@/Components/primitives/rowDensity'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { TextInput } from '@/Components/primitives/FormInputs'
import { FieldLabel } from '@/Components/primitives/FieldCell'
import { ResetPasswordForm } from '../Admin/ResetPasswordForm'
import { UserIdentityFields, isUicValid, type UserIdentity } from '../Admin/UserIdentityFields'
import { RoleToggles } from './RoleToggles'
import { validatePasswordComplexity } from '../../lib/constants'
import { isValidEmail } from '../../lib/adminService'
import { findUserByEmail, addClinicMember, createClinicUser } from '../../lib/supervisorService'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import { invalidate } from '../../stores/useInvalidationStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'
import type { SupervisorAssignableRole } from '../../Utilities/roles'

interface AddMemberPopoverProps {
  isOpen: boolean
  surface?: 'overlay' | 'pane'
  clinicId: string | null
  onClose: () => void
  onAdded: () => void
}

interface MemberForm extends Record<string, unknown>, UserIdentity {
  email: string
  password: string
  roles: SupervisorAssignableRole[]
}

interface FoundMember {
  userId: string
  name: string
  moves: boolean
}

const EMPTY_FORM: MemberForm = {
  email: '',
  password: '',
  firstName: '',
  lastName: '',
  middleInitial: '',
  credential: '',
  component: '',
  rank: '',
  uic: '',
  roles: ['medic'],
}

export function AddMemberPopover({
  isOpen,
  surface = 'overlay',
  clinicId,
  onClose,
  onAdded,
}: AddMemberPopoverProps) {
  const ownComponent = useAuthStore((s) => s.profile?.component)
  const { values, set, bind, reset } = useEntityForm<MemberForm>(EMPTY_FORM)
  const { busy, error, setError, run } = useRunAction()
  const emailRef = useRef<HTMLInputElement>(null)
  const navRef = useRef<StackNav | null>(null)

  useEffect(() => {
    if (!isOpen) return
    reset(EMPTY_FORM)
    setError(null)
    requestAnimationFrame(() => emailRef.current?.focus())
  }, [isOpen, reset, setError])

  const finish = useCallback(() => {
    invalidate('users', 'clinics')
    onAdded()
    onClose()
  }, [onAdded, onClose])

  const { request: requestAdd, dialog: addDialog } = useConfirmAction<FoundMember>({
    title: (m) => `Add ${m.name} to this cluster?`,
    subtitle: (m) => (m.moves ? 'This person leaves their current home cluster.' : undefined),
    confirmLabel: 'Add',
    variant: 'warning',
    run: async (m) => (clinicId ? addClinicMember(clinicId, m.userId) : fail('No cluster is selected.')),
    onDone: finish,
  })

  const emailOk = isValidEmail(values.email)
  const canCreate = !busy && emailOk
    && !!values.firstName.trim() && !!values.lastName.trim()
    && isUicValid(values.uic)
    && validatePasswordComplexity(values.password) === null

  const lookup = async (): Promise<ServiceResult> => {
    const result = await findUserByEmail(values.email.trim())
    if (!result.success) return result
    if (!result.found || !result.user_id) {
      if (!values.component && ownComponent) set('component', ownComponent)
      navRef.current?.push('create')
      return succeed()
    }
    if (result.clinic_id === clinicId) return fail('This person is already a member of this cluster.')
    requestAdd({
      userId: result.user_id,
      name: [result.rank, result.first_name, result.last_name].filter(Boolean).join(' ') || values.email.trim(),
      moves: !!result.clinic_id,
    })
    return succeed()
  }

  const create = async (): Promise<ServiceResult> => {
    if (!clinicId) return fail('No cluster is selected.')
    const result = await createClinicUser({
      clinicId,
      email: values.email.trim(),
      tempPassword: values.password,
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      middleInitial: values.middleInitial,
      credential: values.credential,
      component: values.component,
      rank: values.rank,
      uic: values.uic,
      roles: values.roles,
    })
    if (!result.success) return result
    if (values.uic && result.userId) {
      const placed = await addClinicMember(clinicId, result.userId)
      if (!placed.success) {
        return fail(`The account exists, but it is not in this cluster: ${placed.error} Go back and tap Next to add it.`)
      }
    }
    finish()
    return succeed()
  }

  const startLookup = () => { if (emailOk && !busy) void run(lookup) }

  const errorRow = error && <div className={`${INSET} py-2`}><ErrorDisplay message={error} /></div>

  const screens: Record<string, StackScreen> = {
    lookup: {
      title: 'Add member',
      flush: true,
      headerActions: emailOk && !busy ? (
        <PillButton icon={ChevronRight} iconSize={18} accent="success" onClick={startLookup} label="Next" />
      ) : undefined,
      render: () => (
        <>
          {errorRow}
          <TextInput
            inputRef={emailRef}
            type="email"
            inputMode="email"
            value={values.email}
            onChange={bind('email')}
            onKeyDown={(e) => { if (e.key === 'Enter') startLookup() }}
            placeholder="Email *"
            required
          />
          <p className={`text-[9pt] text-tertiary ${INSET} py-2`}>
            If the email has an account, you add that person. If not, you create one.
          </p>
          {addDialog}
        </>
      ),
    },
    create: {
      title: 'New member',
      flush: true,
      onBack: (nav) => { setError(null); nav.pop() },
      headerActions: canCreate ? (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={() => void run(create)} label="Create and add" />
      ) : undefined,
      render: () => (
        <>
          {errorRow}
          <p className={`text-[9pt] text-tertiary ${INSET} py-2 border-b border-primary/6`}>
            No account uses <span className="text-primary">{values.email.trim()}</span>. Create one.
          </p>
          <div className="border-b border-primary/6 pb-3">
            <ResetPasswordForm value={values.password} onChange={bind('password')} />
          </div>
          <UserIdentityFields values={values} onChange={(key, value) => set(key, value)} />
          <div className={`flex items-center justify-between gap-3 ${INSET} py-3`}>
            <FieldLabel className="w-24">Roles</FieldLabel>
            <RoleToggles roles={values.roles} onChange={bind('roles')} />
          </div>
        </>
      ),
    },
  }

  if (surface === 'pane') {
    return (
      <PaneStack
        isOpen={isOpen}
        onClose={onClose}
        initial={{ key: 'lookup' }}
        screens={screens}
        navRef={navRef}
        loading={busy}
      />
    )
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={onClose}
      initial={{ key: 'lookup' }}
      screens={screens}
      navRef={navRef}
      maxWidth={360}
      previewMaxHeight="70dvh"
      loading={busy}
    />
  )
}
