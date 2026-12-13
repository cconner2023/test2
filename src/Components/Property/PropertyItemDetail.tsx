import { forwardRef, useImperativeHandle, useMemo, useRef, useState, useEffect } from 'react'
import { AlertTriangle, MoreHorizontal, Eye, Pencil, Trash2 } from 'lucide-react'
import { SectionHeader } from '@/Components/primitives/Section'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useIsMobile } from '../../Hooks/useIsMobile'
import type { LocalPropertyItem, LocalPropertyLocation, HolderInfo } from '../../Types/PropertyTypes'
import { expiryStatus } from '../../Types/PropertyTypes'
import { isLinContainer, groupAuthorized, fillersByLineKey, lineKeyOf, type AuthLine } from '../../Utilities/propertyAuthorized'
import { useAuthStore } from '../../stores/useAuthStore'
import { fetchItemLedger } from '../../lib/propertyService'
import { ItemTimeline, type ItemTimelineHandle } from '../Timeline/ItemTimeline'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { INSET } from '@/Components/primitives/rowDensity'

interface PropertyItemDetailProps {
  item: LocalPropertyItem
  locations: LocalPropertyLocation[]
  holders: Map<string, HolderInfo>
  items: LocalPropertyItem[]
  onViewComponent?: (item: LocalPropertyItem) => void
  onEditComponent?: (item: LocalPropertyItem) => void
  onDeleteComponent?: (item: LocalPropertyItem) => void
  onLocateFiller?: (item: LocalPropertyItem) => void
  cardHost?: CardMorphHost
}

export interface PropertyItemDetailHandle {
  openHistory: () => void
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null
  return (
    <div className={`flex justify-between items-baseline gap-4 ${INSET} py-2 border-b border-primary/5 last:border-b-0`}>
      <span className="text-[9pt] font-semibold text-tertiary tracking-widest uppercase shrink-0">{label}</span>
      <span className="text-[10pt] text-primary text-right min-w-0 break-words">{value}</span>
    </div>
  )
}

function ComponentLine({ line }: { line: AuthLine }) {
  return (
    <>
      <span className="block text-[10pt] text-primary truncate">{line.name}</span>
      {line.nomenclature && <span className="block text-[9pt] text-tertiary truncate">{line.nomenclature}</span>}
      {line.nsn && <span className="block text-[9pt] text-tertiary truncate">Material/NSN {line.nsn}</span>}
    </>
  )
}

const EXPIRY_LABELS = {
  expired: { label: 'EXPIRED', dot: 'bg-themeredred', text: 'text-themeredred' },
  expiring: { label: 'EXPIRING SOON', dot: 'bg-themeyellow', text: 'text-themeyellow' },
} as const

function WarnBadge({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1 text-[9pt] font-semibold tracking-wide uppercase px-2 py-1 rounded-full bg-themeredred text-themewhite shadow-sm">
      <AlertTriangle size={11} className="shrink-0" />
      {label}
    </span>
  )
}

