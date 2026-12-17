import { Check, ChevronLeft } from 'lucide-react'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'

export type DetailMode = 'view' | 'edit' | 'create'

export function DetailHeaderActions({ mode, canSave, onSave, onBack, items }: {
  mode: DetailMode
  canSave: boolean
  onSave: () => void
  onBack: () => void
  items: ContextMenuItem[]
}) {
  if (mode === 'view') {
    return items.length > 0 ? <HeaderPill><OverlayHeaderMenu items={items} /></HeaderPill> : null
  }
  const save = canSave && <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={onSave} />
  if (mode === 'create') return save ? <HeaderPill>{save}</HeaderPill> : null
  return (
    <HeaderPill multi={!!save}>
      <PillButton icon={ChevronLeft} iconSize={18} label="Back" onClick={onBack} />
      {save}
    </HeaderPill>
  )
}
