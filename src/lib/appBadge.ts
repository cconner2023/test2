const BADGE_CACHE = 'app-badge'
const BADGE_KEY = '/test2/app-badge-count'

let queue: Promise<void> = Promise.resolve()

function enqueue(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch(() => {})
  return queue
}

function isBadgeSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.setAppBadge === 'function'
}

async function readCount(): Promise<number> {
  try {
    const cache = await caches.open(BADGE_CACHE)
    const entry = await cache.match(BADGE_KEY)
    const count = entry ? Number(await entry.text()) : 0
    return Number.isFinite(count) && count > 0 ? count : 0
  } catch {
    return 0
  }
}

async function writeCount(count: number): Promise<void> {
  try {
    const cache = await caches.open(BADGE_CACHE)
    await cache.put(BADGE_KEY, new Response(String(count)))
  } catch {
    return
  }
}

async function applyCount(count: number): Promise<void> {
  await writeCount(count)
  if (count > 0) await navigator.setAppBadge(count)
  else await navigator.clearAppBadge()
}

export function setAppBadgeCount(count: number): Promise<void> {
  if (!isBadgeSupported()) return Promise.resolve()
  return enqueue(() => applyCount(count))
}

export function bumpAppBadge(): Promise<void> {
  if (!isBadgeSupported()) return Promise.resolve()
  return enqueue(async () => applyCount((await readCount()) + 1))
}
