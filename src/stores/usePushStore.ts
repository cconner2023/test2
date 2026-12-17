import { create } from 'zustand'
import {
  isPushSupported,
  getStoredFcmToken,
  getSubscriptionInfo,
  subscribeToPush,
  unsubscribeFromPush,
  migrateOldSubscription,
  type SubscriptionInfo,
} from '../lib/pushNotificationService'
import { setAppBadgeCount } from '../lib/appBadge'
import { useMessagingStore, selectTotalUnread } from './useMessagingStore'
import { useNavigationStore } from './useNavigationStore'
import { invalidate } from './useInvalidationStore'

export interface ForegroundPush {
  title: string
  body: string
  url?: string
}

interface PushState {
  isSupported: boolean
  isSubscribed: boolean
  subscriptionInfo: SubscriptionInfo | null
  loading: boolean
  error: string | null
  foregroundPush: ForegroundPush | null
  refreshSubscriptionState: () => void
  subscribe: () => Promise<boolean>
  unsubscribe: () => Promise<boolean>
  showForegroundPush: (push: ForegroundPush) => void
  dismissForegroundPush: () => void
}

let foregroundTimer: ReturnType<typeof setTimeout> | null = null
const foregroundQueue: ForegroundPush[] = []

export const usePushStore = create<PushState>()((set, get) => ({
  isSupported: false,
  isSubscribed: false,
  subscriptionInfo: null,
  loading: true,
  error: null,
  foregroundPush: null,

  refreshSubscriptionState: () => {
    const token = getStoredFcmToken()
    set({ isSubscribed: !!token, subscriptionInfo: token ? getSubscriptionInfo() : null })
  },

  subscribe: async () => {
    set({ loading: true, error: null })
    const result = await subscribeToPush()
    if (result.success) {
      get().refreshSubscriptionState()
    } else {
      set({ error: result.error || 'Failed to subscribe' })
    }
    set({ loading: false })
    return result.success
  },

  unsubscribe: async () => {
    set({ loading: true, error: null })
    const result = await unsubscribeFromPush()
    if (result.success) {
      set({ isSubscribed: false, subscriptionInfo: null })
    } else {
      set({ error: result.error || 'Failed to unsubscribe' })
    }
    set({ loading: false })
    return result.success
  },

  showForegroundPush: (push) => {
    if (foregroundTimer) {
      foregroundQueue.push(push)
      return
    }
    set({ foregroundPush: push })
    foregroundTimer = setTimeout(() => get().dismissForegroundPush(), 6000)
  },

  dismissForegroundPush: () => {
    set({ foregroundPush: null })
    if (foregroundTimer) {
      clearTimeout(foregroundTimer)
      foregroundTimer = null
    }
    const next = foregroundQueue.shift()
    if (next) get().showForegroundPush(next)
  },
}))

export function openPushView(view: string | null): void {
  const nav = useNavigationStore.getState()
  if (view === 'messages') nav.setShowMessagesDrawer(true)
  else if (view === 'admin') {
    invalidate('requests')
    nav.setShowAdminDrawer(true)
  }
  else if (view === 'clinicNotes') nav.setShowProviderDrawer(true)
  else if (view === 'calendar') nav.setShowCalendarDrawer(true)
  else if (view === 'tracking') nav.setShowTrackingBoardDrawer(true)
  else if (view === 'oncall' || view === 'voicemail') nav.setShowMessagesDrawer(true)
}

function syncBadge(): void {
  const state = useMessagingStore.getState()
  if (state.hydrated) void setAppBadgeCount(selectTotalUnread(state))
}

function startBadgeSync(): void {
  syncBadge()
  useMessagingStore.subscribe((state, prev) => {
    if (!state.hydrated) {
      if (prev.hydrated) void setAppBadgeCount(0)
      return
    }
    if (
      state.hydrated === prev.hydrated &&
      state.unreadCounts === prev.unreadCounts &&
      state.systemGroupIds === prev.systemGroupIds
    ) return
    const total = selectTotalUnread(state)
    if (!prev.hydrated || total !== selectTotalUnread(prev)) void setAppBadgeCount(total)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncBadge()
  })
}

let pushRoutingStarted = false

export function initPushRouting(): void {
  if (pushRoutingStarted) return
  pushRoutingStarted = true

  const handler = (event: MessageEvent) => {
    if (event.data?.type === 'PUSH_RECEIVED') {
      const url = event.data.url as string | undefined
      if (url?.includes('view=messages')) return
      if (url?.includes('view=admin')) invalidate('requests')
      usePushStore.getState().showForegroundPush({
        title: event.data.title || 'Notification',
        body: event.data.body || '',
        url: event.data.url,
      })
    } else if (event.data?.type === 'NOTIFICATION_CLICK') {
      const url = event.data.url as string | undefined
      if (url?.includes('view=')) {
        openPushView(new URLSearchParams(url.split('?')[1] || '').get('view'))
      } else {
        useNavigationStore.getState().setShowMessagesDrawer(true)
      }
    } else if (event.data?.type === 'BADGE_SYNC') {
      syncBadge()
    }
  }
  navigator.serviceWorker?.addEventListener('message', handler)
  startBadgeSync()

  const store = usePushStore.getState()
  const supported = isPushSupported()
  usePushStore.setState({ isSupported: supported })
  if (supported) {
    migrateOldSubscription().then((migrated) => {
      if (migrated) usePushStore.getState().refreshSubscriptionState()
    })
  }
  store.refreshSubscriptionState()
  usePushStore.setState({ loading: false })
}
