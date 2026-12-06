import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { BarcodeFormat } from '@zxing/library'
import { Eye, Image as ImageIcon, MapPin, MinusCircle, ScanLine } from 'lucide-react'
import { OverlayStack } from '@/Components/primitives/OverlayStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { PillButton } from '@/Components/primitives/HeaderPill'
import type { StackNav, StackScreen } from '@/Components/stackNav'
import { useBarcodeScanner } from '@/Hooks/useBarcodeScanner'
import { decodeImageBarcodeAs } from '@/Utilities/barcodeImageDecode'
import { isNoteBarcode, parseScanTag } from '@/Utilities/scanTags'
import { resolveScanTag } from '@/lib/resolveScanTag'
import { captureFrame } from '@/lib/vision/camera'
import { extractFingerprint } from '@/lib/vision/fingerprint'
import { matchScan, type MatchResult } from '@/lib/vision/matcher'
import type { LocalPropertyItem } from '@/Types/PropertyTypes'
import { DisambiguationCard } from './DisambiguationCard'

interface ItemScannerProps {
  items: LocalPropertyItem[]
  onMatch: (itemId: string, quantity: number) => void
  onLocate: (itemId: string) => void
  onLocateZone?: (zoneId: string) => void
  onClose: () => void
}

type BlockReason = 'other_cluster' | 'unresolved' | 'no_sight_match'

const TAG_FORMATS = [BarcodeFormat.DATA_MATRIX]
const NOTE_HINT = 'That is a note barcode, not a property label.'
const UNKNOWN_HINT = 'Not one of our property labels.'
const PHOTO_HINT = 'No label found in that photo. Fill the frame and hold steady.'
const SIGHT_HINT = 'Camera is still starting.'

const BLOCK_COPY: Record<BlockReason, { title: string; body: string }> = {
  other_cluster: {
    title: 'Outside this cluster',
    body: 'That label belongs to property held by another cluster, so it cannot be acted on here.',
  },
  unresolved: {
    title: 'Not on this device',
    body: 'The label is one of ours, but no property row for it has reached this device. It belongs to a cluster you are not in, or it has not synced yet.',
  },
  no_sight_match: {
    title: 'No visual match',
    body: 'Nothing enrolled looks like that. Scan its label, or search the property book by hand.',
  },
}

