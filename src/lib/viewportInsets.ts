const KEYBOARD_THRESHOLD = 80

let probe: HTMLDivElement | null = null
let chromeGap = 0
let written = -1
let started = false
let iosBase = 0
let iosBaseWidth = 0

const IS_IOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

function iosOccluded(vv: VisualViewport): number {
  if (window.innerWidth !== iosBaseWidth || !editableFocused()) { iosBaseWidth = window.innerWidth; iosBase = vv.height }
  iosBase = Math.max(iosBase, vv.height, document.documentElement.clientHeight)
  return iosBase - vv.height
}

export function fixedViewportBottom(): number {
  if (!probe || !probe.isConnected) {
    if (!document.body) return document.documentElement.clientHeight
    probe = document.createElement('div')
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none'
    document.body.appendChild(probe)
  }
  return probe.getBoundingClientRect().top
}

export function visibleBottom(): number {
  const vv = window.visualViewport
  if (!vv) return fixedViewportBottom()
  return vv.offsetTop + vv.height
}

export function fixedBottomGap(): number {
  const vv = window.visualViewport
  if (!vv) return 0
  if (IS_IOS) return Math.max(0, window.innerHeight - vv.offsetTop - vv.height)
  return Math.max(0, fixedViewportBottom() - vv.offsetTop - vv.height)
}

export function occludedBottom(): number {
  const vv = window.visualViewport
  if (!vv) return 0
  return Math.max(0, fixedViewportBottom() - vv.height)
}

export function keyboardUp(): boolean {
  const vv = window.visualViewport
  if (IS_IOS && vv) return iosOccluded(vv) > KEYBOARD_THRESHOLD
  return occludedBottom() - chromeGap > KEYBOARD_THRESHOLD
}

function editableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export function startViewportInsetTracking(): void {
  if (started || typeof window === 'undefined') return
  started = true
  const write = () => {
    const gap = Math.round(occludedBottom())
    if (!keyboardUp() && !editableFocused()) chromeGap = gap
    if (chromeGap === written) return
    written = chromeGap
    document.documentElement.style.setProperty('--vvb', `${chromeGap}px`)
  }
  const settle = () => requestAnimationFrame(write)
  write()
  settle()
  window.setTimeout(write, 150)
  window.setTimeout(write, 600)
  const vv = window.visualViewport
  vv?.addEventListener('resize', write)
  vv?.addEventListener('scroll', write)
  window.addEventListener('resize', write)
  window.addEventListener('orientationchange', settle)
  window.addEventListener('pageshow', settle)
  document.addEventListener('focusout', settle)
}
