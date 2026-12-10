import { diag } from './diagLog'

export type BootBlocker = 'auth' | 'data' | 'update'

const PATCH_RELOAD = (window as unknown as { __patchReload?: boolean }).__patchReload === true
const SPLASH_MIN_MS = PATCH_RELOAD ? 2200 : 800
const AUTO_BLOCKER_CAP_MS = 3000
const STALL_DIAG_MS = 15_000

const blockers = new Set<BootBlocker>()
const splashStart = performance.now()
let capArmed = false
let dismissed = false

function dismissSplash(): void {
  if (dismissed) return
  dismissed = true
  const splashEl = document.getElementById('splash')
  const elapsed = performance.now() - splashStart
  diag('boot', `splash dismissed at ${Math.round(elapsed)}ms`)
  if (!splashEl) return
  const remaining = Math.max(0, SPLASH_MIN_MS - elapsed)
  setTimeout(() => {
    splashEl.classList.add('splash-out')
    splashEl.addEventListener('transitionend', () => splashEl.remove(), { once: true })
    setTimeout(() => { if (splashEl.parentNode) splashEl.remove() }, 500)
  }, remaining)
}

function armCap(): void {
  if (capArmed) return
  capArmed = true
  setTimeout(() => {
    const stuck = [...blockers].filter(k => k !== 'update')
    if (stuck.length === 0) return
    diag('error', `boot cap: released ${stuck.join(', ')} unresolved`)
    stuck.forEach(k => blockers.delete(k))
    if (blockers.size === 0) dismissSplash()
  }, AUTO_BLOCKER_CAP_MS)
  setTimeout(() => {
    if (!dismissed) diag('error', `boot stall: splash still up after 15s (${[...blockers].join(', ') || 'no blockers'})`)
  }, STALL_DIAG_MS)
}

export function holdBoot(...keys: BootBlocker[]): void {
  if (dismissed) return
  keys.forEach(k => blockers.add(k))
  armCap()
}

export function releaseBoot(key: BootBlocker): void {
  if (!blockers.delete(key)) return
  diag('boot', `boot gate released ${key} at ${Math.round(performance.now() - splashStart)}ms`)
  if (blockers.size === 0) dismissSplash()
}

export function isBootHeld(key: BootBlocker): boolean {
  return blockers.has(key)
}
