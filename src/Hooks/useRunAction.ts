import { useCallback, useRef, useState } from 'react'
import { getErrorMessage } from '../Utilities/errorUtils'
import type { ServiceResult } from '../lib/result'

export function useRunAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  const run = useCallback(async (action: () => Promise<ServiceResult>): Promise<boolean> => {
    if (inFlight.current) return false
    inFlight.current = true
    setBusy(true)
    setError(null)
    let failure: string | null = null
    try {
      const result = await action()
      if (!result.success) failure = result.error || 'The action failed.'
    } catch (e) {
      failure = getErrorMessage(e, 'The action failed.')
    }
    inFlight.current = false
    setBusy(false)
    setError(failure)
    return failure === null
  }, [])

  return { busy, error, setError, run }
}
