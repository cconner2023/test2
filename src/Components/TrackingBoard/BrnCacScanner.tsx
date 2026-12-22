import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { BarcodeFormat } from '@zxing/library'
import { Image as ImageIcon, ScanLine } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ScanFrame, ScanSweepLine, ScanStatusPill } from '@/Components/primitives/ScanFrame'
import type { StackScreen } from '@/Components/stackNav'
import { useBarcodeScanner } from '@/Hooks/useBarcodeScanner'
import { decodeImageBarcodeAs } from '@/Utilities/barcodeImageDecode'
import { cacGuide, readCacBrn, type CacRead } from '@/Utilities/cacBarcode'

const CAC_FORMATS = [BarcodeFormat.PDF_417, BarcodeFormat.CODE_39]
const ASPECT = 16 / 9
const GUIDE = cacGuide(ASPECT)

const AIM_HINT = 'Align front CAC barcode to key area'
const LINEAR_HINT = 'That is the strip barcode — turn the card over'
const UNKNOWN_HINT = 'Read a barcode, but it is not a CAC'
const PHOTO_HINT = 'No barcode found in that photo. Fill the frame with the card and hold steady.'

const pct = (n: number) => `${n * 100}%`

const hintFor = (read: CacRead) => (read.kind === 'linear' ? LINEAR_HINT : UNKNOWN_HINT)

type ScanMode = 'live' | 'picking' | 'decoding'

export function BrnCacScanner({ isOpen, onClose, onBrn }: {
  isOpen: boolean
  onClose: () => void
  onBrn: (brn: string, dodid: string) => void
}) {
  const [mode, setMode] = useState<ScanMode>('live')
  const [hint, setHint] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isOpen) { setMode('live'); setHint('') }
  }, [isOpen])

  useEffect(() => {
    if (mode !== 'picking') return
    const el = fileRef.current
    const back = () => setMode(m => (m === 'picking' ? 'live' : m))
    const onFocus = () => window.setTimeout(back, 400)
    el?.addEventListener('cancel', back)
    window.addEventListener('focus', onFocus)
    return () => {
      el?.removeEventListener('cancel', back)
      window.removeEventListener('focus', onFocus)
    }
  }, [mode])

  const accept = useCallback((brn: string, dodid: string) => {
    onBrn(brn, dodid)
    onClose()
  }, [onBrn, onClose])

  const { isScanning, error, startScanning, stopScanning } = useBarcodeScanner({
    formats: CAC_FORMATS,
    tryHarder: true,
    resolution: { width: 1920, height: 1080 },
    onFrame: (text) => {
      const read = readCacBrn(text)
      if (read.kind === 'brn') { accept(read.brn, read.dodid); return false }
      setHint(hintFor(read))
      return true
    },
  })

  const live = isOpen && mode === 'live'
  const liveRef = useRef(live)
  liveRef.current = live

  const attachVideo = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node
    if (node && liveRef.current) startScanning(node)
  }, [startScanning])

  useEffect(() => {
    if (!live) return
    if (videoRef.current) startScanning(videoRef.current)
    return () => stopScanning()
  }, [live, startScanning, stopScanning])

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) { setMode('live'); return }
    setMode('decoding')
    setHint('')
    try {
      const read = readCacBrn((await decodeImageBarcodeAs(file, CAC_FORMATS)).text)
      if (read.kind === 'brn') { accept(read.brn, read.dodid); return }
      setHint(hintFor(read))
    } catch {
      setHint(PHOTO_HINT)
    }
    setMode('live')
  }

  const { card, code } = GUIDE
  const starting = mode !== 'live' || (!isScanning && !error)

  const screens: Record<string, StackScreen> = {
    scan: {
      title: 'Scan a CAC',
      footer: (
        <FooterPill>
          <ActionButton
            icon={ImageIcon}
            label="Take a photo"
            onClick={() => { setMode('picking'); fileRef.current?.click() }}
          />
        </FooterPill>
      ),
      render: () => (
        <div className="py-3 space-y-2">
          {error && <p className="text-[10pt] text-secondary">{error}</p>}
          <div
            className="relative w-full rounded-lg overflow-hidden bg-black"
            style={{ aspectRatio: `${ASPECT}` }}
          >
            <video ref={attachVideo} className="absolute inset-0 w-full h-full object-cover" playsInline muted />

            {!error && (
              <>
                <ScanFrame
                  tone="neutral"
                  style={{
                    left: pct(card.x), top: pct(card.y), width: pct(card.w), height: pct(card.h),
                    boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
                  }}
                />
                <ScanFrame
                  style={{ left: pct(code.x), top: pct(code.y), width: pct(code.w), height: pct(code.h) }}
                >
                  <div className="absolute inset-0 flex items-center justify-center">
                    <ScanLine size={28} className="text-themeblue2/50" />
                  </div>
                  <ScanSweepLine className="left-0 right-[calc(50%+20px)]" />
                  <ScanSweepLine className="left-[calc(50%+20px)] right-0" />
                </ScanFrame>
              </>
            )}

            {starting && !error && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <p className="text-[10pt] text-white/80">
                  {mode === 'decoding' ? 'Reading photo…' : 'Starting camera…'}
                </p>
              </div>
            )}

            {!starting && !error && (
              <ScanStatusPill at="top">{hint || AIM_HINT}</ScanStatusPill>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} className="hidden" />
        </div>
      ),
    },
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={onClose}
      initial={{ key: 'scan' }}
      screens={screens}
      maxWidth={440}
      previewMaxHeight="90dvh"
    />
  )
}
