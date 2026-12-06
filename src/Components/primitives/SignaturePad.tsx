import { useRef, useState, useCallback } from 'react'
import { Check, Eraser } from 'lucide-react'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'

interface SignaturePadProps {
  isOpen: boolean
  onClose: () => void
  onComplete: (pngDataUrl: string) => void
  title?: string
  subtitle?: string
  confirmLabel?: string
  cardHost?: CardMorphHost
  zIndex?: number
  desktopZIndex?: number
}

export function SignaturePad({
  isOpen,
  onClose,
  onComplete,
  title = 'Recipient signature',
  subtitle = 'Sign to acknowledge receipt',
  confirmLabel = 'Sign & generate',
  cardHost,
  zIndex,
  desktopZIndex,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const observerRef = useRef<ResizeObserver | null>(null)
  const drawing = useRef(false)
  const inkRef = useRef(false)
  const [hasInk, setHasInk] = useState(false)

  const markInk = useCallback((v: boolean) => {
    inkRef.current = v
    setHasInk(v)
  }, [])

  const sizeCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(rect.width * dpr)
    const h = Math.round(rect.height * dpr)
    if (canvas.width === w && canvas.height === h) return
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--color-primary').trim() || 'currentColor'
    markInk(false)
  }, [markInk])

  const attachCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    canvasRef.current = canvas
    if (!canvas) return
    markInk(false)
    sizeCanvas()
    const obs = new ResizeObserver(() => {
      if (drawing.current || inkRef.current) return
      sizeCanvas()
    })
    obs.observe(canvas)
    observerRef.current = obs
  }, [markInk, sizeCanvas])

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    e.currentTarget.setPointerCapture(e.pointerId)
    ctx.strokeStyle = getComputedStyle(e.currentTarget).getPropertyValue('--color-primary').trim() || 'currentColor'
    drawing.current = true
    const { x, y } = pos(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
  }, [])

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = pos(e)
    ctx.lineTo(x, y)
    ctx.stroke()
    if (!inkRef.current) markInk(true)
  }, [markInk])

  const endStroke = useCallback(() => { drawing.current = false }, [])

  const clear = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    markInk(false)
  }, [markInk])

  const confirm = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !inkRef.current) return
    const out = document.createElement('canvas')
    out.width = canvas.width
    out.height = canvas.height
    const ctx = out.getContext('2d')
    if (!ctx) return
    ctx.drawImage(canvas, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, out.width, out.height)
    onComplete(out.toDataURL('image/png'))
  }, [onComplete])

  const actions = hasInk
    ? <PillButton icon={Check} iconSize={18} accent="success" onClick={confirm} label={confirmLabel} />
    : undefined

  const body = (
    <div className="px-4 py-4">
      {subtitle && <p className="mb-3 text-[10pt] text-tertiary">{subtitle}</p>}
      <div className="relative rounded-xl border border-tertiary/20 bg-tertiary/5 overflow-hidden">
        <canvas
          ref={attachCanvas}
          className="block w-full h-44 touch-none cursor-crosshair"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endStroke}
          onPointerLeave={endStroke}
          onPointerCancel={endStroke}
        />
        <div className="pointer-events-none absolute left-4 right-4 bottom-6 border-b border-dashed border-tertiary/30" />
        {hasInk && (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear signature"
            className="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-tertiary bg-themewhite/80 active:scale-95 transition-all"
          >
            <Eraser size={15} />
          </button>
        )}
      </div>
    </div>
  )

  if (cardHost) {
    return (
      <OverlayStack
        isOpen={isOpen}
        onClose={onClose}
        cardHost={cardHost}
        initial={{ key: 'sign' }}
        screens={{ sign: { title, headerActions: actions, render: () => body } }}
      />
    )
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      actions={actions}
      zIndex={zIndex}
      desktopZIndex={desktopZIndex}
    >
      {body}
    </PaneSurface>
  )
}
