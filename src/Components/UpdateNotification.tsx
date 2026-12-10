import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useServiceWorker } from '../Hooks/useServiceWorker'
import { bootUpdateSettled, getState } from '../lib/swService'
import { isBootHeld, releaseBoot } from '../lib/bootGate'
import { ConfirmDialog } from './primitives/ConfirmDialog'
import { Z } from './primitives/BaseOverlay'

export default function UpdateNotification() {
  const { updateAvailable, newVersion, dismissed, skipWaiting, dismissUpdate, isUpdating } = useServiceWorker()
  const [bootHold, setBootHold] = useState(() => isBootHeld('update'))

  useEffect(() => {
    if (!bootHold) return
    let alive = true
    void bootUpdateSettled.then(() => {
      if (!alive) return
      const sw = getState()
      if (sw.updateAvailable && !sw.dismissed) return
      releaseBoot('update')
      setBootHold(false)
    })
    return () => { alive = false }
  }, [bootHold])

  const clearBootHold = useCallback(() => {
    if (!isBootHeld('update')) return
    releaseBoot('update')
    setBootHold(false)
  }, [])

  const handleUpdate = useCallback(() => {
    void skipWaiting()
  }, [skipWaiting])

  const handleDismiss = useCallback(() => {
    dismissUpdate()
    clearBootHold()
  }, [dismissUpdate, clearBootHold])

  const visible = updateAvailable && !dismissed

  return (
    <ConfirmDialog
      visible={visible}
      variant="primary"
      icon={Download}
      title="Update available"
      subtitle={newVersion ? `Version ${newVersion} is ready to install.` : 'A new version is ready to install.'}
      confirmLabel="Update"
      cancelLabel="Later"
      processing={isUpdating}
      processingLabel="Installing…"
      onConfirm={handleUpdate}
      onCancel={handleDismiss}
      zIndex={bootHold ? Z.BOOT : Z.UPDATE}
    />
  )
}
