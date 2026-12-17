
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { KeyRound, LogOut, Mail, MessageSquare, Pencil, Trash2, Check } from 'lucide-react'
import { deleteUser, forceLogoutUser } from '../../lib/adminService'
import type { AdminUser } from '../../lib/adminService'
import { adminUserName } from '../../lib/adminModel'
import { buildMailtoHref } from '../../lib/mailto'
import { invalidate } from '../../stores/useInvalidationStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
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

interface UseUserActionsArgs {
  onOpenConversation?: (userId: string) => void
  onDeleted?: (userId: string) => void
}

interface BuildOpts {
  onOpen?: (user: AdminUser) => void
}

export function useUserActions({ onOpenConversation, onDeleted }: UseUserActionsArgs) {
  const currentUserId = useAuthStore(s => s.user?.id ?? null)
  const { request: requestDelete, dialog: deleteDialog } = useConfirmAction<AdminUser>({
    title: u => `Delete ${adminUserName(u)}?`,
    subtitle: 'Permanent. All data removed.',
    confirmLabel: 'Delete',
    run: u => deleteUser(u.id),
    onDone: u => {
      invalidate('users', 'clinics', 'requests')
      onDeleted?.(u.id)
    },
  })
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
    const name = adminUserName(resetPwUser)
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
    const name = adminUserName(target)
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
    if (opts.onOpen) items.push({ key: 'open', label: 'Open', icon: Pencil, onAction: () => opts.onOpen!(user) })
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
    items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => requestDelete(user) })
    return items
  }, [currentUserId, messagesCtx, onOpenConversation, openResetPassword, forceLogoutProcessing, requestDelete])

  const overlays: ReactNode = (
    <>
      {deleteDialog}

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
                  title={`Reset password for ${adminUserName(resetPwUser)}?`}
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
        title={`Force logout ${adminUserName(forceLogoutTarget)}?`}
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
        subtitle={`${adminUserName(vaultMissingUser)} hasn't signed in yet, so no message vault exists. They need to sign in once before they can receive system messages.`}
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
