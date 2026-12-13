import { useRef } from 'react'
import { ScanLine, Check, RotateCcw, Camera, ImagePlus } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { TextInput } from '@/Components/primitives/FormInputs'
import { FooterActions } from '@/Components/primitives/FooterActions'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ScanFrame, ScanSweepLine, ScanStatusPill } from '@/Components/primitives/ScanFrame'
import type { ReactNode } from 'react'
import type { BarcodePartProgress } from '../Hooks/useBarcodeImport'

interface ImportResultPopoverProps {
  entry?: {
    isOpen: boolean
    text: string
    onTextChange: (text: string) => void
    onSubmit: () => void
    onClose: () => void
    error?: string
  }
  stagedImage: { file: File; url: string } | null
  isScanning: boolean
  scanRequested: boolean
  videoRef: React.RefObject<HTMLVideoElement | null>
  partProgress?: BarcodePartProgress | null
  onResetParts?: () => void
  isDecodingImage: boolean
  anchorRect?: DOMRect | null
  onConfirmImage: () => void
  onDismissImage: () => void
  onStopScan: () => void
  onScanRest?: () => void
  onAddImage?: (file: File) => void
  onClose: () => void
}

function PartStrip({ progress, onDark }: { progress: BarcodePartProgress; onDark?: boolean }) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: progress.total }, (_, i) => (
        <div
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-colors ${progress.received.includes(i) ? 'bg-themeblue2' : onDark ? 'bg-white/30' : 'bg-tertiary/20'}`}
        />
      ))}
    </div>
  )
}


export function ImportResultPopover({
  entry,
  stagedImage,
  isScanning,
  scanRequested,
  videoRef,
  isDecodingImage,
  partProgress,
  onResetParts,
  onConfirmImage,
  onDismissImage,
  onStopScan,
  onScanRest,
  onAddImage,
  onClose,
}: ImportResultPopoverProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const showScan = scanRequested || isScanning
  const showPartial = !!partProgress && !stagedImage && !showScan && !isDecodingImage
  const showEntry = !!entry?.isOpen && !stagedImage && !showScan && !isDecodingImage && !showPartial
  const isVisible = !!(stagedImage || showScan || isDecodingImage || showPartial || showEntry)

  let title = 'Import note'
  let actions: ReactNode = null
  let content: ReactNode = null
  let footerItems: ContextMenuItem[] = []
  let dismiss = onClose

  if (stagedImage) {
    title = 'Decode image'
    dismiss = onDismissImage
    content = (
      <div className="flex flex-col items-center gap-3 p-4">
        {partProgress && (
          <div className="w-full">
            <PartStrip progress={partProgress} />
          </div>
        )}
        <img
          src={stagedImage.url}
          alt="Pasted image"
          className="max-w-full max-h-52 object-contain rounded-xl"
        />
      </div>
    )
    actions = <PillButton icon={Check} iconSize={18} accent="success" onClick={onConfirmImage} label="Decode" />
  } else if (showScan) {
    title = 'Scan barcode'
    dismiss = onStopScan
    content = (
      <div className="p-3">
        <div className="relative aspect-video bg-black rounded-xl overflow-hidden">
          <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
          <div className="absolute inset-0 pointer-events-none">
            <ScanFrame tone="neutral" className="inset-4" />
            <ScanSweepLine className="inset-x-4" />
            <ScanLine className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 text-white/50" />
          </div>
          {partProgress && (
            <div className="absolute top-3 inset-x-4">
              <PartStrip progress={partProgress} onDark />
            </div>
          )}
          <ScanStatusPill>
            {!partProgress
              ? 'Looking for barcode...'
              : partProgress.otherSet
                ? 'Different note — finish this one or start over'
                : `${partProgress.received.length} of ${partProgress.total} scanned`}
          </ScanStatusPill>
        </div>
      </div>
    )
    if (partProgress?.otherSet && onResetParts) {
      footerItems = [{ key: 'reset', label: 'Start over', icon: RotateCcw, onAction: onResetParts }]
    }
  } else if (isDecodingImage) {
    title = 'Decode image'
    content = (
      <div className="flex items-center justify-center gap-2 p-8 text-sm text-tertiary animate-pulse">
        <ScanLine size={16} className="text-themeblue2" />
        Reading image...
      </div>
    )
  } else if (showPartial && partProgress) {
    title = 'Partial note'
    const missing = Array.from({ length: partProgress.total }, (_, i) => i)
      .filter(i => !partProgress.received.includes(i))
      .map(i => i + 1)
    content = (
      <div className="flex flex-col gap-3 p-4">
        <PartStrip progress={partProgress} />
        <div className="text-sm text-primary">
          Found {partProgress.received.length} of {partProgress.total} barcodes
        </div>
        <div className="text-[10pt] text-tertiary">
          Missing {missing.join(', ')}. Scan or add an image with the rest. Close to start over.
        </div>
      </div>
    )
    footerItems = [
      ...(onScanRest ? [{ key: 'scan-rest', label: 'Scan rest', icon: Camera, onAction: onScanRest }] : []),
      ...(onAddImage ? [{ key: 'add-image', label: 'Add image', icon: ImagePlus, onAction: () => fileRef.current?.click() }] : []),
    ]
  } else if (showEntry && entry) {
    title = 'Import note'
    dismiss = entry.onClose
    const hasText = entry.text.trim().length > 0
    content = (
      <TextInput
        value={entry.text}
        onChange={entry.onTextChange}
        placeholder="Paste encoded note"
        autoComplete="off"
        hint={entry.error || null}
        onKeyDown={(e) => { if (e.key === 'Enter' && hasText) { e.preventDefault(); entry.onSubmit() } }}
      />
    )
    actions = hasText
      ? <PillButton icon={Check} iconSize={18} accent="success" onClick={entry.onSubmit} label="Decode" />
      : null
    footerItems = [
      ...(onScanRest ? [{ key: 'scan', label: 'Scan barcode', icon: Camera, onAction: onScanRest }] : []),
      ...(onAddImage ? [{ key: 'upload', label: 'Upload image', icon: ImagePlus, onAction: () => fileRef.current?.click() }] : []),
    ]
  }

  return (
    <>
    {onAddImage && (
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onAddImage(file)
        }}
      />
    )}
    <PaneSurface
      isOpen={isVisible}
      onClose={dismiss}
      title={title}
      actions={actions}
      footer={footerItems.length > 0 ? <FooterActions items={footerItems} /> : undefined}
      desktopZIndex={70}
    >
      {content}
    </PaneSurface>
    </>
  )
}
