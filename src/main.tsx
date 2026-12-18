import './lib/diagLog'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { isFramed } from './lib/frameGuard'
import './index.css'
import App from './App.tsx'
import { initSW } from './lib/swService.ts'
import { holdBoot } from './lib/bootGate'
import { startViewportInsetTracking } from './lib/viewportInsets'

holdBoot('auth', 'data', 'update')

initSW()

if ('caches' in window) {
  caches.delete('pwa-cache-v1');
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => {
    for (const reg of registrations) {
      if (reg.active?.scriptURL.includes('serviceWorker.js')) {
        reg.unregister();
      }
    }
  });
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
if (
  isIOS &&
  'standalone' in navigator &&
  (navigator as unknown as { standalone: boolean }).standalone
) {
  const probe = document.createElement('div')
  probe.style.position = 'fixed'
  probe.style.top = '0'
  probe.style.paddingTop = 'env(safe-area-inset-top, 0px)'
  probe.style.visibility = 'hidden'
  probe.style.pointerEvents = 'none'
  document.body.appendChild(probe)
  const val = parseFloat(getComputedStyle(probe).paddingTop) || 0
  document.body.removeChild(probe)

  if (val === 0 && window.innerHeight >= window.screen.height) {
    const h = window.screen.height
    const fallback = h >= 812 && h <= 956 ? '47px' : '20px'
    document.documentElement.style.setProperty('--sat', `max(env(safe-area-inset-top, 0px), ${fallback})`)
  }
}

startViewportInsetTracking()

if (isFramed()) throw new Error('Refusing to render inside a frame')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