export const PropertyItemDetail = forwardRef<PropertyItemDetailHandle, PropertyItemDetailProps>(function PropertyItemDetail(
  { item, locations, holders, items, onViewComponent, onEditComponent, onDeleteComponent, onLocateFiller, cardHost },
  ref,
) {
  const isMobile = useIsMobile()
  const timelineRef = useRef<ItemTimelineHandle | null>(null)
  useImperativeHandle(ref, () => ({ openHistory: () => timelineRef.current?.open() }), [])
  const currentUserId = useAuthStore(s => s.user?.id ?? null)

  const [outstanding, setOutstanding] = useState<{ key: string; label: string; qty: number }[]>([])
  useEffect(() => {
    if (item.is_serialized) { setOutstanding([]); return }
    let cancelled = false
    void (async () => {
      const rows = await fetchItemLedger(item.id)
      const byReceipt = new Map<string, typeof rows>()
      for (const r of rows) {
        if (!r.hand_receipt_id) continue
        const arr = byReceipt.get(r.hand_receipt_id) ?? []
        arr.push(r)
        byReceipt.set(r.hand_receipt_id, arr)
      }
      const qtyOf = (r: (typeof rows)[number]) => Math.max(1, r.quantity_delta ?? 1)
      const byHolder = new Map<string, { label: string; qty: number }>()
      for (const group of byReceipt.values()) {
        const down = group.filter((r) => r.action === 'sign_down')
        if (down.length === 0) continue
        const net =
          down.reduce((s, r) => s + qtyOf(r), 0) -
          group.filter((r) => r.action === 'sign_up').reduce((s, r) => s + qtyOf(r), 0)
        if (net <= 0) continue
        const head = down[0]
        const extName = head.notes?.split(' — ')[0]?.trim() || 'External recipient'
        const key = head.to_holder_id ?? `ext:${extName}`
        const label = head.to_holder_id ? holders.get(head.to_holder_id)?.displayName ?? 'Member' : extName
        const cur = byHolder.get(key) ?? { label, qty: 0 }
        cur.qty += net
        byHolder.set(key, cur)
      }
      if (!cancelled) setOutstanding([...byHolder.entries()].map(([key, v]) => ({ key, ...v })))
    })()
    return () => { cancelled = true }
  }, [item.id, item.is_serialized, item.quantity, holders])

  const location = item.location_id ? locations.find(l => l.id === item.location_id) : null
  const holder = item.current_holder_id ? holders.get(item.current_holder_id) : null

  const isMine = !!currentUserId && item.owner_user_id === currentUserId
  const ownerLabel = item.owner_user_id
    ? (isMine ? 'You' : holders.get(item.owner_user_id)?.displayName ?? 'Personal')
    : null
  const parentItem = item.parent_item_id ? items.find(i => i.id === item.parent_item_id) : null
  const subItems = items.filter(i => i.parent_item_id === item.id && !i.deleted_at && !i.turned_in_at)
  const isMissing = item.condition_code === 'missing'
  const expiry = expiryStatus(item.expiry_date ?? null)
  const isExpired = expiry === 'expired'
  const isLin = isLinContainer(item)
  const isDepleted = !item.is_serialized && item.quantity <= 0 && !isLin

  const authLines = useMemo(
    () => (isLin ? groupAuthorized(items).groups.find(g => g.skoId === item.id)?.lines ?? [] : null),
    [isLin, items, item.id],
  )
  const hasCompMenu = !!onViewComponent || !!onEditComponent || !!onDeleteComponent

  const fillers = useMemo(
    () => (item.quantity_authorized != null ? fillersByLineKey(items).get(lineKeyOf(item)) ?? [] : []),
    [item, items],
  )

  const [compMenu, setCompMenu] = useState<{ item: LocalPropertyItem; rect: DOMRect } | null>(null)

  const padX = INSET
  const rowPad = `${padX} ${isMobile ? 'py-3' : 'py-2.5'}`
  const rowCls = `flex items-center gap-3 ${rowPad} border-b border-primary/5 last:border-b-0`

  return (
    <div className="flex flex-col h-full">
      <div className="divide-y divide-themeblue3/10">
        {(isMissing || isDepleted || isExpired) && (
          <div className={`${rowPad} flex items-center gap-1.5 flex-wrap`}>
            {isMissing && <WarnBadge label="Missing" />}
            {isDepleted && <WarnBadge label="Depleted" />}
            {isExpired && <WarnBadge label="Expired" />}
          </div>
        )}

        <div className="py-1">
          {item.nomenclature && (
            <p className={`${padX} py-2 border-b border-primary/5 text-primary ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{item.nomenclature}</p>
          )}
          <DetailRow label="Material/NSN" value={item.nsn} />
          <DetailRow label="LIN" value={item.lin} />
          <DetailRow label="Serial" value={item.serial_number} />
          <DetailRow label="Qty" value={item.quantity > 1 ? String(item.quantity) : null} />
          <DetailRow label="Location" value={location?.name} />
          <DetailRow label="Holder" value={holder?.displayName} />
          <DetailRow label="Owner" value={ownerLabel} />
          <DetailRow label="Parent" value={parentItem?.name} />
          {item.expiry_date && (
            <div className={`flex justify-between items-baseline gap-4 ${INSET} py-2 border-b border-primary/5 last:border-b-0`}>
              <span className="text-[9pt] font-semibold text-tertiary tracking-widest uppercase shrink-0">Expires</span>
              <div className="flex items-center gap-1.5">
                {expiry === 'expiring' && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${EXPIRY_LABELS.expiring.dot}`} />}
                <span className={`text-[10pt] text-right truncate ${expiry === 'expiring' ? EXPIRY_LABELS.expiring.text : 'text-primary'}`}>
                  {item.expiry_date}
                  {expiry === 'expiring' && ` · ${EXPIRY_LABELS.expiring.label}`}
                </span>
              </div>
            </div>
          )}
        </div>

        {outstanding.length > 0 && (
          <div className={isMobile ? 'py-3' : 'py-2.5'}>
            <div className={padX}><SectionHeader>Signed out</SectionHeader></div>
            {outstanding.map(o => (
              <div key={o.key} className={`flex justify-between items-baseline gap-4 ${padX} py-1.5 border-b border-primary/5 last:border-b-0`}>
                <span className={`text-primary truncate ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{o.label}</span>
                <span className="text-[10pt] font-medium text-secondary shrink-0 tabular-nums">×{o.qty}</span>
              </div>
            ))}
          </div>
        )}

        {fillers.length > 0 && (
          <div>
            <div className={`${padX} ${isMobile ? 'pt-3' : 'pt-2.5'}`}>
              <SectionHeader>On hand</SectionHeader>
            </div>
            {fillers.map(f => {
              const fLoc = f.location_id ? locations.find(l => l.id === f.location_id) : null
              const fHolder = f.current_holder_id ? holders.get(f.current_holder_id) : null
              const place = fLoc?.name ?? fHolder?.displayName ?? 'Unplaced'
              const rowInner = (
                <>
                  <div className="min-w-0 flex-1">
                    <span className={`block text-primary truncate ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{f.name}</span>
                    {f.serial_number && <span className="block text-[9pt] text-tertiary truncate">{f.serial_number}</span>}
                    <span className="block text-[9pt] text-tertiary truncate">{place}</span>
                  </div>
                  <span className="text-[10pt] font-medium text-secondary shrink-0 tabular-nums">×{f.quantity}</span>
                </>
              )
              return onLocateFiller ? (
                <button key={f.id} type="button" onClick={() => onLocateFiller(f)} className={`w-full text-left hover:bg-secondary/5 transition-colors ${rowCls}`}>
                  {rowInner}
                </button>
              ) : (
                <div key={f.id} className={rowCls}>{rowInner}</div>
              )
            })}
          </div>
        )}

        {item.notes && (
          <div className={rowPad}>
            <SectionHeader>Notes</SectionHeader>
            <p className={`text-secondary whitespace-pre-wrap ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{item.notes}</p>
          </div>
        )}

        {authLines ? (
          authLines.length === 0 ? (
            <div className={rowPad}>
              <EmptyState title="No components" bordered={false} />
            </div>
          ) : (
          <div>
            <div className={`${padX} ${isMobile ? 'pt-3' : 'pt-2.5'}`}>
              <SectionHeader>Components</SectionHeader>
            </div>
            {authLines.map(l => {
                const comp = items.find(i => i.id === l.itemId)
                return (
                  <div key={l.itemId} className={`flex items-center gap-2 ${rowPad} border-b border-primary/5 last:border-b-0`}>
                    {onViewComponent ? (
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => comp && onViewComponent(comp)}>
                        <ComponentLine line={l} />
                      </button>
                    ) : (
                      <div className="min-w-0 flex-1"><ComponentLine line={l} /></div>
                    )}
                    <span className="text-[10pt] text-tertiary tabular-nums shrink-0">{l.onHand} / {l.authorizedBase}</span>
                    {hasCompMenu && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); comp && setCompMenu({ item: comp, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() }) }}
                        aria-label="Component actions"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all shrink-0"
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                  </div>
                )
              })}
          </div>
          )
        ) : subItems.length > 0 && (
          <div>
            <div className={`${padX} ${isMobile ? 'pt-3' : 'pt-2.5'}`}>
              <SectionHeader>Components</SectionHeader>
            </div>
            {subItems.map(sub => {
              const subLoc = sub.location_id ? locations.find(l => l.id === sub.location_id) : null
              const subHolder = sub.current_holder_id ? holders.get(sub.current_holder_id) : null
              const place = subLoc?.name ?? subHolder?.displayName ?? null
              return (
                <div key={sub.id} className={rowCls}>
                  <div className="min-w-0 flex-1">
                    <span className={`block text-primary truncate ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{sub.name}</span>
                    <span className="block text-[9pt] text-tertiary truncate">
                      {place ?? 'Unplaced'}
                      {sub.serial_number && <span> · {sub.serial_number}</span>}
                    </span>
                  </div>
                  <span className="text-[10pt] font-medium text-secondary shrink-0 tabular-nums">×{sub.quantity}</span>
                </div>
              )
            })}
          </div>
        )}

        <ItemTimeline
          ref={timelineRef}
          hideRow
          subjectId={item.id}
          clinicId={item.clinic_id}
          locations={locations}
          holders={holders}
          cardHost={cardHost}
          zIndex={isMobile ? 1300 : undefined}
        />
      </div>

      {compMenu && (
        <AnchoredMenu
          isOpen
          anchorRect={compMenu.rect}
          onClose={() => setCompMenu(null)}
          layout="list"
          align="right"
          items={[
            ...(onViewComponent ? [{ key: 'view', label: 'View', icon: Eye, onAction: () => onViewComponent(compMenu.item) } as ContextMenuItem] : []),
            ...(onEditComponent ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEditComponent(compMenu.item) } as ContextMenuItem] : []),
            ...(onDeleteComponent ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteComponent(compMenu.item) } as ContextMenuItem] : []),
          ]}
        />
      )}

      <div className={isMobile ? 'h-16 shrink-0' : 'h-8 shrink-0'} />
    </div>
  )
})
