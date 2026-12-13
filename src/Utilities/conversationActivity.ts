
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'
import { serverClockOffsetMs } from '../lib/serverClock'

export const THREAD_PREVIEW_PREFIX = '↳ '

export function activityMessages(msgs: DecryptedSignalMessage[] | undefined): DecryptedSignalMessage[] {
  if (!msgs) return []
  return msgs.filter(m => m.messageType !== 'request-accepted')
}

export function lastActivityMessage(msgs: DecryptedSignalMessage[] | undefined): DecryptedSignalMessage | undefined {
  return activityMessages(msgs).at(-1)
}

export function activityPreview(msg: DecryptedSignalMessage | undefined): string | undefined {
  if (!msg) return undefined
  return msg.threadId ? `${THREAD_PREVIEW_PREFIX}${msg.plaintext}` : msg.plaintext
}

export function relativeShort(iso: string | undefined): string {
  if (!iso) return ''
  const ms = Date.now() + serverClockOffsetMs() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'now'
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'now'
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  const d = Math.floor(hr / 24)
  if (d < 7) return `${d}d`
  if (d < 30) return `${Math.floor(d / 7)}w`
  return `${Math.floor(d / 30)}mo`
}
