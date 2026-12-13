
export type SwipeBinding = 'reply' | 'forward' | 'delete' | 'menu' | 'off'

export type SwipeAction = 'reply' | 'forward' | 'delete'

export interface SwipeActions {
  ltr: SwipeBinding
  rtl: SwipeBinding
}

export const DEFAULT_SWIPE_ACTIONS: SwipeActions = { ltr: 'reply', rtl: 'forward' }

const VALID: ReadonlySet<SwipeBinding> = new Set(['reply', 'forward', 'delete', 'menu', 'off'])

function coerce(value: unknown, fallback: SwipeBinding): SwipeBinding {
  return typeof value === 'string' && VALID.has(value as SwipeBinding) ? (value as SwipeBinding) : fallback
}

export function resolveSwipeActions(stored?: SwipeActions | null): SwipeActions {
  return {
    ltr: coerce(stored?.ltr, DEFAULT_SWIPE_ACTIONS.ltr),
    rtl: coerce(stored?.rtl, DEFAULT_SWIPE_ACTIONS.rtl),
  }
}
