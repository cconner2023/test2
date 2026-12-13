import { useState, useMemo, useRef, useEffect, forwardRef, useImperativeHandle, type RefObject } from 'react'
import { MapPin, FileText, RotateCcw, Pencil, Trash2 } from 'lucide-react'
import { TreeRow, TreeRowCount } from '@/Components/primitives/TreeRow'
import { createPortal } from 'react-dom'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useHandReceiptActions } from '../../Hooks/useHandReceiptActions'
import type { ReceiptItem, HandReceiptData } from '../../Hooks/useHandReceipts'
import { ROOT_LOCATION_NAME, TURN_IN_ZONE_NAME, type HandReceipt } from '../../Types/PropertyTypes'

export interface Da2062DetailHandle {
  openMenu: (anchor: DOMRect) => void
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

interface Da2062DetailProps {
  receipt: HandReceipt
  clinicId: string
  itemsById: HandReceiptData['itemsById']
  locationNameById: HandReceiptData['locationNameById']
  membersById: HandReceiptData['membersById']
  refetch: HandReceiptData['refetch']
  onLocateItem: (item: ReceiptItem) => void
  onReprint: (r: HandReceipt) => void
  onEdit?: () => void
  drawerRef?: RefObject<HTMLElement | null>
  signInIntent?: string | null
}

export const Da2062Detail = forwardRef<Da2062DetailHandle, Da2062DetailProps>(
  function Da2062Detail(
    { receipt, clinicId, itemsById, locationNameById, membersById, refetch, onLocateItem, onReprint, onEdit, drawerRef, signInIntent },
    ref,
  ) {
    const {
      pendingSignIn,
      setPendingSignIn,
      confirmSignIn,
      pendingDelete,
      setPendingDelete,
      confirmDelete,
      busyId,
    } = useHandReceiptActions({ clinicId, itemsById, membersById, refetch })

    const [menuAnchor, setMenuAnchor] = useState<{ rect: DOMRect } | null>(null)
    useImperativeHandle(ref, () => ({
      openMenu: (anchor: DOMRect) => setMenuAnchor({ rect: anchor }),
    }), [])

    const returned = receipt.status === 'returned'
    const busy = busyId === receipt.handReceiptId

    const appliedIntent = useRef<string | null>(null)
    useEffect(() => {
      if (!signInIntent || appliedIntent.current === signInIntent) return
      appliedIntent.current = signInIntent
      setPendingSignIn(receipt)
    }, [signInIntent, receipt, setPendingSignIn])

    const zoneOptions = useMemo(
      () =>
        [...locationNameById.entries()]
          .filter(([, name]) => name !== ROOT_LOCATION_NAME && name !== TURN_IN_ZONE_NAME)
          .map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      [locationNameById],
    )

    const menuItems: ContextMenuItem[] = [
      ...(!returned && onEdit
        ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: onEdit } as ContextMenuItem]
        : []),
      ...(!returned
        ? [{ key: 'signin', label: 'Sign in', icon: RotateCcw, onAction: () => setPendingSignIn(receipt) } as ContextMenuItem]
        : []),
      { key: 'print', label: 'Print 2062', icon: FileText, onAction: () => onReprint(receipt) },
      { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => setPendingDelete(receipt) },
    ]

    return (
      <div className="flex flex-col h-full py-3 gap-2">
        <div className="flex flex-col py-1">
          {receipt.entries.map((e) => {
            const item = itemsById.get(e.item_id)
            const qty = Math.max(1, e.quantity_delta ?? 1)
            return (
              <TreeRow
                key={e.id}
                title={item?.name ?? 'Unknown item'}
                sub={[item?.serial_number ? `S/N ${item.serial_number}` : item?.nsn]}
                trailing={<TreeRowCount>×{qty}</TreeRowCount>}
                onTap={() => item && onLocateItem(item)}
              />
            )
          })}
        </div>

        {menuAnchor && (
          <AnchoredMenu
            isOpen
            anchorRect={menuAnchor.rect}
            onClose={() => setMenuAnchor(null)}
            layout="list"
            align="left"
            items={menuItems}
          />
        )}

        {(() => {
          const signIn = (
            <PaneSurface
              isOpen={!!pendingSignIn}
              onClose={() => setPendingSignIn(null)}
              title="Sign in — place where?"
              width={320}
              loading={busy}
            >
              <button
                onClick={() => confirmSignIn()}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-left border-b border-primary/6 active:bg-themeblue2/5"
              >
                <RotateCcw size={13} className="text-themeblue3 shrink-0" />
                <span className="flex-1 min-w-0 text-sm text-primary truncate">Leave where it is</span>
              </button>
              {zoneOptions.map((z) => (
                <button
                  key={z.id}
                  onClick={() => confirmSignIn(z.id)}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-left border-b border-primary/6 last:border-b-0 active:bg-themeblue2/5"
                >
                  <MapPin size={13} className="text-tertiary shrink-0" />
                  <span className="flex-1 min-w-0 text-sm text-primary truncate">{z.name}</span>
                </button>
              ))}
            </PaneSurface>
          )
          const host = drawerRef?.current
          return host ? createPortal(signIn, host) : signIn
        })()}

        <ConfirmDialog
          visible={!!pendingDelete}
          title="Delete this hand receipt?"
          subtitle={
            pendingDelete
              ? `Removes the 2062 and all ${pendingDelete.entries.length} item record(s) + their timeline entries. Items return to the property book.`
              : ''
          }
          confirmLabel="Delete"
          variant="danger"
          zIndex={1500}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      </div>
    )
  },
)

export function da2062DetailSubtitle(r: HandReceipt): string {
  return `${formatDate(r.recordedAt)} · ${r.status === 'returned' ? 'Returned' : 'Signed out'}`
}
