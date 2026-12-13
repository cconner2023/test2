import { useEffect, useRef, useState, useCallback } from 'react'
import { rankForComponent } from '../../Utilities/rank'
import { type SupervisorAssignableRole } from '../../Utilities/roles'
import type { Component } from '../../Data/User'
import { Check } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import type { StackScreen, StackNav } from '@/Components/stackNav'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { PickerInput, TextInput } from '@/Components/primitives/FormInputs'
import { ToggleSwitch } from '@/Components/Settings/ToggleSwitch'
import { UicPinInput } from '@/Components/DomainInputs'
import {
  findUserByEmail,
  addClinicMember,
  createClinicUser,
} from '../../lib/supervisorService'
import { invalidate } from '../../stores/useInvalidationStore'
import { useAuthStore } from '../../stores/useAuthStore'

type Role = SupervisorAssignableRole

const ROLE_LABELS: Record<string, string> = { supervisor: 'Supervisor', provider: 'Provider' }

interface AddMemberPopoverProps {
  isOpen: boolean
  surface?: 'overlay' | 'pane'
  clinicId: string | null
  onClose: () => void
  onAdded: () => void
}

export function AddMemberPopover({
  isOpen,
  surface = 'overlay',
  clinicId,
  onClose,
  onAdded,
}: AddMemberPopoverProps) {
  const profile = useAuthStore((s) => s.profile)

  const [email, setEmail] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [credential, setCredential] = useState('')
  const [component, setComponent] = useState('')
  const [rank, setRank] = useState('')
  const [uic, setUic] = useState('')
  const [tempPassword, setTempPassword] = useState('')
  const [roles, setRoles] = useState<Role[]>(['medic'])

  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const navRef = useRef<StackNav | null>(null)

  const showFeedback = useCallback((type: 'error' | 'success', message: string) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    setFeedback({ type, message })
    feedbackTimer.current = setTimeout(() => setFeedback(null), 4_000)
  }, [])

  const reset = useCallback(() => {
    setEmail('')
    setFirstName('')
    setLastName('')
    setMiddleInitial('')
    setCredential('')
    setComponent('')
    setRank('')
    setUic('')
    setTempPassword('')
    setRoles(['medic'])
    setFeedback(null)
  }, [])

  useEffect(() => {
    if (isOpen) reset()
  }, [isOpen, reset])

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => emailRef.current?.focus())
    }
  }, [isOpen])

  const handleClose = useCallback(() => {
    reset()
    onClose()
  }, [reset, onClose])


  const handleLookup = useCallback(async () => {
    if (!email.trim() || !clinicId) return
    setFeedback(null)
    setLookupLoading(true)
    const result = await findUserByEmail(email.trim())
    if (!result.success) {
      setLookupLoading(false)
      showFeedback('error', result.error)
      return
    }
    if (result.found) {
      const r = await addClinicMember(clinicId, result.user_id!)
      setLookupLoading(false)
      if (!r.success) {
        showFeedback('error', r.error)
        return
      }
      invalidate('users', 'clinics')
      onAdded()
      handleClose()
    } else {
      setLookupLoading(false)
      if (profile?.component) setComponent(profile.component)
      navRef.current?.push('create')
    }
  }, [email, clinicId, profile?.component, showFeedback, onAdded, handleClose])

  const handleComponentChange = useCallback((val: string) => {
    setComponent(val)
    if (val && rank) {
      import('../../Data/User').then(({ ranksByComponent }) => {
        setRank(prev => rankForComponent(ranksByComponent[val as Component], prev))
      })
    }
  }, [rank])

  const handleCreate = useCallback(async () => {
    if (!firstName.trim() || !lastName.trim()) {
      showFeedback('error', 'First and last name required')
      return
    }
    if (tempPassword.length < 12) {
      showFeedback('error', 'Password must be at least 12 characters')
      return
    }
    if (!clinicId) return
    setSubmitting(true)
    const result = await createClinicUser({
      clinicId,
      email: email.trim(),
      tempPassword,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      middleInitial: middleInitial || undefined,
      credential: credential || undefined,
      component: component || undefined,
      rank: rank || undefined,
      uic: uic || undefined,
      roles,
    })
    setSubmitting(false)
    if (result.success) {
      invalidate('users', 'clinics')
      onAdded()
      handleClose()
    } else {
      showFeedback('error', result.error)
    }
  }, [
    clinicId, email, tempPassword, firstName, lastName, middleInitial,
    credential, component, rank, uic, roles, showFeedback, onAdded, handleClose,
  ])

  const screens: Record<string, StackScreen> = {
    lookup: {
      title: 'Add member',
      rightFooter: (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Add"
            variant={lookupLoading || !email.trim() ? 'disabled' : 'confirm'}
            onClick={handleLookup}
          />
        </FooterPill>
      ),
      render: () => (
        <div>
          <div className="flex items-center gap-3 border-b border-primary/6 py-3">
            <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-24 shrink-0">Email</span>
            <TextInput
              bare
              inputRef={emailRef}
              type="email"
              value={email}
              onChange={setEmail}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && email.trim() && !lookupLoading) handleLookup()
              }}
              placeholder="member@example.com"
              inputClassName="flex-1 bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-base md:text-sm min-w-0"
            />
          </div>
          {feedback?.type === 'error' && (
            <div className="py-2">
              <ErrorPill>{feedback.message}</ErrorPill>
            </div>
          )}
          <p className="text-[9pt] text-tertiary text-center py-2">
            If no account exists for this email, you'll be prompted to create one.
          </p>
        </div>
      ),
    },
    create: {
      title: 'New user',
      onBack: (nav) => { setFeedback(null); nav.pop() },
      rightFooter: (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Create & add"
            variant={
              submitting || !firstName.trim() || !lastName.trim() || tempPassword.length < 12
                ? 'disabled'
                : 'success'
            }
            onClick={handleCreate}
          />
        </FooterPill>
      ),
      render: () => (
        <div>
          <div className="flex items-center gap-3 border-b border-primary/6 py-3">
            <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-24 shrink-0">Email</span>
            <TextInput
              bare
              type="email"
              value={email}
              onChange={() => {}}
              disabled
              inputClassName="flex-1 bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-base md:text-sm min-w-0 disabled:opacity-70"
            />
          </div>
          {feedback?.type === 'error' && (
            <div className="py-2">
              <ErrorPill>{feedback.message}</ErrorPill>
            </div>
          )}
          <CreateForm
            firstName={firstName} onFirstName={setFirstName}
            lastName={lastName} onLastName={setLastName}
            middleInitial={middleInitial} onMiddleInitial={(v) => setMiddleInitial(v.toUpperCase().slice(0, 1))}
            credential={credential} onCredential={setCredential}
            component={component} onComponent={handleComponentChange}
            rank={rank} onRank={setRank}
            uic={uic} onUic={(v) => setUic(v.toUpperCase())}
            tempPassword={tempPassword} onTempPassword={setTempPassword}
            roles={roles} onRoles={setRoles}
          />
        </div>
      ),
    },
  }

  const loading = lookupLoading || submitting

  if (surface === 'pane') {
    return (
      <PaneStack
        isOpen={isOpen}
        onClose={handleClose}
        initial={{ key: 'lookup' }}
        screens={screens}
        navRef={navRef}
        loading={loading}
      />
    )
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={handleClose}
      initial={{ key: 'lookup' }}
      screens={screens}
      navRef={navRef}
      maxWidth={360}
      previewMaxHeight="70dvh"
      loading={loading}
    />
  )
}


