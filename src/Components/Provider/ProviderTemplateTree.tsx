import { useMemo, useRef, useState } from 'react'
import { Eye, Pencil, Trash2, MoreHorizontal, FileInput, LayoutTemplate } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { EmptyState } from '@/Components/primitives/EmptyState'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { liftPressHandlers, type LiftPressState } from '../liftPress'
import type { ProviderNoteTemplate } from '../../Data/User'

interface ProviderTemplateTreeProps {
  templates: ProviderNoteTemplate[]
  searchQuery?: string
  activeTemplateId?: string | null
  onSelect: (template: ProviderNoteTemplate) => void
  onView?: (template: ProviderNoteTemplate) => void
  onEdit?: (template: ProviderNoteTemplate) => void
  onDelete?: (template: ProviderNoteTemplate) => void
  onNew?: () => void
}

export function templateFieldPreview(t: ProviderNoteTemplate): string {
  return [
    (t.hpiExpanderAbbrs?.length || t.hpiExpanderAbbr || t.hpiText) ? 'HPI' : null,
    t.peBlockKeys?.length ? `PE (${t.peBlockKeys.length})` : (t.peExpanderAbbrs?.length || t.peExpanderAbbr || t.peText) ? 'PE' : null,
    (t.assessmentExpanderAbbrs?.length || t.assessmentExpanderAbbr || t.assessmentText) ? 'Assess' : null,
    (t.planExpanderAbbrs?.length || t.planExpanderAbbr || t.planOrderSetId || t.planText) ? 'Plan' : null,
  ].filter(Boolean).join(' · ') || 'Empty template'
}

export function ProviderTemplateTree({
  templates,
  searchQuery,
  activeTemplateId,
  onSelect,
  onView,
  onEdit,
  onDelete,
  onNew,
}: ProviderTemplateTreeProps) {
  const q = (searchQuery ?? '').trim().toLowerCase()
  const shown = useMemo(() => {
    if (!q) return templates
    return templates.filter(t =>
      t.name.toLowerCase().includes(q) || templateFieldPreview(t).toLowerCase().includes(q),
    )
  }, [templates, q])

  const pressRef = useRef<LiftPressState | null>(null)
  const [menu, setMenu] = useState<{ template: ProviderNoteTemplate; rect: DOMRect } | null>(null)

  if (shown.length === 0) {
    const narrowed = templates.length > 0
    return (
      <EmptyState
        variant="surface"
        icon={<LayoutTemplate className="w-6 h-6" />}
        title={narrowed
          ? 'No matches'
          : onNew
            ? 'No note templates exist yet. Tap to add one'
            : 'No note templates exist yet'}
        onTap={narrowed ? undefined : onNew}
        className="w-full py-10"
      />
    )
  }

  const ellipsisCls = 'w-7 h-7 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all shrink-0'

  return (
    <div className="flex flex-col py-1">
      {shown.map((t) => {
        const isActive = activeTemplateId === t.id
        const press = liftPressHandlers((snap) => setMenu({ template: t, rect: snap.rect }), pressRef)
        return (
          <div
            key={t.id}
            role="button"
            tabIndex={0}
            data-tmpl-row
            className={`group flex items-center gap-2 py-2 pl-4 pr-4 transition-colors cursor-pointer border-l-2 ${
              isActive
                ? 'bg-themeblue3/8 border-l-themeblue3'
                : 'hover:bg-secondary/5 border-l-transparent'
            }`}
            onClick={() => { if (pressRef.current?.fired) return; onSelect(t) }}
            onKeyDown={(e) => { if (e.key === 'Enter') onSelect(t) }}
            {...press}
          >
            <p className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">{t.name}</p>
            <button
                onClick={(e) => {
                  e.stopPropagation()
                  const row = (e.currentTarget as HTMLElement).closest('[data-tmpl-row]') as HTMLElement | null
                  if (row) setMenu({ template: t, rect: row.getBoundingClientRect() })
                }}
                aria-label="Template actions"
                className={ellipsisCls}
              >
                <MoreHorizontal size={15} />
              </button>
          </div>
        )
      })}

      {/* Place · View · Edit · Delete — lifted context menu (ellipsis / right-click / long-press) */}
      {menu && (() => {
        const t = menu.template
        const items: ContextMenuItem[] = [
          { key: 'place', label: 'Place', icon: FileInput, onAction: () => onSelect(t) },
          ...(onView ? [{ key: 'view', label: 'View', icon: Eye, onAction: () => onView(t) }] : []),
          ...(onEdit ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEdit(t) }] : []),
          ...(onDelete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDelete(t) }] : []),
        ]
        return (
          <AnchoredMenu
            isOpen
            layout="list"
            anchorRect={menu.rect}
            items={items}
            onClose={() => setMenu(null)}
          />
        )
      })()}
    </div>
  )
}
