import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { UI_TIMING } from '@/Utilities/constants'
import { onCopied } from '@/lib/copyFeedback'

const EXIT_MS = 150
const ENTER_DELAY_MS = 100

export function CopiedModal() {
  const [label, setLabel] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [nonce, setNonce] = useState(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
    const unsubscribe = onCopied((next) => {
      clear()
      setLabel(next)
      setLeaving(false)
      setNonce((n) => n + 1)
      timers.current.push(window.setTimeout(() => setLeaving(true), UI_TIMING.COPY_FEEDBACK))
      timers.current.push(window.setTimeout(() => setLabel(null), UI_TIMING.COPY_FEEDBACK + EXIT_MS))
    })
    return () => { unsubscribe(); clear() }
  }, [])

  if (!label) return null

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center pointer-events-none px-6"
      style={{ zIndex: 10000 }}
      role="status"
      aria-live="polite"
    >
      <div
        key={nonce}
        className={`bg-themewhite3 rounded-2xl surface-shadow px-7 py-6 flex flex-col items-center gap-2.5 ${
          leaving ? 'animate-surface-out' : 'animate-surface-in'
        }`}
        style={leaving ? undefined : { animationDelay: `${ENTER_DELAY_MS}ms` }}
      >
        <div className="w-12 h-12 rounded-full bg-themeblue2/10 flex items-center justify-center">
          <Check className="w-6 h-6 text-themeblue2" />
        </div>
        <p className="text-[10pt] font-medium text-primary">{label}</p>
      </div>
    </div>,
    document.body,
  )
}
