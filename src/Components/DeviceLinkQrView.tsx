import { useState, useCallback, useEffect } from 'react'
import bwipjs from 'bwip-js'
import { RefreshCw } from 'lucide-react'
import { useLinkeeChannel } from '../Hooks/useDeviceLink'
import { LoadingSpinner } from '@/Components/primitives/LoadingSpinner'

export function DeviceLinkQrView({ onSettledChange }: { onSettledChange?: (settled: boolean) => void }) {
  const { channelId, status, error, channelState, regenerate, handoffPublicKey } = useLinkeeChannel()

  const ready = channelState === 'ready' && !!handoffPublicKey

  const [timedOut, setTimedOut] = useState(false)
  const LINK_CONNECT_TIMEOUT_MS = 5000
  useEffect(() => {
    if (ready || channelState === 'error' || timedOut) return
    const t = window.setTimeout(() => setTimedOut(true), LINK_CONNECT_TIMEOUT_MS)
    return () => window.clearTimeout(t)
  }, [ready, channelState, timedOut])
  const retry = useCallback(() => { setTimedOut(false); regenerate() }, [regenerate])

  const failed = channelState === 'error' || timedOut

  const settled = ready || failed
  useEffect(() => { onSettledChange?.(settled) }, [settled, onSettledChange])

  const [reveal, setReveal] = useState(false)
  useEffect(() => {
    if (!ready) { setReveal(false); return }
    const id = requestAnimationFrame(() => setReveal(true))
    return () => cancelAnimationFrame(id)
  }, [ready])

  const qrCanvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas || !channelId || !handoffPublicKey) return
    try {
      bwipjs.toCanvas(canvas, {

        bcid: 'qrcode',
        text: JSON.stringify({ v: 1, c: channelId, k: handoffPublicKey }),
        scale: 4,
        paddingwidth: 3,
        paddingheight: 3,
      })
    } catch {

    }
  }, [channelId, handoffPublicKey])

  return (
    <div className="relative">

      <div
        className={`flex flex-col items-center justify-center gap-2 transition-opacity duration-300 ease-out ${
          ready ? 'absolute inset-0 opacity-0 pointer-events-none' : 'py-4 opacity-100'
        }`}
      >
        {failed ? (
          <button
            onClick={retry}
            className="flex flex-col items-center gap-2 text-[10pt] text-tertiary active:opacity-70 transition-opacity"
          >
            <RefreshCw size={20} />
            Tap to try again
          </button>
        ) : (
          <LoadingSpinner className="text-tertiary" />
        )}
      </div>

      {ready && (
        <div
          className={`transition-all duration-500 ease-out ${
            reveal ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
          }`}
        >
          <div className="py-2 overflow-hidden">
            <div className="float-right ml-3 mb-1 w-[38%]">
              <canvas ref={qrCanvasRef} className="block w-full border border-themegreen/30 bg-white rounded-xl" />
            </div>
            <p className="text-sm font-semibold text-primary mb-1.5">Link This Device</p>
            <p className="text-[10pt] text-secondary leading-relaxed">
              Open the application on another logged-in device, go to <span className="font-medium text-primary">Settings → Linked Devices</span>, and scan this code to log in.
            </p>
            {status === 'receiving' && (
              <p className="text-[10pt] text-themegreen font-medium mt-1.5">Linking device…</p>
            )}
            {status === 'error' && error && (
              <p className="text-[10pt] text-themeredred mt-1.5">{error}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
