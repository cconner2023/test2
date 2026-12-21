import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Image as ImageIcon, SwitchCamera, ScanLine, Flashlight } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { ScanFrame, ScanSweepLine, ScanStatusPill } from '@/Components/primitives/ScanFrame'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import type { StackNav, StackScreen } from '@/Components/stackNav'
import { useCacScan, CAC_FORMATS, type CacCoach } from '@/Hooks/useCacScan'
import { decodeImageBarcodeAs } from '@/Utilities/barcodeImageDecode'
import { nativeDetector, detectTexts } from '@/Utilities/nativeBarcode'
import { cacGuide, readCacBrn, type CacRead } from '@/Utilities/cacBarcode'

async function readPhoto(file: File): Promise<CacRead> {
  const native = await nativeDetector(['pdf417', 'code_39'])
  if (native) {
    let other: CacRead | null = null
    try {
      for (const text of await detectTexts(native, file)) {
        const read = readCacBrn(text)
        if (read.kind === 'brn') return read
        other ??= read
      }
    } catch {}
    if (other) return other
  }
  return readCacBrn((await decodeImageBarcodeAs(file, CAC_FORMATS)).text)
}

const PHOTO_HINT = 'No barcode found in that photo. Fill the frame with the card and hold steady.'

const COACH: Record<CacCoach, string> = {
  starting: 'Starting camera…',
  aim: 'Align front CAC barcode to key area',
  blurry: 'Too blurry — change the distance or add light',
  looking: 'Hold steady…',
  linear: 'That is the strip barcode — turn the card over',
  unknown: 'Read a barcode, but it is not a CAC',
  lowres: 'This camera is too low-resolution for a CAC',
  stalled: 'No luck — try another camera or a photo',
}

const pct = (n: number) => `${n * 100}%`

type ScanMode = 'live' | 'picking' | 'decoding'

export function BrnCacScanner({ isOpen, onClose, onBrn }: {
  isOpen: boolean
  onClose: () => void
  onBrn: (brn: string, dodid: string) => void
}) {
  const [mode, setMode] = useState<ScanMode>('live')
  const [sub, setSub] = useState<string | null>(null)
  const [photoHint, setPhotoHint] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isOpen) { setMode('live'); setSub(null); setPhotoHint('') }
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

  const onRead = useCallback((read: CacRead): boolean => {
    if (read.kind !== 'brn') return false
    accept(read.brn, read.dodid)
    return true
  }, [accept])

  const {
    videoRef, aspect, frameWidth, coach, error, cameras, deviceId, selectCamera,
    torchable, torchOn, toggleTorch,
  } = useCacScan({ active: isOpen && mode !== 'decoding' && !sub, onRead })

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) { setMode('live'); return }
    setMode('decoding')
    setPhotoHint('')
    try {
      const read = await readPhoto(file)
      if (read.kind === 'brn') { accept(read.brn, read.dodid); return }
      setPhotoHint(read.kind === 'linear' ? COACH.linear : COACH.unknown)
    } catch {
      setPhotoHint(PHOTO_HINT)
    }
    setMode('live')
  }

  const drill = (nav: StackNav, key: string) => { setSub(key); nav.push(key) }
  const surface = (nav: StackNav) => { setSub(null); nav.pop() }

  const { card, code } = cacGuide(aspect)
  const status = coach === 'lowres' && frameWidth
    ? `This camera is ${frameWidth}px wide — too low to read a CAC`
    : COACH[coach]

  const scanFooter = (_: unknown, nav: StackNav) => (
    <FooterPill>
      <ActionButton
        icon={ImageIcon}
        label="Take a photo"
        onClick={() => { setMode('picking'); fileRef.current?.click() }}
      />
      {torchable && (
        <ActionButton
          icon={Flashlight}
          label="Light"
          variant={torchOn ? 'success' : 'default'}
          onClick={() => { void toggleTorch() }}
        />
      )}
      {cameras.length > 1 && (
        <ActionButton icon={SwitchCamera} label="Camera" onClick={() => drill(nav, 'camera')} />
      )}
    </FooterPill>
  )

  const screens: Record<string, StackScreen> = {
    scan: {
      title: 'Scan a CAC',
      footer: scanFooter,
      render: () => (
        <div className="py-3 space-y-2">
          {(error || photoHint) && <p className="text-[10pt] text-secondary">{error || photoHint}</p>}
          <div
            className="relative w-full rounded-lg overflow-hidden bg-black"
            style={{ aspectRatio: `${aspect}` }}
          >
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted />

            {mode !== 'decoding' && !error && (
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

            {(mode === 'decoding' || coach === 'starting') && !error && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <p className="text-[10pt] text-white/80">
                  {mode === 'decoding' ? 'Reading photo…' : 'Starting camera…'}
                </p>
              </div>
            )}

            {mode !== 'decoding' && !error && coach !== 'starting' && (
              <ScanStatusPill at="top">{status}</ScanStatusPill>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} className="hidden" />
        </div>
      ),
    },

    camera: {
      title: 'Choose a camera',
      onBack: surface,
      render: () => (
        <div className="py-1">
          {cameras.map(cam => (
            <ListItemRow
              key={cam.deviceId}
              className="px-2 py-3 rounded-lg active:bg-tertiary/5"
              center={<span className="text-sm text-primary truncate">{cam.label}</span>}
              right={cam.deviceId === deviceId ? <SelectedCheck /> : undefined}
              onClick={() => selectCamera(cam.deviceId)}
            />
          ))}
          <p className="px-2 py-3 text-[10pt] text-tertiary">
            A CAC barcode needs at least 1280px of width. An external webcam usually beats a built-in one.
          </p>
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
