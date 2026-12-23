import { useCallback, useEffect, useRef, useState, type ChangeEvent, type SyntheticEvent } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ScanFrame, ScanStatusPill } from '@/Components/primitives/ScanFrame'
import type { StackScreen } from '@/Components/stackNav'
import { useBarcodeScanner } from '@/Hooks/useBarcodeScanner'
import { createCacDecoder, decodeCacPhoto } from '@/Utilities/cacDecode'
import { readCacBrn, type CacRead } from '@/Utilities/cacBarcode'

const AIM_HINT = 'Show the CAC front at any angle'
const LINEAR_HINT = 'That is the strip barcode — turn the card over'
const UNKNOWN_HINT = 'Read a barcode, but it is not a CAC'
const PHOTO_HINT = 'No barcode found in that photo. Fill the frame with the card and hold steady.'

const hintFor = (read: CacRead) => (read.kind === 'linear' ? LINEAR_HINT : UNKNOWN_HINT)

type ScanMode = 'live' | 'picking' | 'decoding'

export function BrnCacScanner({ isOpen, onClose, onBrn }: {
  isOpen: boolean
  onClose: () => void
  onBrn: (brn: string, dodid: string) => void
}) {
  const [mode, setMode] = useState<ScanMode>('live')
  const [hint, setHint] = useState('')
  const [aspect, setAspect] = useState(1)
  const [decode] = useState(createCacDecoder)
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
    resolution: { width: 3840, height: 2160 },
    decodeFrame: (video) => decode(video, video.videoWidth, video.videoHeight),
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

  const fitFrame = (e: SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget
    if (videoWidth && videoHeight) setAspect(Math.max(1, videoWidth / videoHeight))
  }

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) { setMode('live'); return }
    setMode('decoding')
    setHint('')
    try {
      const text = await decodeCacPhoto(file)
      const read = text === null ? null : readCacBrn(text)
      if (read?.kind === 'brn') { accept(read.brn, read.dodid); return }
      setHint(read ? hintFor(read) : PHOTO_HINT)
    } catch {
      setHint(PHOTO_HINT)
    }
    setMode('live')
  }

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
            style={{ aspectRatio: `${aspect}` }}
          >
            <video
              ref={attachVideo}
              onLoadedMetadata={fitFrame}
              onResize={fitFrame}
              className="absolute inset-0 w-full h-full object-cover"
              playsInline
              muted
            />

            {!error && <ScanFrame className="inset-3" />}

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
