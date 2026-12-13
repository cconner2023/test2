import { useState, useMemo, useCallback, useRef, type ReactNode } from 'react'
import {
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  Eye,
  Pencil,
  Trash2,
  FileText,
  RotateCcw,
  PackageMinus,
} from 'lucide-react'
import type { ReceiptItem, HandReceiptData } from '../../Hooks/useHandReceipts'
import type { TurnInFold } from '../../Utilities/handReceipts'
import { useRecentPropertyActivity } from '../../Hooks/useRecentPropertyActivity'
import { useLongPress } from '../../Hooks/useLongPress'
import { pmcsOpened } from '../../lib/pmcsFold'
import { auditRowParts, docOf } from '../Timeline/auditPresent'
import type { SelectedRecord } from './PropertyRecordDetail'
import { SectionHeader } from '@/Components/primitives/Section'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { expiryStatus, type HandReceipt, type CustodyLedgerEntry, type TurnInDoc } from '../../Types/PropertyTypes'
import { formatDtg as formatDate } from '../../Utilities/propertyDates'
import type { AuditEvent } from '../../lib/auditTypes'
import { SkeletonRows } from '@/Components/primitives/Skeleton'

export interface PendingTurnIn {
  docIds: string[]
  entries: CustodyLedgerEntry[]
}

