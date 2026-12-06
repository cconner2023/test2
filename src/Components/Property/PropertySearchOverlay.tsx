import { useMemo, type ReactNode } from 'react'
import { FolderClosed, User, MapPin } from 'lucide-react'
import { SearchDropdownCard, SearchDropdownGroup } from '@/Components/primitives/SearchDropdown'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import type { LocalPropertyItem, LocalPropertyLocation, HolderInfo, HandReceipt } from '../../Types/PropertyTypes'
import { expiryStatus } from '../../Types/PropertyTypes'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../../Utilities/propertyAuthorized'
import type { ReceiptItem } from '../../Hooks/useHandReceipts'

interface PropertySearchOverlayProps {
  isVisible: boolean
  /** Current query — typed into the header's SearchInput. */
  value: string
  items: LocalPropertyItem[]
  locations: LocalPropertyLocation[]
  holders?: Map<string, HolderInfo>
  onSelectItem: (item: LocalPropertyItem) => void
  onOpenLocation: (loc: LocalPropertyLocation) => void
  /** DA 2062 hand receipts folded into the results (dev-gated). A receipt matches
   *  by recipient OR by any of its items (name / serial / nsn). */
  receipts?: HandReceipt[]
  receiptItemsById?: Map<string, ReceiptItem>
  showReceipts?: boolean
  /** Tap an item inside a receipt group — surfaces it on the map + opens its detail. */
  onSelectReceiptItem?: (item: ReceiptItem) => void
}

const RESULT_ROW = 'px-4 py-2 hover:bg-themewhite2 active:bg-themewhite2 transition-colors'

function Count({ n }: { n: number }) {
  return <span className="text-[9pt] text-tertiary">{n}</span>
}

