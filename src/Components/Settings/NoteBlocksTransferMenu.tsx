import { useMemo, useRef, useState, type ReactNode } from 'react'
import { MessageSquare, FileSpreadsheet } from 'lucide-react'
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

  const latest = useRef({ data, baseName, kind })
  // eslint-disable-next-line react-hooks/refs
  latest.current = { data, baseName, kind }

  const items = useMemo<ContextMenuItem[]>(() => [
    ...(hasData ? [
      {
        key: 'share',
        label: 'Share to chat',
        icon: MessageSquare,
        onAction: () => share(latest.current.data, `my ${latest.current.baseName}`),
      },
      {
        key: 'export-csv',
        label: 'Export CSV',
        icon: FileSpreadsheet,
        onAction: () => {
          const { data: d, kind: k } = latest.current
          if (k === 'templates') exportTemplatesCSV(d.textExpanders ?? [])
          else exportPlanCSV({ orderSets: d.planOrderSets, orderTags: d.planOrderTags, instructionTags: d.planInstructionTags })
        },
      },
    ] : []),
    { key: 'import-csv', label: 'Import CSV', icon: FileSpreadsheet, onAction: () => setCsvImportOpen(true) },
  ], [hasData, share])

  const overlays = (
    <>
      <NoteBlocksCSVImportDrawer visible={csvImportOpen} onClose={() => setCsvImportOpen(false)} kind={kind} cardHost={cardHost} />
      {picker}
    </>
  )

  return { items, overlays }
}
