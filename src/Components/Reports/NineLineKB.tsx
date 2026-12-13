import { useRef } from 'react'
import { Copy, Printer, RefreshCw, Image } from 'lucide-react'
import { MedevacForm } from '../Medevac/MedevacForm'
import { BarcodeDisplay } from '../Barcode'

import type { MedevacRequest } from '../../Types/MedevacTypes'
import { medevacPatientTotal } from '../../Types/MedevacTypes'
import { medevacToText, medevacToCompact, copyToClipboard, printReport } from '../../lib/reportExport'
import { copyImage } from '../../Utilities/clipboardUtils'
import { Section } from '@/Components/primitives/Section'
import { SectionMenu } from '@/Components/primitives/SectionMenu'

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
      <Section
        title="9-Line"
        className=""
        action={(
          <SectionMenu
            label="9-Line actions"
            items={[
              { key: 'copy', label: 'Copy text', icon: Copy, onAction: handleCopyText },
              { key: 'print', label: 'Print', icon: Printer, onAction: handlePrint },
              { key: 'clear', label: 'Clear form', icon: RefreshCw, destructive: true, onAction: onClear },
            ]}
          />
        )}
      >
        <div className="px-4 py-3 text-tertiary text-[10pt] whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
          {text}
        </div>
      </Section>

      <Section
        title="Encoded 9-Line"
        className=""
        action={(
          <SectionMenu
            label="Encoded 9-Line actions"
            items={[
              { key: 'image', label: 'Copy image', icon: Image, onAction: handleCopyImage },
              { key: 'code', label: 'Copy code', icon: Copy, onAction: handleCopyCode },
            ]}
          />
        )}
      >
        <div ref={barcodeRef}>
          <BarcodeDisplay encodedText={compact} layout="col" />
        </div>
      </Section>
    </div>
  )
}
