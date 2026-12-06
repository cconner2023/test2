import { useRef } from 'react'
import { Copy, Printer, RefreshCw, Image } from 'lucide-react'
import { MedevacForm } from '../Medevac/MedevacForm'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { BarcodeDisplay } from '../Barcode'

import type { MedevacRequest } from '../../Types/MedevacTypes'
import { medevacPatientTotal } from '../../Types/MedevacTypes'
import { medevacToText, medevacToCompact, copyToClipboard, printReport } from '../../lib/reportExport'
import { copyImage } from '../../Utilities/clipboardUtils'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { OverlayActionMenu } from '@/Components/primitives/OverlayActionMenu'

export function hasContent(req: MedevacRequest): boolean {
  return !!(req.l1 || req.l2f || req.l2c || medevacPatientTotal(req) > 0)
}

interface NineLineKBProps {
  req: MedevacRequest
  onChange: (req: MedevacRequest) => void
}

export function NineLineKB({ req, onChange }: NineLineKBProps) {
  return (
    <div className="px-4 pt-4 pb-28 space-y-4">
      <MedevacForm value={req} onChange={onChange} showModeToggle={false} />
    </div>
  )
}

interface NineLineExportProps {
  req: MedevacRequest
  onClear: () => void
}

export function NineLineExport({ req, onClear }: NineLineExportProps) {
  const barcodeRef = useRef<HTMLDivElement>(null)
  const text = medevacToText(req)
  const compact = medevacToCompact(req)

  function handleCopyText() {
    void copyToClipboard(text, '9-Line copied')
  }

  function handlePrint() {
    printReport('9-Line MEDEVAC', text)
  }

  function handleCopyCode() {
    void copyToClipboard(compact, 'Code copied')
  }

  function handleCopyImage() {
    const canvas = barcodeRef.current?.querySelector('canvas')
    if (!canvas) return
    canvas.toBlob(blob => { if (blob) void copyImage(blob, 'Barcode copied') }, 'image/png')
  }

  return (
    <div className="px-4 py-4 space-y-4">
      <div className="relative">
        <div className="px-4 py-3 text-tertiary text-[10pt] whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
          {text}
        </div>
        <OverlayActionMenu
          items={[
            { key: 'copy', label: 'Copy text', icon: Copy, onAction: handleCopyText },
            { key: 'print', label: 'Print', icon: Printer, onAction: handlePrint },
            { key: 'clear', label: 'Clear form', icon: RefreshCw, destructive: true, onAction: onClear },
          ]}
        />
      </div>

      <div ref={barcodeRef} className="relative">
        <BarcodeDisplay encodedText={compact} layout="col" />
        <ActionPill shadow="sm" placement="overlay">
          <ActionButton icon={Image} label="Copy image" onClick={handleCopyImage} />
          <ActionButton icon={Copy} label="Copy code" onClick={handleCopyCode} />
        </ActionPill>
      </div>
    </div>
  )
}
