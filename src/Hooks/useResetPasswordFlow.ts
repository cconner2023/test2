import { useCallback, useMemo, useState } from 'react'
import { resetUserPassword } from '../lib/adminService'
import { validatePasswordComplexity } from '../lib/constants'
import type { ServiceResult } from '../lib/result'

export function useResetPasswordFlow(
  resetFn: (userId: string, newPassword: string) => Promise<ServiceResult> = resetUserPassword,
) {
  const [value, setValue] = useState('')
  const [processing, setProcessing] = useState(false)
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null)

  const complexityError = useMemo(() => validatePasswordComplexity(value), [value])
  const valid = complexityError === null

  const requestConfirm = useCallback((userId: string): boolean => {
    if (validatePasswordComplexity(value)) return false
    setConfirmingUserId(userId)
    return true
  }, [value])

  const cancelConfirm = useCallback(() => setConfirmingUserId(null), [])

  const submit = useCallback(async (): Promise<ServiceResult> => {
    if (!confirmingUserId) return { success: false, error: 'No pending reset request.' }
    setProcessing(true)
    const result = await resetFn(confirmingUserId, value)
    setProcessing(false)
    setConfirmingUserId(null)
    if (result.success) setValue('')
    return result
  }, [confirmingUserId, value, resetFn])

  const reset = useCallback(() => setValue(''), [])

  return useMemo(
    () => ({
      value,
      setValue,
      processing,
      confirmingUserId,
      complexityError,
      valid,
      requestConfirm,
      cancelConfirm,
      submit,
      reset,
    }),
    [value, processing, confirmingUserId, complexityError, valid, requestConfirm, cancelConfirm, submit, reset],
  )
}
