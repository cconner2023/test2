import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useHeldWhileOpen } from './useHeldWhileOpen'
import { getErrorMessage } from '../Utilities/errorUtils'
import { UI_TIMING } from '../Utilities/constants'
import type { ServiceResult } from '../lib/result'

interface ConfirmActionConfig<T> {
  title: (target: T) => string
  subtitle?: string | ((target: T) => string | undefined)
  confirmLabel: string
  variant?: 'danger' | 'warning'
  run: (target: T) => Promise<ServiceResult>
  onDone?: (target: T) => void
}

export function useConfirmAction<T>(config: ConfirmActionConfig<T>): { request: (target: T) => void; dialog: ReactNode } {
  const [target, setTarget] = useState<T | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const configRef = useRef(config)
  configRef.current = config

  const request = useCallback((next: T) => setTarget(() => next), [])
  const cancel = useCallback(() => { if (!inFlight.current) setTarget(null) }, [])
  const clearError = useCallback(() => setError(null), [])

  const confirm = useCallback(async () => {
    if (target === null || inFlight.current) return
    inFlight.current = true
    setProcessing(true)
    let failure: string | null = null
    try {
      const result = await configRef.current.run(target)
      if (!result.success) failure = result.error || 'The action failed.'
    } catch (e) {
      failure = getErrorMessage(e, 'The action failed.')
    }
    inFlight.current = false
    setProcessing(false)
    setTarget(null)
    if (failure) setError(failure)
    else configRef.current.onDone?.(target)
  }, [target])

  const shown = useHeldWhileOpen(target !== null, target)
  const shownError = useHeldWhileOpen(error !== null, error)

  const subtitle = typeof config.subtitle === 'function'
    ? (shown !== null ? config.subtitle(shown) : undefined)
    : config.subtitle

  const dialog = (
    <>
      <ConfirmDialog
        visible={target !== null}
        title={shown !== null ? config.title(shown) : ''}
        subtitle={subtitle}
        confirmLabel={config.confirmLabel}
        variant={config.variant ?? 'danger'}
        processing={processing}
        onConfirm={() => void confirm()}
        onCancel={cancel}
      />
      <ConfirmDialog
        visible={error !== null}
        title={shownError ?? ''}
        variant="danger"
        notifyOnly
        autoDismissMs={UI_TIMING.FEEDBACK_DURATION}
        onCancel={clearError}
      />
    </>
  )

  return { request, dialog }
}