interface CreateFormProps {
  firstName: string; onFirstName: (v: string) => void
  lastName: string; onLastName: (v: string) => void
  middleInitial: string; onMiddleInitial: (v: string) => void
  credential: string; onCredential: (v: string) => void
  component: string; onComponent: (v: string) => void
  rank: string; onRank: (v: string) => void
  uic: string; onUic: (v: string) => void
  tempPassword: string; onTempPassword: (v: string) => void
  roles: Role[]; onRoles: (v: Role[]) => void
}

function CreateForm(props: CreateFormProps) {
  const [userData, setUserData] = useState<{
    credentials: string[]
    components: string[]
    ranksByComponent: Record<string, readonly string[]>
  } | null>(null)

  useEffect(() => {
    import('../../Data/User').then((mod) => {
      setUserData({
        credentials: mod.credentials,
        components: mod.components,
        ranksByComponent: mod.ranksByComponent,
      })
    })
  }, [])

  const componentRanks = props.component && userData
    ? userData.ranksByComponent[props.component] ?? []
    : []

  if (!userData) return null

  const labelCx = 'text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-24 shrink-0'
  const inputCx = 'flex-1 bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-base md:text-sm min-w-0'

  return (
    <div>
      <p className="text-[9pt] text-tertiary text-center py-2 border-b border-primary/6">
        No account found — fill out the form to create one
      </p>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>Password</span>
        <TextInput
          bare
          type="password"
          value={props.tempPassword}
          onChange={props.onTempPassword}
          placeholder="min 12 chars"
          inputClassName={inputCx}
        />
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>First *</span>
        <TextInput
          bare
          value={props.firstName}
          onChange={props.onFirstName}
          placeholder="First name"
          inputClassName={inputCx}
        />
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>Last *</span>
        <TextInput
          bare
          value={props.lastName}
          onChange={props.onLastName}
          placeholder="Last name"
          inputClassName={inputCx}
        />
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>MI</span>
        <TextInput
          bare
          value={props.middleInitial}
          onChange={props.onMiddleInitial}
          placeholder="—"
          maxLength={1}
          inputClassName={inputCx}
        />
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>Credential</span>
        <div className="flex-1 min-w-0">
          <PickerInput
            value={props.credential}
            onChange={props.onCredential}
            options={userData.credentials}
            placeholder="Credential"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>Component</span>
        <div className="flex-1 min-w-0">
          <PickerInput
            value={props.component}
            onChange={props.onComponent}
            options={userData.components}
            placeholder="Component"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>Rank</span>
        <div className="flex-1 min-w-0">
          <PickerInput
            value={props.rank}
            onChange={props.onRank}
            options={componentRanks}
            placeholder={props.component ? 'Rank' : 'Select component first'}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 border-b border-primary/6 py-3">
        <span className={labelCx}>UIC</span>
        <div className="flex-1 min-w-0">
          <UicPinInput value={props.uic} onChange={props.onUic} spread />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 py-3">
        <span className={labelCx}>Roles</span>
        <div className="flex items-center gap-3">
          {(['supervisor', 'provider'] as const).map((role) => {
            const has = props.roles.includes(role)
            return (
              <button
                key={role}
                type="button"
                role="switch"
                aria-checked={has}
                onClick={() => props.onRoles(
                  has ? props.roles.filter((r) => r !== role) : [...props.roles, role],
                )}
                className="flex items-center gap-1.5 active:scale-95 transition-transform"
              >
                <span className="text-[10pt] text-primary">{ROLE_LABELS[role]}</span>
                <ToggleSwitch checked={has} />
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