function CustodyCard({
  active,
  onTap,
  menuItems = [],
  openMenu,
  onOpenMenu,
  trailing,
  children,
}: {
  active?: boolean
  onTap: () => void
  menuItems?: ContextMenuItem[]
  openMenu?: (rect: DOMRect, items: ContextMenuItem[]) => void
  onOpenMenu?: (rect: DOMRect) => void
  trailing?: ReactNode
  children: ReactNode
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const hasMenu = !!onOpenMenu || menuItems.length > 0
  const openFromRow = useCallback(() => {
    if (!rowRef.current) return
    const rect = rowRef.current.getBoundingClientRect()
    if (onOpenMenu) onOpenMenu(rect)
    else if (menuItems.length && openMenu) openMenu(rect, menuItems)
  }, [onOpenMenu, openMenu, menuItems])
  const { isPressing, ...longPress } = useLongPress(openFromRow)
  return (
    <div
      ref={rowRef}
      onContextMenu={hasMenu ? (e) => { e.preventDefault(); e.stopPropagation(); openFromRow() } : undefined}
      {...(hasMenu ? longPress : {})}
      className={`w-full flex items-center gap-3 px-4 py-3 transition-colors ${isPressing ? 'opacity-60' : ''} ${active ? 'bg-themeblue2/8' : ''}`}
    >
      <button onClick={onTap} className="flex-1 min-w-0 text-left active:opacity-70">
        {children}
      </button>
      {trailing}
      {hasMenu && (
        <button
          type="button"
          aria-label="More actions"
          onClick={(e) => {
            e.stopPropagation()
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
            if (onOpenMenu) onOpenMenu(rect)
            else if (openMenu) openMenu(rect, menuItems)
          }}
          className="shrink-0 -mr-1 p-1 text-tertiary active:scale-90 transition-transform"
        >
          <MoreHorizontal size={16} />
        </button>
      )}
    </div>
  )
}

type MetaField = { text: string; className?: string }

function identityMeta(item: ReceiptItem, locationName?: string): MetaField[] {
  const meta: MetaField[] = []
  if (item.nsn) meta.push({ text: item.nsn })
  if (locationName) meta.push({ text: locationName })
  if (item.serial_number) meta.push({ text: `S/N ${item.serial_number}`, className: 'text-primary font-medium' })
  if (item.expiry_date) {
    const exp = expiryStatus(item.expiry_date)
    meta.push({
      text: formatDate(item.expiry_date),
      className:
        exp === 'expired'
          ? 'text-themeredred font-medium'
          : exp === 'expiring'
            ? 'text-themeyellow font-medium'
            : undefined,
    })
  }
  return meta
}

function ItemIdentity({
  title,
  qty,
  aside,
  meta,
  detail,
}: {
  title: string
  qty?: number
  aside?: string
  meta: MetaField[]
  detail?: string
}) {
  return (
    <>
      <p className="text-sm text-primary line-clamp-3">
        <span className="font-medium">{title}</span>
        {qty != null && <span className="text-secondary font-normal"> ×{qty}</span>}
        {aside && (
          <span className="text-secondary font-normal">
            <span className="mx-1 text-tertiary/50">·</span>
            {aside}
          </span>
        )}
      </p>
      {meta.length > 0 && (
        <p className="text-[10pt] text-secondary line-clamp-3 mt-0.5">
          {meta.map((m, i) => (
            <span key={i} className={m.className}>
              {i > 0 && <span className="mx-1 text-tertiary/50 font-normal">·</span>}
              {m.text}
            </span>
          ))}
        </p>
      )}
      {detail && <p className="text-[9pt] text-tertiary truncate mt-0.5">{detail}</p>}
    </>
  )
}

function hasDoc(e: AuditEvent): boolean {
  return !!docOf(e)
}

interface CustodyPanelProps {
  clinicId: string
  receipts: HandReceiptData['receipts']
  itemsById: HandReceiptData['itemsById']
  locationNameById: HandReceiptData['locationNameById']
  membersById: HandReceiptData['membersById']
  loading: HandReceiptData['loading']
  onLocateItem: (item: ReceiptItem) => void
  onSelectReceipt: (r: HandReceipt) => void
  onSelectRecord: (record: SelectedRecord) => void
  onOpenItemMenu?: (item: ReceiptItem, rect: DOMRect) => void
  onEditReceipt?: (r: HandReceipt) => void
  onSignInReceipt?: (r: HandReceipt) => void
  onPrintReceipt?: (r: HandReceipt) => void
  onDeleteReceipt?: (r: HandReceipt) => void
  onDeleteRecord?: (e: AuditEvent) => void
  turnIns: TurnInFold
  onSelectTurnIn?: () => void
  onCompleteTurnIn?: (turnIn: PendingTurnIn) => void
  onRemoveTurnIn?: (turnIn: PendingTurnIn) => void
  onViewTurnIn?: (doc: TurnInDoc) => void
  onDeleteTurnIn?: (doc: TurnInDoc) => void
  turnInZoneOpen?: boolean
  selectedReceiptId?: string | null
  selectedRecordId?: string | null
}

export function CustodyPanel({
  clinicId,
  receipts,
  itemsById,
  locationNameById,
  membersById,
  loading,
  onLocateItem,
  onSelectReceipt,
  onSelectRecord,
  onOpenItemMenu,
  onEditReceipt,
  onSignInReceipt,
  onPrintReceipt,
  onDeleteReceipt,
  onDeleteRecord,
  turnIns,
  onSelectTurnIn,
  onCompleteTurnIn,
  onRemoveTurnIn,
  onViewTurnIn,
  onDeleteTurnIn,
  turnInZoneOpen,
  selectedReceiptId,
  selectedRecordId,
}: CustodyPanelProps) {
  const [menu, setMenu] = useState<{ rect: DOMRect; items: ContextMenuItem[] } | null>(null)
  const openMenu = useCallback((rect: DOMRect, items: ContextMenuItem[]) => setMenu({ rect, items }), [])

  const openItemMenu = useCallback(
    (item: ReceiptItem | undefined): ((rect: DOMRect) => void) | undefined =>
      item && onOpenItemMenu ? (rect) => onOpenItemMenu(item, rect) : undefined,
    [onOpenItemMenu],
  )
  const activity = useRecentPropertyActivity(clinicId)
  const { pmcsEvents, dispatchEvents, usageEvents } = useMemo(() => {
    const pmcsEvents: AuditEvent[] = []
    const dispatchEvents: AuditEvent[] = []
    const usageEvents: AuditEvent[] = []
    for (const e of activity) {
      if (e.eventType === 'pmcs.clear') pmcsEvents.push(e)
      else if (e.eventType === 'item.expended') usageEvents.push(e)
      else dispatchEvents.push(e)
    }
    return { pmcsEvents, dispatchEvents, usageEvents }
  }, [activity])

  const expiredItems = useMemo(() => {
    const rows: { item: ReceiptItem; status: 'expired' | 'expiring' }[] = []
    for (const item of itemsById.values()) {
      if (item.turned_in_at) continue
      const status = expiryStatus(item.expiry_date)
      if (status) rows.push({ item, status })
    }
    rows.sort((a, b) => (a.item.expiry_date ?? '').localeCompare(b.item.expiry_date ?? ''))
    return rows
  }, [itemsById])

  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['__signed_out__', '__turnin__', '__usage__', '__expired__', '__pmcs__', '__dispatch__']),
  )
  const toggle = useCallback((key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const outstanding = useMemo(() => receipts.filter((r) => r.status !== 'returned'), [receipts])

  const entryIdentity = (entries: CustodyLedgerEntry[], extraMeta: MetaField[] = []) => {
    const first = entries[0]
    const item = first ? itemsById.get(first.item_id) : undefined
    const more = entries.length - 1
    return {
      title: `${item?.name ?? 'Item'}${more > 0 ? ` · +${more} more` : ''}`,
      qty: Math.max(1, first?.quantity_delta ?? 1),
      meta: [
        ...(item ? identityMeta(item, item.location_id ? locationNameById.get(item.location_id) : undefined) : []),
        ...extraMeta,
      ],
    }
  }

  const receiptDetail = (r: HandReceipt): string =>
    [membersById.get(r.recordedBy)?.displayName, r.recipientLabel, formatDate(r.recordedAt)]
      .filter(Boolean)
      .join(' · ')

  const renderReceiptCard = (r: HandReceipt) => {
    const items: ContextMenuItem[] = [{ key: 'view', label: 'View', icon: Eye, onAction: () => onSelectReceipt(r) }]
    if (onEditReceipt) items.push({ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEditReceipt(r) })
    if (onSignInReceipt) items.push({ key: 'signin', label: 'Sign in', icon: RotateCcw, onAction: () => onSignInReceipt(r) })
    if (onPrintReceipt) items.push({ key: 'print', label: 'Print 2062', icon: FileText, onAction: () => onPrintReceipt(r) })
    if (onDeleteReceipt) items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteReceipt(r) })
    return (
      <CustodyCard
        key={r.handReceiptId}
        active={selectedReceiptId === r.handReceiptId}
        onTap={() => onSelectReceipt(r)}
        menuItems={items}
        openMenu={openMenu}
      >
        <ItemIdentity {...entryIdentity(r.entries)} detail={receiptDetail(r)} />
      </CustodyCard>
    )
  }

  const activityName = (e: AuditEvent): string =>
    e.subjectType === 'item'
      ? itemsById.get(e.subjectId)?.name ?? 'Item'
      : locationNameById.get(e.subjectId) ?? 'Vehicle'

  const detailOf = (e: AuditEvent): string => {
    const p = e.payload ?? {}
    switch (e.eventType) {
      case 'pmcs.clear': {
        const who = typeof p.operator === 'string' && p.operator ? p.operator : null
        const n = pmcsOpened(e).length
        const faults = n > 0 ? `${n} fault${n === 1 ? '' : 's'}` : 'No faults'
        return [who, formatDate(e.occurredAt), faults].filter(Boolean).join(' · ')
      }
      case 'dispatch.opened': {
        const op = typeof p.operator === 'string' && p.operator ? p.operator : null
        const exp = typeof p.exp_date === 'string' ? `exp ${formatDate(p.exp_date)}` : null
        return [op, exp].filter(Boolean).join(' · ') || 'Dispatched'
      }
      case 'dispatch.closed':
        return 'Returned'
      case 'item.expended': {
        const who = membersById.get(e.actorId ?? '')?.displayName ?? null
        return [who, formatDate(e.occurredAt)].filter(Boolean).join(' · ')
      }
      default:
        return e.eventType
    }
  }

  const activityStamp = (e: AuditEvent): string => {
    const returned = e.payload?.returned_at
    return formatDate(e.eventType === 'dispatch.closed' && typeof returned === 'string' ? returned : e.occurredAt)
  }

  const eventMeta = (e: AuditEvent): MetaField[] => {
    const p = e.payload ?? {}
    const meta: MetaField[] = []
    switch (e.eventType) {
      case 'pmcs.clear': {
        if (typeof p.fuelLevel === 'number') meta.push({ text: `Fuel ${p.fuelLevel}%` })
        if (typeof p.mileage === 'number') meta.push({ text: `${p.mileage.toLocaleString()} mi` })
        if (typeof p.operator === 'string' && p.operator) meta.push({ text: p.operator })
        if (typeof p.mechanic === 'string' && p.mechanic) meta.push({ text: `Mech ${p.mechanic}` })
        const n = pmcsOpened(e).length
        meta.push({
          text: n > 0 ? `${n} fault${n === 1 ? '' : 's'}` : 'No faults',
          className: n > 0 ? 'text-themeredred font-medium' : undefined,
        })
        break
      }
      case 'dispatch.opened': {
        if (typeof p.odo_out === 'number') meta.push({ text: `${p.odo_out.toLocaleString()} mi` })
        if (typeof p.tc === 'string' && p.tc) meta.push({ text: `TC ${p.tc}` })
        if (typeof p.operator === 'string' && p.operator) meta.push({ text: `Driver ${p.operator}` })
        if (typeof p.exp_date === 'string') {
          meta.push({
            text: `exp ${formatDate(p.exp_date)}`,
            className: expiryStatus(p.exp_date) === 'expired' ? 'text-themeredred font-medium' : undefined,
          })
        }
        break
      }
      case 'dispatch.closed': {
        meta.push({ text: 'Returned' })
        if (typeof p.odo_in === 'number') meta.push({ text: `${p.odo_in.toLocaleString()} mi` })
        break
      }
    }
    return meta
  }

  const renderActivityCard = (e: AuditEvent) => {
    const { Icon, tint } = auditRowParts(e)
    const active = selectedRecordId === e.id
    const subject = e.subjectType === 'item' ? itemsById.get(e.subjectId) : undefined
    const kind = e.eventType === 'pmcs.clear' ? 'PMCS' : e.eventType === 'dispatch.closed' ? 'Return' : 'Dispatch'
    const open = () =>
      onSelectRecord({
        event: e,
        title: `${kind} ${activityStamp(e)}`,
        label: activityName(e),
        Icon,
        tint,
        detail: detailOf(e),
      })
    const items: ContextMenuItem[] = [{ key: 'view', label: 'View', icon: Eye, onAction: open }]
    if (onDeleteRecord) items.push({ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteRecord(e) })
    return (
      <CustodyCard
        key={e.id}
        active={active}
        onTap={open}
        menuItems={items}
        openMenu={openMenu}
        trailing={hasDoc(e) ? <FileText size={14} className="text-themeblue2 shrink-0" /> : undefined}
      >
        <ItemIdentity
          title={activityName(e)}
          aside={activityStamp(e)}
          meta={[
            ...(subject ? identityMeta(subject, subject.location_id ? locationNameById.get(subject.location_id) : undefined) : []),
            ...eventMeta(e),
          ]}
        />
      </CustodyCard>
    )
  }

  const renderUsageCard = (e: AuditEvent) => {
    const item = itemsById.get(e.subjectId)
    const qty = typeof e.payload?.quantity_delta === 'number' ? e.payload.quantity_delta : 1
    return (
      <CustodyCard
        key={e.id}
        onTap={() => item && onLocateItem(item)}
        onOpenMenu={openItemMenu(item)}
      >
        <ItemIdentity
          title={activityName(e)}
          qty={qty}
          meta={item ? identityMeta(item, item.location_id ? locationNameById.get(item.location_id) : undefined) : []}
          detail={detailOf(e)}
        />
      </CustodyCard>
    )
  }

  const renderExpiredCard = ({ item }: { item: ReceiptItem; status: 'expired' | 'expiring' }) => (
    <CustodyCard key={item.id} onTap={() => onLocateItem(item)} onOpenMenu={openItemMenu(item)}>
      <ItemIdentity
        title={item.name}
        qty={item.quantity}
        meta={identityMeta(item, item.location_id ? locationNameById.get(item.location_id) : undefined)}
      />
    </CustodyCard>
  )

  const pending = useMemo<PendingTurnIn | null>(() => {
    const entries = turnIns.pending.filter((e) => !!e.hand_receipt_id)
    if (entries.length === 0) return null
    return { docIds: [...new Set(entries.map((e) => e.hand_receipt_id!))], entries }
  }, [turnIns.pending])

  const renderPendingTurnInCard = (turnIn: PendingTurnIn) => {
    const items: ContextMenuItem[] = []
    if (onSelectTurnIn) items.push({ key: 'view', label: 'View', icon: Eye, onAction: () => onSelectTurnIn() })
    if (onCompleteTurnIn) items.push({ key: 'complete', label: 'Complete turn-in', icon: PackageMinus, onAction: () => onCompleteTurnIn(turnIn) })
    if (onRemoveTurnIn) items.push({ key: 'remove', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onRemoveTurnIn(turnIn) })
    return (
      <CustodyCard
        key="__pending_turnin__"
        active={!!turnInZoneOpen}
        onTap={() => onSelectTurnIn?.()}
        menuItems={items}
        openMenu={openMenu}
      >
        <ItemIdentity {...entryIdentity(turnIn.entries)} />
      </CustodyCard>
    )
  }

  const renderTurnInDocCard = (doc: TurnInDoc) => {
    const items: ContextMenuItem[] = [
      ...(onViewTurnIn ? [{ key: 'view', label: 'View DA 3161', icon: FileText, onAction: () => onViewTurnIn(doc) }] : []),
      ...(onDeleteTurnIn ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteTurnIn(doc) }] : []),
    ]
    return (
      <CustodyCard key={doc.turnInDocId} onTap={() => onViewTurnIn?.(doc)} menuItems={items} openMenu={openMenu}>
        <ItemIdentity {...entryIdentity(doc.entries, [{ text: `Turned in ${formatDate(doc.recordedAt)}` }])} />
      </CustodyCard>
    )
  }

  const emptyLine = (text: string) => (
    <p className="text-[9pt] text-tertiary italic px-4 py-1">{text}</p>
  )

  const renderGroup = (key: string, title: string, body: ReactNode, empty = false) => {
    const open = expanded.has(key)
    return (
      <div>
        <button
          type="button"
          onClick={() => toggle(key)}
          className="w-full flex items-center gap-1.5 mb-2 px-4 text-left"
        >
          {open ? (
            <ChevronDown size={14} className="text-tertiary/50 shrink-0" />
          ) : (
            <ChevronRight size={14} className="text-tertiary/50 shrink-0" />
          )}
          <SectionHeader>{title}</SectionHeader>
        </button>
        {open &&
          (empty ? body : <div className="divide-y divide-primary/5">{body}</div>)}
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      <div className="pt-1 pb-4 space-y-4">

        {renderGroup(
          '__dispatch__',
          'Dispatch',
          dispatchEvents.length > 0 ? dispatchEvents.map(renderActivityCard) : emptyLine('Nothing this week.'),
          dispatchEvents.length === 0,
        )}

        {renderGroup(
          '__pmcs__',
          'PMCS',
          pmcsEvents.length > 0 ? pmcsEvents.map(renderActivityCard) : emptyLine('Nothing this week.'),
          pmcsEvents.length === 0,
        )}

        {renderGroup(
          '__signed_out__',
          'Signed Out',
          outstanding.length > 0
            ? outstanding.map(renderReceiptCard)
            : loading ? <SkeletonRows count={2} /> : emptyLine('Nothing signed out.'),
          outstanding.length === 0 && !loading,
        )}

        {renderGroup(
          '__turnin__',
          'Turn-In',
          pending || turnIns.history.length > 0 ? (
            <>
              {pending && renderPendingTurnInCard(pending)}
              {turnIns.history.map(renderTurnInDocCard)}
            </>
          ) : loading ? (
            <SkeletonRows count={1} />
          ) : (
            emptyLine('Nothing turned in.')
          ),
          !pending && turnIns.history.length === 0 && !loading,
        )}

        {renderGroup(
          '__expired__',
          'Expired',
          expiredItems.length > 0 ? expiredItems.map(renderExpiredCard) : emptyLine('Nothing expiring.'),
          expiredItems.length === 0,
        )}

        {renderGroup(
          '__usage__',
          'Usage',
          usageEvents.length > 0 ? usageEvents.map(renderUsageCard) : emptyLine('Nothing expended this week.'),
          usageEvents.length === 0,
        )}
      </div>

      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        items={menu?.items ?? []}
        layout="list"
        align="right"
        onClose={() => setMenu(null)}
      />
    </div>
  )
}
