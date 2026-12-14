
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { KeyRound, LogOut, Mail, MessageSquare, Eye, Pencil, Trash2, Check } from 'lucide-react'
import { forceLogoutUser } from '../../lib/adminService'
import type { AdminUser } from '../../lib/adminService'
import { buildMailtoHref } from '../../lib/mailto'
import { useResetPasswordFlow } from '../../Hooks/useResetPasswordFlow'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { Z } from '@/Components/primitives/BaseOverlay'
import { INSET } from '@/Components/primitives/rowDensity'
import { ResetPasswordForm } from './ResetPasswordForm'
import { UI_TIMING } from '../../Utilities/constants'

const userName = (u: AdminUser | null): string =>
  u ? ([u.first_name, u.last_name].filter(Boolean).join(' ') || u.email || 'user') : 'user'

interface UseUserActionsArgs {
  currentUserId: string | null
  onOpenConversation?: (userId: string) => void
}

interface BuildOpts {
  onView?: (user: AdminUser) => void
  onEdit?: (user: AdminUser) => void
  onDelete?: (user: AdminUser) => void
}

export function useUserActions({ currentUserId, onOpenConversation }: UseUserActionsArgs) {
  const messagesCtx = useMessagesContext()
  const resetPw = useResetPasswordFlow()
  const [notify, setNotify] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [resetPwUser, setResetPwUser] = useState<AdminUser | null>(null)
  const [resetPwOpen, setResetPwOpen] = useState(false)
  const [resetPwError, setResetPwError] = useState<string | null>(null)
  const [vaultMissingUser, setVaultMissingUser] = useState<AdminUser | null>(null)
  const [forceLogoutTarget, setForceLogoutTarget] = useState<AdminUser | null>(null)
  const [forceLogoutProcessing, setForceLogoutProcessing] = useState(false)
  const forceLogoutInFlightRef = useRef(false)

  const openResetPassword = useCallback((user: AdminUser) => {
    setResetPwUser(user)
    setResetPwError(null)
    resetPw.reset()
    setResetPwOpen(true)
  }, [resetPw])

  const closeResetPassword = useCallback(() => {
    setResetPwOpen(false)
    setResetPwError(null)
    resetPw.cancelConfirm()
    resetPw.reset()
  }, [resetPw])

  const handleResetConfirm = useCallback(async () => {
    const result = await resetPw.submit()
    const name = userName(resetPwUser)
    if (result.success) {
      setResetPwOpen(false)
      setResetPwError(null)
      return
    }
    setResetPwError(result.error || `Failed to reset password for ${name}`)
  }, [resetPw, resetPwUser])

  const handleForceLogout = useCallback(async () => {
    const target = forceLogoutTarget
    if (!target || forceLogoutInFlightRef.current) return
    forceLogoutInFlightRef.current = true
    setForceLogoutTarget(null)
    setForceLogoutProcessing(true)
    const result = await forceLogoutUser(target.id)
    forceLogoutInFlightRef.current = false
    setForceLogoutProcessing(false)
    const name = userName(target)
    if (result.success) {
      setNotify({
        type: 'success',
        message: `Force logout ${name}: ${result.sessionsDeleted} session(s), ${result.devicesDeleted} device(s), ${result.bundlesDeleted} key bundle(s) cleared`,
      })
    } else {
      setNotify({ type: 'error', message: result.error || `Failed to force logout ${name}` })
    }
  }, [forceLogoutTarget])

  const buildItems = useCallback((user: AdminUser, opts: BuildOpts = {}): ContextMenuItem[] => {
    if (user.id === currentUserId) return []
    const items: ContextMenuItem[] = []
    if (opts.onView) items.push({ key: 'view', label: 'View', icon: Eye, onAction: () => opts.onView!(user) })
    if (opts.onEdit) items.push({ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => opts.onEdit!(user) })
    if (user.email) {
      items.push({
        key: 'email',
        label: 'Email user',
        icon: Mail,
        href: buildMailtoHref({ to: user.email, subject: '[inquiry] -  Medical Operations Web Application', body: `${[user.rank, user.last_name].filter(Boolean).join(' ')},\n\n` }),
      })
    }
    if (messagesCtx && onOpenConversation) {
      items.push({
        key: 'message',
        label: 'Message user',
        icon: MessageSquare,
        onAction: () => {
          if (!user.last_active_at) { setVaultMissingUser(user); return }
          onOpenConversation(user.id)
        },
      })
    }
    items.push({
      key: 'reset-pw',
      label: 'Reset password',
      icon: KeyRound,
      onAction: () => openResetPassword(user),
    })
    if (!forceLogoutProcessing) {
      items.push({
        key: 'force-logout',
        label: 'Force logout',
        icon: LogOut,
        onAction: () => { if (!forceLogoutInFlightRef.current) setForceLogoutTarget(user) },
      })
    }
    if (opts.onDelete) items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => opts.onDelete!(user) })
    return items
  }, [currentUserId, messagesCtx, onOpenConversation, openResetPassword, forceLogoutProcessing])

  const overlays: ReactNode = (
    <>
      <PaneStack
        isOpen={resetPwOpen && !!resetPwUser}
        onClose={closeResetPassword}
        initial={{ key: 'reset' }}
        width={340}
        loading={resetPw.processing}
        screens={{
          reset: {
            title: 'Reset password',
            flush: true,
            headerActions: resetPwUser && !resetPw.processing && resetPw.valid ? (
              <PillButton icon={Check} label="Reset password" accent="success" onClick={() => resetPw.requestConfirm(resetPwUser.id)} />
            ) : undefined,
            render: () => (
              <>
                <ResetPasswordForm value={resetPw.value} onChange={resetPw.setValue} />
                {resetPwError && (
                  <div className={`${INSET} pt-2`}>
                    <ErrorPill>{resetPwError}</ErrorPill>
                  </div>
                )}
                <ConfirmDialog
                  visible={!!resetPw.confirmingUserId}
                  title={`Reset password for ${userName(resetPwUser)}?`}
                  subtitle="The new password takes effect immediately. The user is not notified."
                  confirmLabel="Reset"
                  variant="danger"
                  processing={resetPw.processing}
                  onConfirm={handleResetConfirm}
                  onCancel={resetPw.cancelConfirm}
                  zIndex={Z.POPOVER + 30}
                />
              </>
            ),
          },
        }}
      />

      <ConfirmDialog
        visible={!!forceLogoutTarget}
        title={`Force logout ${userName(forceLogoutTarget)}?`}
        subtitle="Clears all sessions, device registrations, and Signal key bundles. The user must re-authenticate and re-register on every device."
        confirmLabel="Force Logout"
        variant="warning"
        processing={forceLogoutProcessing}
        onConfirm={handleForceLogout}
        onCancel={() => setForceLogoutTarget(null)}
      />

      <ConfirmDialog
        visible={!!vaultMissingUser}
        notifyOnly
        variant="warning"
        title="No vault yet"
        subtitle={`${userName(vaultMissingUser)} hasn't signed in yet, so no message vault exists. They need to sign in once before they can receive system messages.`}
        onCancel={() => setVaultMissingUser(null)}
      />

      <ConfirmDialog
        visible={!!notify}
        title={notify?.message ?? ''}
        variant={notify?.type === 'success' ? 'success' : 'danger'}
        notifyOnly
        autoDismissMs={UI_TIMING.FEEDBACK_DURATION}
        onCancel={() => setNotify(null)}
      />
    </>
  )

  return { buildItems, overlays }
}