function ResultIcon({ held, placed }: { held: boolean; placed?: ReactNode }) {
  return (
    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${held ? 'bg-themeblue3/10' : 'bg-tertiary/8'}`}>
      {held ? <User size={16} className="text-themeblue2" /> : placed}
    </div>
  )
}

export function PropertySearchOverlay({
  isVisible,
  value,
  items,
  locations,
  holders,
  onSelectItem,
  onOpenLocation,
  receipts = [],
  receiptItemsById,
  showReceipts = false,
  onSelectReceiptItem,
}: PropertySearchOverlayProps) {
  const locationNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const loc of locations) map.set(loc.id, loc.name)
    return map
  }, [locations])

  const q = value.trim().toLowerCase()
  const isSearching = q.length > 0

  const locationResults = useMemo(() => {
    if (!isSearching) return []
    return locations
      .filter(l => l.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 30)
  }, [locations, isSearching, q])

  const itemResults = useMemo(() => {
    if (!isSearching) return []
    return items
      .filter((i) => {
        // Off-the-books rows never surface. Abstract authorized "targets" (tracked, no
        // location) have no physical item to route to, so skip them too — but real physical
        // stock DOES surface even when it's a sub-component parented under a LIN.
        if (i.deleted_at || i.turned_in_at) return false
        if (isLinContainer(i)) return false
        if (isAuthTarget(i)) return false
        if (isZoneShadow(i)) return false
        const holder = i.current_holder_id ? holders?.get(i.current_holder_id) : null
        const locName = i.location_id ? locationNameMap.get(i.location_id) : null
        return (
          i.name.toLowerCase().includes(q) ||
          !!i.nomenclature?.toLowerCase().includes(q) ||
          !!i.nsn?.toLowerCase().includes(q) ||
          !!i.lin?.toLowerCase().includes(q) ||
          !!i.serial_number?.toLowerCase().includes(q) ||
          !!i.notes?.toLowerCase().includes(q) ||
          !!holder?.displayName.toLowerCase().includes(q) ||
          !!locName?.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [items, isSearching, q, holders, locationNameMap])

  const receiptResults = useMemo(() => {
    if (!isSearching || !showReceipts) return []
    return receipts.filter((r) => {
      if (r.recipientLabel.toLowerCase().includes(q)) return true
      return r.entries.some((e) => {
        const it = receiptItemsById?.get(e.item_id)
        return (
          !!it?.name?.toLowerCase().includes(q) ||
          !!it?.serial_number?.toLowerCase().includes(q) ||
          !!it?.nsn?.toLowerCase().includes(q)
        )
      })
    })
  }, [receipts, receiptItemsById, isSearching, showReceipts, q])

  if (!isVisible) return null

  const itemInitials = (name: string) => {
    const words = name.trim().split(/\s+/)
    return words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : name.slice(0, 2).toUpperCase()
  }

  const formatReceiptDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

  const formatExpiryDate = (iso: string) =>
    new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' })

  const nothing = locationResults.length === 0 && itemResults.length === 0 && receiptResults.length === 0

  return (
    <SearchDropdownCard ariaLabel="Property search results">
      {!isSearching ? (
        <div className="px-4 py-6 text-center">
          <p className="text-[10pt] text-primary">Type to search</p>
          <p className="text-[9pt] text-tertiary mt-1">Items, serials, locations or holders</p>
        </div>
      ) : nothing ? (
        <div className="px-4 py-6 text-center">
          <p className="text-[10pt] text-primary">No results for "{value.trim()}"</p>
          <p className="text-[9pt] text-tertiary mt-1">Try a serial, NSN or zone name</p>
        </div>
      ) : (
        <>
          {locationResults.length > 0 && (
            <SearchDropdownGroup title="Locations" trailing={<Count n={locationResults.length} />}>
              {locationResults.map((loc) => (
                <ListItemRow
                  key={loc.id}
                  onClick={() => onOpenLocation(loc)}
                  className={RESULT_ROW}
                  left={<ResultIcon held={!!loc.holder_user_id} placed={<FolderClosed size={16} className="text-tertiary" />} />}
                  center={<span className="block text-[10pt] font-medium text-primary truncate">{loc.name}</span>}
                />
              ))}
            </SearchDropdownGroup>
          )}

          {itemResults.length > 0 && (
            <SearchDropdownGroup title="Items" trailing={<Count n={itemResults.length} />}>
              {itemResults.map((item) => {
                const exp = expiryStatus(item.expiry_date ?? null)
                const meta: { text: string; className?: string }[] = []
                // Serial number leads — it's the primary physical identifier for a
                // serialized item, and the same `S/N …` form the sign-out rows use.
                if (item.serial_number) meta.push({ text: `S/N ${item.serial_number}`, className: 'text-primary font-medium' })
                if (item.nsn) meta.push({ text: `Material/NSN ${item.nsn}` })
                if (item.lin) meta.push({ text: `LIN ${item.lin}` })
                meta.push({ text: `Qty ${item.quantity}` })
                if (item.expiry_date) {
                  meta.push({
                    text: `Exp ${formatExpiryDate(item.expiry_date)}`,
                    className: exp === 'expired'
                      ? 'text-themeredred font-medium'
                      : exp === 'expiring'
                        ? 'text-themeyellow font-medium'
                        : undefined,
                  })
                }
                return (
                  <ListItemRow
                    key={item.id}
                    onClick={() => onSelectItem(item)}
                    className={RESULT_ROW}
                    left={<ResultIcon held={!!item.current_holder_id} placed={<MapPin size={16} className="text-tertiary" />} />}
                    center={
                      <>
                        <p className="text-[10pt] text-primary truncate">
                          <span className="font-medium">{item.name}</span>
                          {item.nomenclature && (
                            <span className="text-secondary font-normal"> {item.nomenclature}</span>
                          )}
                        </p>
                        {meta.length > 0 && (
                          <p className="text-[9pt] text-secondary truncate mt-0.5">
                            {meta.map((m, idx) => (
                              <span key={idx} className={m.className}>
                                {idx > 0 && <span className="mx-1 text-tertiary/50 font-normal">·</span>}
                                {m.text}
                              </span>
                            ))}
                          </p>
                        )}
                      </>
                    }
                  />
                )
              })}
            </SearchDropdownGroup>
          )}

          {receiptResults.map((r) => (
            <SearchDropdownGroup
              key={r.handReceiptId}
              title={r.recipientLabel}
              trailing={<span className="text-[9pt] text-tertiary">{formatReceiptDate(r.recordedAt)}</span>}
            >
              {r.entries.map((e) => {
                const it = receiptItemsById?.get(e.item_id)
                const subtitle = it?.serial_number
                  ? `S/N ${it.serial_number}`
                  : it?.nsn
                    ? `Material/NSN ${it.nsn}`
                    : null
                return (
                  <ListItemRow
                    key={e.id}
                    onClick={() => it && onSelectReceiptItem?.(it)}
                    className={RESULT_ROW}
                    left={
                      <div className="w-9 h-9 rounded-xl bg-themeblue3/10 flex items-center justify-center shrink-0">
                        <span className="text-[9pt] font-semibold text-themeblue2">{itemInitials(it?.name ?? '?')}</span>
                      </div>
                    }
                    center={
                      <>
                        <p className="text-[10pt] font-medium text-primary truncate">{it?.name ?? 'Unknown item'}</p>
                        {subtitle && <p className="text-[9pt] text-secondary truncate mt-0.5">{subtitle}</p>}
                      </>
                    }
                    right={<MapPin size={14} className="text-tertiary shrink-0" />}
                  />
                )
              })}
            </SearchDropdownGroup>
          ))}
        </>
      )}
    </SearchDropdownCard>
  )
}
