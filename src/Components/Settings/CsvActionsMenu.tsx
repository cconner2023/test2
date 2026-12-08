import { useMemo, useRef, useState, type ReactNode } from 'react'
import { FileSpreadsheet } from 'lucide-react'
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

  const latestExport = useRef(onExportCsv)
  // eslint-disable-next-line react-hooks/refs
  latestExport.current = onExportCsv

  const items = useMemo<ContextMenuItem[]>(() => [
    ...(hasData ? [{ key: 'export-csv', label: 'Export CSV', icon: FileSpreadsheet, onAction: () => latestExport.current() }] : []),
    { key: 'import-csv', label: 'Import CSV', icon: FileSpreadsheet, onAction: () => setImportOpen(true) },
  ], [hasData])

  const importDrawer = <NoteBlocksCSVImportDrawer visible={importOpen} onClose={() => setImportOpen(false)} kind={kind} />

  return { items, importDrawer }
}
