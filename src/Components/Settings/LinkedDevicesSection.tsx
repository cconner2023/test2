import { useState, useEffect, useCallback, useRef } from 'react'
import { Smartphone, Monitor, LogOut, Shield, QrCode, Trash2 } from 'lucide-react'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { PageSectionHeader, SectionCard } from '@/Components/primitives/Section'
import { CARD_EMPTY } from '@/Components/primitives/rowDensity'
import { SettingsRow } from './SettingsToggleRow'
import { RowMoreButton } from '@/Components/primitives/ListItemRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { useBarcodeScanner } from '../../Hooks/useBarcodeScanner'
import { useLinkerBroadcast } from '../../Hooks/useDeviceLink'
import { useAuth } from '../../Hooks/useAuth'
import { useAuthStore } from '../../stores/useAuthStore'
import { getLocalDeviceId } from '../../lib/signal/keyManager'
import { VAULT_DEVICE_ID } from '../../lib/signal/vaultDevice'
import { unregisterDevice, deleteKeyBundle, primaryLogoutAll } from '../../lib/signal/signalService'
import { fetchOwnDevicesWithRole, type DeviceWithRole } from '../../lib/signal/deviceService'
import { loadCachedDevices, saveCachedDevices } from '../../lib/signal/deviceCache'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { UI_TIMING } from '../../Utilities/constants'

