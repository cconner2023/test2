import { useState, useCallback } from 'react'
import { Bell, Code, Info, Volume2, CalendarClock } from 'lucide-react'
import { usePushNotifications } from '../../Hooks/usePushNotifications'
import { usePushStore } from '../../stores/usePushStore'
import { useUserProfile } from '../../Hooks/useUserProfile'
import { useAuth } from '../../Hooks/useAuth'
import { isMessageSoundsEnabled, setMessageSoundsEnabled } from '../../lib/soundService'
import { SettingsRow, SettingsToggleRow } from './SettingsToggleRow'
import { ToggleSwitch } from './ToggleSwitch'
import { PlayingCardsFan } from '../navIcons'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { SectionCard } from '@/Components/primitives/Section'
import { UI_TIMING } from '../../Utilities/constants'

const TRACKING_KINDS = [
  { key: 'checkin', label: 'New Casualty', subtitle: 'A casualty checks in' },
  { key: 'move', label: 'Casualty Moved', subtitle: 'A casualty moves to a new station' },
  { key: 'transit', label: 'Send Requested', subtitle: 'A station requests a casualty movement' },
]

export const NotificationSettingsPanel = () => {
  const { isSupported, isSubscribed, subscriptionInfo, loading, error: pushError, subscribe, unsubscribe } = usePushNotifications()
  const { profile, updateProfile, syncProfileField } = useUserProfile()
  const { isAuthenticated, isDevRole } = useAuth()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  const devAlerts = profile.notifyDevAlerts ?? false
  const calendarAssignments = profile.notifyCalendarAssignments ?? false
  const trackingBoard = profile.notifyTrackingBoard ?? false
  const trackingKinds = profile.notifyTrackingKinds ?? TRACKING_KINDS.map(k => k.key)
  const [soundsEnabled, setSoundsEnabled] = useState(isMessageSoundsEnabled)

  const showSuccess = useCallback((msg: string) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), UI_TIMING.COPY_FEEDBACK)
  }, [])

  const showError = useCallback((msg: string) => {
    setError(msg)
    setTimeout(() => setError(''), UI_TIMING.SAVE_ERROR_DURATION)
  }, [])

  const handleSubscribe = useCallback(async () => {
    setError('')
    const ok = await subscribe()
    if (!ok) {
      showError(usePushStore.getState().error || 'Could not enable notifications')
      return
    }
    showSuccess('Subscription created')
  }, [subscribe, showSuccess, showError])

  const handleUnsubscribe = useCallback(async () => {
    setError('')
    const ok = await unsubscribe()
    if (!ok) {
      showError(usePushStore.getState().error || 'Could not remove subscription')
      return
    }
    showSuccess('Subscription removed')
  }, [unsubscribe, showSuccess, showError])

  const handleDevAlertToggle = useCallback(async (newValue: boolean) => {
    setError('')

    if (newValue && !isSubscribed) {
      const ok = await subscribe()
      if (!ok) {
        showError(usePushStore.getState().error || 'Could not enable notifications')
        return
      }
    }

    updateProfile({ notifyDevAlerts: newValue })
    syncProfileField({ notify_dev_alerts: newValue })
    showSuccess(newValue ? 'Dev alerts enabled' : 'Dev alerts disabled')
  }, [isSubscribed, subscribe, updateProfile, syncProfileField, showSuccess, showError])

  const handleCalendarAssignToggle = useCallback(async (newValue: boolean) => {
    setError('')

    if (newValue && !isSubscribed) {
      const ok = await subscribe()
      if (!ok) {
        showError(usePushStore.getState().error || 'Could not enable notifications')
        return
      }
    }

    updateProfile({ notifyCalendarAssignments: newValue })
    syncProfileField({ notify_calendar_assignments: newValue })
    showSuccess(newValue ? 'Event assignment alerts enabled' : 'Event assignment alerts disabled')
  }, [isSubscribed, subscribe, updateProfile, syncProfileField, showSuccess, showError])

  const handleTrackingBoardToggle = useCallback(async (newValue: boolean) => {
    setError('')

    if (newValue && !isSubscribed) {
      const ok = await subscribe()
      if (!ok) {
        showError(usePushStore.getState().error || 'Could not enable notifications')
        return
      }
    }

    updateProfile({ notifyTrackingBoard: newValue })
    syncProfileField({ notify_tracking_board: newValue })
    showSuccess(newValue ? 'Tracking board alerts enabled' : 'Tracking board alerts disabled')
  }, [isSubscribed, subscribe, updateProfile, syncProfileField, showSuccess, showError])

  const handleTrackingKindToggle = useCallback((key: string) => {
    const all = TRACKING_KINDS.map(k => k.key)
    const next = trackingKinds.includes(key)
      ? trackingKinds.filter(k => k !== key)
      : all.filter(k => k === key || trackingKinds.includes(k))
    if (next.length === 0) {
      updateProfile({ notifyTrackingBoard: false, notifyTrackingKinds: all })
      syncProfileField({ notify_tracking_board: false, notify_tracking_kinds: all })
      showSuccess('Tracking board alerts disabled')
      return
    }
    updateProfile({ notifyTrackingKinds: next })
    syncProfileField({ notify_tracking_kinds: next })
  }, [trackingKinds, updateProfile, syncProfileField, showSuccess])

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-5 pb-4 space-y-5 pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
        <p className="text-[10pt] text-tertiary leading-relaxed">
          Manage your push notification subscription and preferences for this device.
        </p>

        {success && <ErrorDisplay type="success" message={success} />}
        {(error || pushError) && <ErrorDisplay type="error" message={error || pushError || ''} />}

        {!isSupported && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-tertiary/5">
            <Info size={16} className="text-tertiary" />
            <span className="text-sm text-tertiary">
              Push notifications are not supported in this browser.
            </span>
          </div>
        )}

        {isSupported && isAuthenticated && (
          <SectionCard className={`transition-all ${loading ? 'opacity-50 pointer-events-none' : ''}`}>

            <SettingsToggleRow
              icon={Bell}
              label="Push Notifications"
              subtitle={isSubscribed && subscriptionInfo
                ? subscriptionInfo.provider
                : 'This device is not receiving push notifications'}
              checked={isSubscribed}
              onChange={isSubscribed ? handleUnsubscribe : handleSubscribe}
            />

            {isSubscribed && (
              <>
                <SettingsToggleRow
                  icon={Volume2}
                  label="Message Sounds"
                  subtitle="Play sounds when sending and receiving messages"
                  checked={soundsEnabled}
                  onChange={() => {
                    const next = !soundsEnabled
                    setMessageSoundsEnabled(next)
                    setSoundsEnabled(next)
                  }}
                  divided
                />

                <SettingsToggleRow
                  icon={CalendarClock}
                  label="Event Assignments"
                  subtitle="Get notified when you're assigned to a calendar event"
                  checked={calendarAssignments}
                  onChange={() => handleCalendarAssignToggle(!calendarAssignments)}
                  divided
                />

                <SettingsToggleRow
                  icon={PlayingCardsFan}
                  label="Tracking Board"
                  subtitle="Get notified of casualty activity in your cluster"
                  checked={trackingBoard}
                  onChange={() => handleTrackingBoardToggle(!trackingBoard)}
                  divided
                />

                {trackingBoard && TRACKING_KINDS.map(k => {
                  const on = trackingKinds.includes(k.key)
                  return (
                    <SettingsRow
                      key={k.key}
                      label={k.label}
                      subtitle={k.subtitle}
                      on={on}
                      onClick={() => handleTrackingKindToggle(k.key)}
                      trailing={<ToggleSwitch checked={on} />}
                      indent
                      divided
                    />
                  )
                })}

                {isDevRole && (
                  <SettingsToggleRow
                    icon={Code}
                    label="Dev Alerts"
                    subtitle="Account requests and feedback"
                    checked={devAlerts}
                    onChange={() => handleDevAlertToggle(!devAlerts)}
                    divided
                  />
                )}
              </>
            )}
          </SectionCard>
        )}
      </div>
    </div>
  )
}
