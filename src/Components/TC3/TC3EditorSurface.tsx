import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, type LucideIcon } from 'lucide-react'
import { useIsMobile } from '../../Hooks/useIsMobile'
import type { ContextMenuAction } from '@/Components/primitives/ContextMenu'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { TextInput } from '@/Components/primitives/FormInputs'
import { PaneHeader } from '@/Components/primitives/PaneHeader'
import { insetScope } from '@/Components/primitives/rowDensity'
import { useTC3Detail } from './TC3DetailContext'
import { useEscBackout } from '../../Hooks/useEscBackout'

type Props = {
  isOpen: boolean
  onClose: () => void
  title?: string
  preview?: ReactNode | ((filter: string, clearFilter: () => void) => ReactNode)
  children?: ReactNode
  actions?: ContextMenuAction[]
  headerActions?: ReactNode
  footer?: ReactNode
  searchPlaceholder?: string
  searchPrefix?: ReactNode
  headerCard?: ReactNode
  supplemental?: ReactNode
  onAdd?: (value: string) => void
  addPlaceholder?: string
  addPrefix?: ReactNode
  saveAction?: { icon?: LucideIcon; label: string; onAction: () => void }
}

export function TC3EditorSurface(props: Props) {
  const isMobile = useIsMobile()
  const detail = useTC3Detail()

  const { isOpen, onClose } = props

  const id = useId()
  const holdsCard = !isMobile && !!detail && detail.activeId === id

  useEscBackout(holdsCard && isOpen, onClose)

  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const claimDetail = detail?.claimDetail
  const releaseDetail = detail?.releaseDetail
  useEffect(() => {
    if (isMobile || !claimDetail || !releaseDetail || !isOpen) return
    claimDetail(id, () => closeRef.current())
    return () => releaseDetail(id)
  }, [isMobile, claimDetail, releaseDetail, isOpen, id])

  const body = useEditorBody(props)

  const { saveAction } = props

  const saveClosePills = (
    <>
      {saveAction && (
        <PillButton
          icon={saveAction.icon ?? Check}
          iconSize={16}
          accent="success"
          onClick={saveAction.onAction}
          label={saveAction.label}
        />
      )}
      <PillButton icon={X} iconSize={16} onClick={onClose} label="Close" />
    </>
  )

  if (!isMobile && detail) {
    if (!isOpen || !holdsCard || !detail.paneRef.current) return null
    return createPortal(
      <div className="flex flex-col flex-1 min-h-0">
        <PaneHeader
          leading={<LeftAction actions={props.actions} onClose={onClose} />}
          title={props.title}
          actions={
            <div className="flex items-center gap-2 shrink-0">
              {props.headerActions}
              <HeaderPill>{saveClosePills}</HeaderPill>
            </div>
          }
        />
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${insetScope(!!props.actions?.some((a) => a.icon))}`}>{body}</div>
      </div>,
      detail.paneRef.current,
    )
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      title={props.title ?? ''}
      zIndex={1200}
      maxHeight={60}
      leading={<LeftAction actions={props.actions} onClose={onClose} />}
      rightContent={props.headerActions ? <div className="flex items-center gap-2">{props.headerActions}</div> : undefined}
      actions={
        saveAction ? (
          <PillButton
            icon={saveAction.icon ?? Check}
            accent="success"
            onClick={saveAction.onAction}
            label={saveAction.label}
          />
        ) : undefined
      }
    >
      {body}
    </PaneSurface>
  )
}

function LeftAction({ actions = [], onClose }: { actions?: Props['actions']; onClose: () => void }) {
  const items = (actions ?? []).filter((a) => a.icon)
  if (items.length === 0) return null
  return (
    <HeaderPill>
      {items.map((a) => (
        <PillButton
          key={a.key}
          icon={a.icon!}
          iconSize={16}
          label={a.label}
          variant={a.variant === 'danger' ? 'danger' : 'default'}
          onClick={() => {
            if (a.closesOnAction === false) {
              a.onAction()
            } else {
              onClose()
              setTimeout(a.onAction, 320)
            }
          }}
        />
      ))}
    </HeaderPill>
  )
}

function useEditorBody({
  isOpen,
  preview,
  children,
  searchPlaceholder,
  searchPrefix,
  onAdd,
  addPlaceholder = 'New item...',
  addPrefix,
  headerCard,
  supplemental,
  footer,
}: Props): ReactNode {
  const [filter, setFilter] = useState('')
  const [addValue, setAddValue] = useState('')

  useEffect(() => {
    if (isOpen) {
      setFilter('')
      setAddValue('')
    }
  }, [isOpen])

  const content = preview
    ? typeof preview === 'function'
      ? preview(filter, () => setFilter(''))
      : preview
    : children

  const handleAdd = () => {
    const trimmed = addValue.trim()
    if (!trimmed || !onAdd) return
    onAdd(trimmed)
    setAddValue('')
  }

  return (
    <div className="pb-2">
      {headerCard}

      {searchPlaceholder && preview && (
        <div className="border-b border-tertiary/10 px-3 py-2 flex items-center gap-1.5">
          {searchPrefix}
          <div className="flex-1 min-w-0">
            <SearchInput value={filter} onChange={setFilter} placeholder={searchPlaceholder} />
          </div>
        </div>
      )}

      {content}

      {onAdd && (
        <div className="flex items-center gap-2 px-3 py-2.5 border-t border-tertiary/10">
          {addPrefix}
          <div className="flex-1">
            <TextInput
              bare
              value={addValue}
              onChange={setAddValue}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
              placeholder={addPlaceholder}
            />
          </div>
          {addValue.trim() && (
            <button
              type="button"
              onClick={handleAdd}
              className="w-9 h-9 rounded-full flex items-center justify-center active:scale-95 transition-all shrink-0 bg-themegreen/15"
              aria-label="Add"
            >
              <Check size={16} className="text-themegreen" />
            </button>
          )}
        </div>
      )}

      {supplemental}
      {footer && <div className="px-3 pt-2">{footer}</div>}
    </div>
  )
}
