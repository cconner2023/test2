import { useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, FileSpreadsheet } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { NoteBlocksCSVImportDrawer } from './NoteBlocksCSVImportDrawer'
import type { NoteBlocksCSVKind } from '../../Utilities/noteBlocksCSV'

interface Props {
  kind: NoteBlocksCSVKind
  onExportCsv: () => void
  hasData: boolean
}

export function useCsvActionsItems({ kind, onExportCsv, hasData }: Props): { items: ContextMenuItem[]; importDrawer: ReactNode } {
  const [importOpen, setImportOpen] = useState(false)

  const items: ContextMenuItem[] = [
    ...(hasData ? [{ key: 'export-csv', label: 'Export CSV', icon: FileSpreadsheet, onAction: onExportCsv }] : []),
    { key: 'import-csv', label: 'Import CSV', icon: FileSpreadsheet, onAction: () => setImportOpen(true) },
  ]

  const importDrawer = <NoteBlocksCSVImportDrawer visible={importOpen} onClose={() => setImportOpen(false)} kind={kind} />

  return { items, importDrawer }
}

export function CsvActionsMenu(props: Props) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null)
  const { items, importDrawer } = useCsvActionsItems(props)

  return (
    <>
      <span ref={triggerRef} className="inline-flex">
        <ActionButton
          icon={MoreHorizontal}
          label="Import or export CSV"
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
      {importDrawer}
    </>
  )
}
