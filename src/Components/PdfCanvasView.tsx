import { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import { HudLoader } from '@/Components/primitives/HudLoader'
import { PdfPreviewFallback } from './PdfPreviewFallback'

;(pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc =
  new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

interface PdfCanvasViewProps {
  bytes: Uint8Array
  className?: string
  scroll?: boolean
}

export function PdfCanvasView({ bytes, className = '', scroll = true }: PdfCanvasViewProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [renderWidth, setRenderWidth] = useState(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const commit = () => {
      const w = Math.floor(host.clientWidth)
      setRenderWidth((prev) => (Math.abs(w - prev) >= 4 ? w : prev))
    }
    commit()
    const ro = new ResizeObserver(commit)
    ro.observe(host)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const pagesEl = pagesRef.current
    if (!pagesEl || renderWidth <= 0) return

    let cancelled = false
    let doc: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null = null
    let renderTask: { promise: Promise<void>; cancel: () => void } | null = null

    const run = async () => {
      setStatus('loading')
      try {
        doc = await pdfjsLib.getDocument({ data: bytes.slice(), enableXfa: false }).promise
        if (cancelled) return
        pagesEl.replaceChildren()
        const dpr = window.devicePixelRatio || 1
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          if (cancelled) return
          const unscaled = page.getViewport({ scale: 1 })
          const scale = renderWidth / unscaled.width
          const viewport = page.getViewport({ scale: scale * dpr })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          canvas.style.width = '100%'
          canvas.style.height = 'auto'
          canvas.style.background = '#fff'
          canvas.className = 'block rounded-lg shadow-sm'
          pagesEl.appendChild(canvas)
          const ctx = canvas.getContext('2d')
          if (!ctx) continue
          renderTask = page.render({ canvasContext: ctx, viewport, canvas })
          await renderTask.promise
          if (cancelled) return
        }
        if (!cancelled) setStatus('ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    }
    run()

    return () => {
      cancelled = true
      try { renderTask?.cancel?.() } catch { }
      doc?.loadingTask.destroy()
    }
  }, [bytes, renderWidth])

  return (
    <div ref={hostRef} className={`relative w-full ${scroll ? 'h-full overflow-y-auto overscroll-contain' : 'min-h-[200px]'} ${className}`}>
      {status === 'error' ? (
        <PdfPreviewFallback />
      ) : (
        <>
          <div ref={pagesRef} className="flex flex-col gap-3 p-3" />
          {status === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center">
              <HudLoader size={88} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
