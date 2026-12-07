import { useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, MessageSquare, FileSpreadsheet } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useNoteBlocksTransfer } from '../../Hooks/useNoteBlocksTransfer'
import { NoteBlocksCSVImportDrawer } from './NoteBlocksCSVImportDrawer'
import { exportTemplatesCSV, exportPlanCSV, type NoteBlocksCSVKind } from '../../Utilities/noteBlocksCSV'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import type { NoteBlocksData } from '../../lib/objectBundle'

interface Props {
  data: NoteBlocksData
  baseName: string
  hasData: boolean
  kind: NoteBlocksCSVKind
  cardHost?: CardMorphHost
}

export function useNoteBlocksTransferItems({ data, baseName, hasData, kind, cardHost }: Props): { items: ContextMenuItem[]; overlays: ReactNode } {
  const { share, picker } = useNoteBlocksTransfer()
  const [csvImportOpen, setCsvImportOpen] = useState(false)

  const exportCSV = () => {
    if (kind === 'templates') exportTemplatesCSV(data.textExpanders ?? [])
    else exportPlanCSV({ orderSets: data.planOrderSets, orderTags: data.planOrderTags, instructionTags: data.planInstructionTags })
  }

  const items: ContextMenuItem[] = [
    ...(hasData ? [
      { key: 'share', label: 'Share to chat', icon: MessageSquare, onAction: () => share(data, `my ${baseName}`) },
      { key: 'export-csv', label: 'Export CSV', icon: FileSpreadsheet, onAction: exportCSV },
    ] : []),
    { key: 'import-csv', label: 'Import CSV', icon: FileSpreadsheet, onAction: () => setCsvImportOpen(true) },
  ]

  const overlays = (
    <>
      <NoteBlocksCSVImportDrawer visible={csvImportOpen} onClose={() => setCsvImportOpen(false)} kind={kind} cardHost={cardHost} />
      {picker}
    </>
  )

  return { items, overlays }
}

export function NoteBlocksTransferMenu(props: Props) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null)
  const { items, overlays } = useNoteBlocksTransferItems(props)

  return (
    <>
      <span ref={triggerRef} className="inline-flex">
        <ActionButton
          icon={MoreHorizontal}
          label="Share or transfer CSV"
          onClick={() => setMenuRect(triggerRef.current?.getBoundingClientRect() ?? null)}
        />
      </span>

      <AnchoredMenu
        isOpen={!!menuRect}
        anchorRect={menuRect}
        onClose={() => setMenuRect(null)}
        layout="list"
        align="right"
        items={items}
      />

      {overlays}
    </>
  )
}