export function LinkedDevicesSection({ className = '' }: { className?: string }) {
  const { user } = useAuth()
  const deviceRole = useAuthStore((s) => s.deviceRole)

  const [devices, setDevices] = useState<DeviceWithRole[]>(() =>
    user?.id ? loadCachedDevices(user.id) : []
  )
  const [localDeviceId, setLocalDeviceId] = useState<string | null>(null)
  const [loading, setLoading] = useState(() => !(user?.id && loadCachedDevices(user.id).length > 0))
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false)
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [deviceMenu, setDeviceMenu] = useState<{ rect: DOMRect; device: DeviceWithRole } | null>(null)
  const signOut = useAuthStore((s) => s.signOut)

  const [addPhase, setAddPhase] = useState<'idle' | 'scanning' | 'confirm' | 'sending'>('idle')
  const [pendingChannelId, setPendingChannelId] = useState<string | null>(null)
  const [pendingLinkeePub, setPendingLinkeePub] = useState<string | null>(null)
  const qrVideoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!status) return
    const t = setTimeout(() => setStatus(null), UI_TIMING.FEEDBACK_DURATION)
    return () => clearTimeout(t)
  }, [status])

  const loadDevices = useCallback(async () => {
    if (!user?.id) return
    setError(null)

    const [deviceIdResult, devicesResult] = await Promise.all([
      getLocalDeviceId(),
      fetchOwnDevicesWithRole(user.id),
    ])

    setLocalDeviceId(deviceIdResult)

    if (!devicesResult.ok) {
      setDevices((prev) => {
        if (prev.length === 0) setError(devicesResult.error)
        return prev
      })
      setLoading(false)
      return
    }

    const sorted = [...devicesResult.data].sort((a, b) => {
      const aIsCurrent = a.deviceId === deviceIdResult
      const bIsCurrent = b.deviceId === deviceIdResult
      if (aIsCurrent !== bIsCurrent) return aIsCurrent ? -1 : 1
      return new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
    })

    setDevices(sorted)
    saveCachedDevices(user.id, sorted)
    setLoading(false)
  }, [user?.id])

  useEffect(() => { loadDevices() }, [loadDevices])

  const {
    isScanning: qrIsScanning,
    error: qrScanError,
    result: qrScanResult,
    startScanning: qrStartScanning,
    stopScanning: qrStopScanning,
    clearResult: qrClearResult,
  } = useBarcodeScanner()

  const { broadcast, sending: linkSending, sent: linkSent, broadcastError } = useLinkerBroadcast()

  const handleRemove = useCallback(async (deviceId: string) => {
    if (!user?.id) return

    const [unreg, delKey] = await Promise.all([
      unregisterDevice(user.id, deviceId),
      deleteKeyBundle(user.id, deviceId),
    ])

    if (!unreg.ok) {
      setStatus({ type: 'error', message: unreg.error })
      return
    }
    if (!delKey.ok) {
      setStatus({ type: 'error', message: delKey.error })
      return
    }

    setDevices((prev) => prev.filter((d) => d.deviceId !== deviceId))
  }, [user?.id])

  const handleLogoutAll = useCallback(async () => {
    setConfirmLogoutAll(false)

    const result = await primaryLogoutAll()
    if (!result.ok) {
      setStatus({ type: 'error', message: result.error })
      return
    }

    loadDevices()
  }, [loadDevices])

  useEffect(() => {
    if (!qrScanResult || addPhase !== 'scanning') return
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    let channel: string | null = null
    let linkeePub: string | null = null
    try {
      const parsed = JSON.parse(qrScanResult.trim()) as { c?: unknown; k?: unknown }
      if (typeof parsed.c === 'string') channel = parsed.c
      if (typeof parsed.k === 'string') linkeePub = parsed.k
    } catch { }
    if (channel && uuidPattern.test(channel)) {
      setPendingChannelId(channel)
      setPendingLinkeePub(linkeePub)
      setAddPhase('confirm')
    } else {
      setStatus({ type: 'error', message: 'Invalid QR code' })
      setAddPhase('idle')
      qrClearResult()
    }
  }, [qrScanResult, addPhase, qrClearResult])

  useEffect(() => {
    if (linkSent) {
      setStatus({ type: 'success', message: 'Device linked successfully' })
      setAddPhase('idle')
      setPendingChannelId(null)
      setPendingLinkeePub(null)
      qrClearResult()
    }
  }, [linkSent, qrClearResult])

  useEffect(() => {
    if (broadcastError) {
      setStatus({ type: 'error', message: broadcastError })
      setAddPhase('idle')
      setPendingChannelId(null)
      setPendingLinkeePub(null)
      qrClearResult()
    }
  }, [broadcastError, qrClearResult])

  const activityInfo = (lastActiveAt: string) => {
    const diffMs = Date.now() - new Date(lastActiveAt).getTime()
    const hours = diffMs / (1000 * 60 * 60)
    const days = hours / 24

    if (hours < 24) return { color: 'bg-themegreen', label: formatRelative(diffMs) }
    if (days < 7) return { color: 'bg-themeyellow', label: formatRelative(diffMs) }
    return { color: 'bg-tertiary/30', label: formatRelative(diffMs) }
  }

  const isPrimary = deviceRole === 'primary'
  const otherDevicesExist = devices.some((d) => d.deviceId !== localDeviceId)

  const startScan = () => {
    setAddPhase('scanning')
    requestAnimationFrame(() => {
      if (qrVideoRef.current) qrStartScanning(qrVideoRef.current)
    })
  }

  const deviceList = () => {
    if (loading && devices.length === 0) {
      return <SectionCard><SkeletonRows count={3} /></SectionCard>
    }
    if (devices.length === 0) {
      return (
        <SectionCard>
          <p className={`${CARD_EMPTY} px-4 py-5 text-center`}>No devices registered</p>
        </SectionCard>
      )
    }
    return (
      <div className="relative">
        <SectionCard>
          {devices.map((device, idx) => {
            const isCurrent = device.deviceId === localDeviceId
            const isVault = device.deviceId === VAULT_DEVICE_ID
            const activity = activityInfo(device.lastActiveAt)
            const shortId = device.deviceId.slice(0, 8)

            return (
              <div key={device.deviceId} data-list-row>
              <SettingsRow
                icon={isVault ? Shield
                  : /Mac|Windows|Linux/i.test(device.deviceLabel || '') ? Monitor
                  : Smartphone}
                tone="neutral"
                on={!isVault}
                label={device.deviceLabel || 'Unknown'}
                disabled={isVault}
                divided={idx > 0}
                trailing={isVault ? undefined : (
                  <RowMoreButton onMore={(rect) => setDeviceMenu({ rect, device })} />
                )}
                subtitle={
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${activity.color}`} />
                    <span>{activity.label}</span>
                    {isCurrent && (<>
                      <span>&middot;</span>
                      <span className="font-medium text-themeblue2">This device</span>
                    </>)}
                    {isVault && (<><span>&middot;</span><span>Vault</span></>)}
                    <span>&middot;</span>
                    <span className="font-mono">{shortId}</span>
                  </span>
                }
              />
              </div>
            )
          })}
        </SectionCard>
        {isPrimary && otherDevicesExist && (
          <ActionPill shadow="sm" placement="overlay">
            <ActionButton
              icon={LogOut}
              label="Sign out all other sessions"
              variant="danger"
              onClick={() => setConfirmLogoutAll(true)}
            />
          </ActionPill>
        )}
      </div>
    )
  }

  return (
    <>
      <section className={className}>
        <PageSectionHeader>Linked Devices</PageSectionHeader>

        {error && devices.length === 0 ? (
          <ErrorDisplay type="error" message={error} />
        ) : (
          <div className="space-y-3">
            {addPhase === 'scanning' && (
              <SectionCard>
                <div className="px-4 py-3 space-y-2">
                  <p className="text-[10pt] text-tertiary">
                    Scan the QR code shown on the new device's login screen.
                  </p>
                  <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black/5 border border-tertiary/10">
                    <video
                      ref={qrVideoRef}
                      className="absolute inset-0 w-full h-full object-cover"
                      playsInline
                      muted
                    />
                    {!qrIsScanning && !qrScanError && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <p className="text-[10pt] text-tertiary">Starting camera…</p>
                      </div>
                    )}
                  </div>
                  {qrScanError && (
                    <p className="text-[10pt] text-themeredred">{qrScanError}</p>
                  )}
                  <button
                    onClick={() => { qrStopScanning(); setAddPhase('idle'); qrClearResult() }}
                    className="w-full py-2 text-[10pt] text-tertiary active:opacity-70 transition-opacity"
                  >
                    Cancel
                  </button>
                </div>
              </SectionCard>
            )}

            {status && <ErrorDisplay type={status.type} message={status.message} />}

            {addPhase === 'idle' && (
              <SectionCard>
                <SettingsRow
                  icon={QrCode}
                  label="Link a device"
                  subtitle="Scan a QR code shown on another device's login screen"
                  onClick={startScan}
                  onBg="bg-themeblue2/10"
                />
              </SectionCard>
            )}

            {deviceList()}
          </div>
        )}
      </section>

      <AnchoredMenu
        isOpen={!!deviceMenu}
        anchorRect={deviceMenu?.rect ?? null}
        layout="list"
        align="right"
        items={deviceMenu ? (
          deviceMenu.device.deviceId === localDeviceId
            ? [{ key: 'signout', label: 'Sign out this device', icon: LogOut, destructive: true, onAction: () => setConfirmSignOut(true) }]
            : [{ key: 'remove', label: 'Remove device', icon: Trash2, destructive: true, onAction: () => setPendingRemoveId(deviceMenu.device.deviceId) }]
        ) : []}
        onClose={() => setDeviceMenu(null)}
      />

      <ConfirmDialog
        visible={confirmLogoutAll}
        title="Sign out all other sessions?"
        confirmLabel="Sign Out All"
        variant="danger"
        onConfirm={handleLogoutAll}
        onCancel={() => setConfirmLogoutAll(false)}
      />

      <ConfirmDialog
        visible={(addPhase === 'confirm' || addPhase === 'sending') && !!pendingChannelId}
        title="Link this device?"
        subtitle={pendingChannelId ? `Device code: ${pendingChannelId.slice(0, 8).toUpperCase()}` : undefined}
        confirmLabel="Link Device"
        variant="primary"
        processing={linkSending}
        onConfirm={async () => {
          if (!pendingChannelId) return
          setAddPhase('sending')
          await broadcast(pendingChannelId, pendingLinkeePub ?? undefined)
        }}
        onCancel={() => { setAddPhase('idle'); setPendingChannelId(null); setPendingLinkeePub(null); qrClearResult() }}
      />

      <ConfirmDialog
        visible={!!pendingRemoveId}
        title={`Remove "${devices.find(d => d.deviceId === pendingRemoveId)?.deviceLabel || 'this device'}"?`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={async () => {
          if (pendingRemoveId) {
            const id = pendingRemoveId
            setPendingRemoveId(null)
            await handleRemove(id)
          }
        }}
        onCancel={() => setPendingRemoveId(null)}
      />

      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out and remove this device?"
        confirmLabel="Sign Out"
        variant="danger"
        onConfirm={async () => {
          setConfirmSignOut(false)
          if (localDeviceId) await handleRemove(localDeviceId)
          await signOut()
        }}
        onCancel={() => setConfirmSignOut(false)}
      />
    </>
  )
}

function formatRelative(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return `${Math.floor(days / 30)}mo ago`
}
