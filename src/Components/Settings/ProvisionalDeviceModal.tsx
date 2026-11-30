/**
 * ProvisionalDeviceModal — the install surface for browser tabs.
 *
 * Appears when deviceRole === 'provisional' (browser tab, not an installed PWA).
 * Replaces the standalone InstallPrompt. History lives in the Vault regardless of
 * device, so this only pitches install, conditionally rendering —
 *   • desktop / Android (beforeinstallprompt captured) → one-tap Install button
 *   • iOS                                              → Add-to-Home-Screen hint
 *   • neither                                          → generic PWA-install copy
 * Dismissible once per session (sessionStorage).
 */

import { useState, useCallback, useEffect } from 'react'
import { Download, Share } from 'lucide-react'
import { useAuthStore } from '../../stores/useAuthStore'
import { useInstallCapability } from '../../Hooks/useInstallPrompt'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'

const DISMISS_KEY = '_provisional_modal_dismissed'

export function ProvisionalDeviceModal() {
  const deviceRole = useAuthStore(s => s.deviceRole)
  const { isIOS, canInstall, install, isInstalling } = useInstallCapability()

  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
  })

  const dismiss = useCallback(() => {
    setDismissed(true)
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* ignore */ }
  }, [])

  const isOpen = deviceRole === 'provisional' && !dismissed

  const handleInstall = useCallback(async () => {
    await install()
    dismiss()
  }, [install, dismiss])

  return (
    <ConfirmDialog
      visible={isOpen}
      title="Install the App"
      variant="primary"
      icon={Download}
      notifyOnly={!canInstall}
      confirmLabel="Install"
      cancelLabel={canInstall ? 'Not now' : 'Got it'}
      processing={isInstalling}
      onConfirm={handleInstall}
      onCancel={dismiss}
    >
      {canInstall ? (
        <p className="text-[10pt] text-tertiary text-center leading-relaxed">
          Install the app for persistent, real-time messaging on this device.
        </p>
      ) : isIOS ? (
        <p className="text-[10pt] text-tertiary text-center leading-relaxed">
          For persistent, real-time messaging, install the app: tap{' '}
          <Share className="inline h-3.5 w-3.5 text-themeblue2 -mt-0.5" /> in your browser
          toolbar, then <span className="font-medium text-primary">Add to Home Screen</span>.
        </p>
      ) : (
        <p className="text-[10pt] text-tertiary text-center leading-relaxed">
          For persistent, real-time messaging, install the app as a PWA (Add to Home Screen).
        </p>
      )}
    </ConfirmDialog>
  )
}
