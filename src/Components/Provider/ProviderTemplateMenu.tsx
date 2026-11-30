import { Settings, Plus } from 'lucide-react'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useCsvActionsItems } from '../Settings/CsvActionsMenu'
import { exportProviderTemplatesCSV } from '../../Utilities/noteBlocksCSV'
import type { ProviderNoteTemplate, PlanOrderSet } from '../../Data/User'

export function ProviderTemplateMenu({
  templates,
  orderSets,
  onNew,
  variant,
}: {
  templates: ProviderNoteTemplate[]
  orderSets: PlanOrderSet[]
  onNew: (anchor: DOMRect) => void
  variant: 'gear' | 'ellipsis'
}) {
  const { items: csvItems, importDrawer } = useCsvActionsItems({
    kind: 'providerTemplates',
    hasData: templates.length > 0,
    onExportCsv: () => exportProviderTemplatesCSV(templates, orderSets),
  })

  const items: ContextMenuItem[] = [
    { key: 'new', label: 'New template', icon: Plus, onAction: () => onNew(new DOMRect()) },
    ...csvItems,
  ]

  return (
    <>
      {variant === 'gear'
        ? <HeaderMenuPill items={items} icon={Settings} label="Template actions" />
        : <HeaderMenuPill items={items} label="Template actions" side="left" />}
      {importDrawer}
    </>
  )
}