export function ItemScanner({ items, onMatch, onLocate, onLocateZone, onClose }: ItemScannerProps) {
  const [mode, setMode] = useState<'live' | 'photo' | 'paused'>('live')
  const [hint, setHint] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [blocked, setBlocked] = useState<BlockReason | null>(null)
  const [blockedName, setBlockedName] = useState<string | null>(null)
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const navRef = useRef<StackNav | null>(null)
  const busyRef = useRef(false)
  const landedRef = useRef(false)

  const land = useCallback(async (text: string, bytes: Uint8Array | null) => {
    if (busyRef.current || landedRef.current) return
    const tag = parseScanTag(text, bytes)
    if (!tag) {
      setHint(isNoteBarcode(text, bytes) ? NOTE_HINT : UNKNOWN_HINT)
      setMode('live')
      return
    }

    busyRef.current = true
    setHint('')
    setMode('paused')
    try {
      const resolved = await resolveScanTag(tag)
      if (resolved.kind === 'zone') {
        if (onLocateZone) { landedRef.current = true; onLocateZone(resolved.zoneId) }
        else setMode('live')
        return
      }
      landedRef.current = true
      if (resolved.kind === 'item') {
        setQuantity(1)
        navRef.current?.push('item', { itemId: resolved.item.id })
        return
      }
      setBlocked(resolved.kind === 'other_cluster' ? 'other_cluster' : 'unresolved')
      setBlockedName(resolved.kind === 'other_cluster' ? resolved.name : null)
      navRef.current?.push('blocked')
    } finally {
      busyRef.current = false
    }
  }, [onLocateZone])

  const { isScanning, error, startScanning, stopScanning } = useBarcodeScanner({
    formats: TAG_FORMATS,
    tryHarder: true,
    resolution: { width: 1920, height: 1080 },
    onFrame: (text, bytes) => { void land(text, bytes); return true },
  })

  const live = mode === 'live'
  useEffect(() => {
    if (!live) return
    const el = videoRef.current
    if (el) startScanning(el)
    return () => stopScanning()
  }, [live, startScanning, stopScanning])

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) { setMode('live'); return }
    try {
      const result = await decodeImageBarcodeAs(file, TAG_FORMATS)
      await land(result.text, result.byteSegments)
    } catch {
      setHint(PHOTO_HINT)
      setMode('live')
    }
  }

  const matchBySight = () => {
    const el = videoRef.current
    if (!el || el.readyState < 2) { setHint(SIGHT_HINT); return }
    const result = matchScan(
      extractFingerprint(captureFrame(el), []),
      items.map(i => ({ id: i.id, fingerprint: i.visual_fingerprint })),
    )
    setHint('')
    setMode('paused')
    landedRef.current = true
    if (result.kind === 'confirmed') {
      setQuantity(1)
      navRef.current?.push('item', { itemId: result.candidate.itemId })
      return
    }
    if (result.kind === 'ambiguous') {
      setMatchResult(result)
      navRef.current?.push('choose')
      return
    }
    setBlocked('no_sight_match')
    setBlockedName(null)
    navRef.current?.push('blocked')
  }

  const resume = (nav: StackNav) => {
    nav.reset()
    landedRef.current = false
    setHint('')
    setBlocked(null)
    setBlockedName(null)
    setMatchResult(null)
    setMode('live')
  }

  const screens: Record<string, StackScreen> = {
    scan: {
      title: 'Scan a label',
      footer: mode === 'live' ? (
        <FooterPill>
          <ActionButton
            icon={ImageIcon}
            label="Take a photo"
            variant="default"
            onClick={() => { setMode('photo'); fileRef.current?.click() }}
          />
          <ActionButton
            icon={Eye}
            label="Match by sight"
            variant="default"
            onClick={matchBySight}
          />
        </FooterPill>
      ) : undefined,
      render: () => (
        <div className="px-4 py-3 space-y-2">
          <p className="text-[10pt] text-tertiary">Fill the frame with the label's square symbol.</p>
          <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black/5 border border-tertiary/10">
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative border-2 border-white/60 rounded-lg" style={{ width: '42%', aspectRatio: '1/1' }}>
                <ScanLine size={16} className="absolute -bottom-5 right-0 text-white/50" />
              </div>
            </div>
            {(mode !== 'live' || (!isScanning && !error)) && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                <p className="text-[10pt] text-tertiary">
                  {mode === 'photo' ? 'Reading photo…' : mode === 'paused' ? 'Resolving…' : 'Starting camera…'}
                </p>
              </div>
            )}
          </div>
          {(error || hint) && <p className="text-[10pt] text-themeredred">{error || hint}</p>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} className="hidden" />
        </div>
      ),
    },

    item: {
      title: 'Match found',
      rightFooter: (params: { itemId: string }) => (
        <PillButton
          icon={MapPin}
          iconSize={16}
          accent="success"
          label="View on map"
          onClick={() => onLocate(params.itemId)}
        />
      ),
      footer: (params: { itemId: string }) => {
        const item = items.find(i => i.id === params.itemId)
        if (!item) return undefined
        const qty = item.is_serialized ? 1 : quantity
        return (
          <FooterPill>
            <ActionButton
              icon={MinusCircle}
              label={item.is_serialized ? 'Mark expended' : `Expend ${qty}`}
              variant="danger"
              onClick={() => onMatch(item.id, qty)}
            />
          </FooterPill>
        )
      },
      render: (params: { itemId: string }) => {
        const item = items.find(i => i.id === params.itemId)
        if (!item) return null
        const maxQty = item.quantity ?? 1
        return (
          <div className="px-4 py-3 space-y-3">
            <div>
              <p className="text-sm font-bold text-primary leading-snug">{item.name}</p>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                {item.nsn && <span className="text-[9pt] text-tertiary font-medium">Material/NSN {item.nsn}</span>}
                {item.serial_number && <span className="text-[9pt] text-tertiary font-medium">SN {item.serial_number}</span>}
              </div>
            </div>
            {!item.is_serialized && maxQty > 1 && (
              <div className="flex items-center justify-between bg-themewhite2 rounded-xl px-3 py-2">
                <span className="text-[10pt] font-medium text-secondary">Quantity</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    className="w-8 h-8 rounded-full bg-themewhite border border-tertiary/20 text-primary font-bold active:scale-95 transition-all"
                  >
                    −
                  </button>
                  <span className="text-base font-bold text-primary w-8 text-center tabular-nums">{quantity}</span>
                  <button
                    onClick={() => setQuantity(q => Math.min(maxQty, q + 1))}
                    className="w-8 h-8 rounded-full bg-themewhite border border-tertiary/20 text-primary font-bold active:scale-95 transition-all"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      },
    },

    choose: {
      title: 'Multiple matches',
      footer: (_params: unknown, nav: StackNav) => (
        <FooterPill>
          <ActionButton icon={ScanLine} label="Keep scanning" variant="default" onClick={() => resume(nav)} />
        </FooterPill>
      ),
      render: () => matchResult?.kind === 'ambiguous' ? (
        <div className="px-4 py-3">
          <DisambiguationCard
            candidates={matchResult.candidates}
            items={items}
            onSelect={(itemId) => { setQuantity(1); landedRef.current = true; navRef.current?.push('item', { itemId }) }}
            onManual={onClose}
          />
        </div>
      ) : null,
    },

    blocked: {
      title: () => blocked ? BLOCK_COPY[blocked].title : '',
      footer: (_params: unknown, nav: StackNav) => (
        <FooterPill>
          <ActionButton icon={ScanLine} label="Keep scanning" variant="default" onClick={() => resume(nav)} />
        </FooterPill>
      ),
      render: () => blocked ? (
        <div className="px-4 py-4 space-y-2">
          {blockedName && <p className="text-sm font-bold text-primary leading-snug">{blockedName}</p>}
          <p className="text-[10pt] text-tertiary leading-relaxed">{BLOCK_COPY[blocked].body}</p>
        </div>
      ) : null,
    },
  }

  return (
    <OverlayStack
      isOpen
      onClose={onClose}
      navRef={navRef}
      initial={{ key: 'scan' }}
      screens={screens}
      maxWidth={400}
    />
  )
}
