import { memo, useMemo, useState } from 'react'
import { FileText, RotateCcw, Trash2, Check } from 'lucide-react'
import { useTC3Store } from '../../stores/useTC3Store'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { SwipeActionRow } from '@/Components/primitives/SwipeActionRow'
import { TintedCard } from '@/Components/primitives/TintedCard'
import { ListItemRow, RowMoreButton } from '@/Components/primitives/ListItemRow'
import { ROW_META } from '@/Components/primitives/rowDensity'
import { formatDtg } from '../../Utilities/propertyDates'
import type { TC3Card } from '../../Types/TC3Types'
import { orderByPriority, buildCasualtyStops, bandOf, BAND_META } from './casualtyOrder'

function casualtyName(card: TC3Card): string {
  return [card.casualty.lastName, card.casualty.firstName].filter(Boolean).join(', ')
}

/** Military date-time — 31OCT26 1423. */
function fmtDtgTime(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const t = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '')
  return `${formatDtg(iso)} ${t}`
}

function casualtyFace(card: TC3Card) {
  const meta = BAND_META[bandOf(card)] ?? BAND_META['']
  const mech = card.mechanism.types
    .map((t) => (t === 'Other' && card.mechanism.otherDescription ? card.mechanism.otherDescription : t))
    .join(', ')
  const note = [casualtyName(card) || 'Unknown', mech].filter(Boolean).join(' · ')
  const inj = card.casualty.dateTimeOfInjury
  const stamp = inj ? `Inj ${fmtDtgTime(inj)}` : `Since ${fmtDtgTime(card.createdAt)}`
  return { meta, note, stamp }
}

function CasualtyCard({ card, code, selected, onMore }: { card: TC3Card; code: string; selected: boolean; onMore?: (rect: DOMRect) => void }) {
  const { meta, note, stamp } = casualtyFace(card)
  return (
    <TintedCard
      selected={selected}
      onMore={onMore}
      tint={meta.tint}
      title={code}
      subtitle={card.casualty.battleRosterNo || undefined}
      note={note}
      footLeft={meta.label}
      footRight={stamp}
    />
  )
}

function CasualtyRailRow({ card, code, active = false, onMore }: { card: TC3Card; code: string; active?: boolean; onMore?: (rect: DOMRect) => void }) {
  const { meta, note, stamp } = casualtyFace(card)
  const top = 'text-[10pt] font-mono font-medium text-primary'
  return (
    <ListItemRow
      as="div"
      className={`px-4 py-2.5 cursor-pointer ${active ? 'bg-themeblue3/10' : 'hover:bg-primary/3'}`}
      center={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
          <span className={`${top} truncate`}>{code}</span>
          <span className={`${top} text-right`}>{card.casualty.battleRosterNo}</span>
          <span className={`${ROW_META} truncate`}>{meta.label} · {note}</span>
          <span className={`${ROW_META} font-mono text-right`}>{stamp}</span>
        </div>
      }
      right={
        (active || onMore) && (
          <span className="flex items-center gap-1 shrink-0">
            {active && <Check size={14} aria-label="Selected" className="text-themeblue2 shrink-0" />}
            {onMore && <RowMoreButton onMore={onMore} />}
          </span>
        )
      }
    />
  )
}

interface CasualtyListProps {
  /** Fired after a card is made active (mobile closes the sheet; desktop no-op). */
  onAfterSelect?: () => void
  /** 'pane' = desktop rail (tracking-board rail rows, fills height, own scroll); 'sheet' =
   *  mobile bottom sheet (full cards, the Sheet scrolls). Default 'pane'. */
  variant?: 'pane' | 'sheet'
}

export const CasualtyList = memo(function CasualtyList({ onAfterSelect, variant = 'pane' }: CasualtyListProps) {
  const card = useTC3Store((s) => s.card)
  const casualtyQueue = useTC3Store((s) => s.casualtyQueue)
  const restoreFromQueue = useTC3Store((s) => s.restoreFromQueue)
  const discardFromQueue = useTC3Store((s) => s.discardFromQueue)
  const discardActive = useTC3Store((s) => s.discardActive)
  const resetCard = useTC3Store((s) => s.resetCard)
  const openExportForCard = useTC3Store((s) => s.openExportForCard)

  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<{ cardId: string; rect: DOMRect } | null>(null)

  // Triage order: sort by evac-priority band, then creation time within a band.
  const all = useMemo(
    () =>
      orderByPriority([
        { card, isActive: true },
        ...casualtyQueue.map((e) => ({ card: e.card, isActive: false })),
      ]),
    [card, casualtyQueue],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return all
    return all.filter(({ card: c }) =>
      `${casualtyName(c) || 'unknown'} ${c.casualty.battleRosterNo}`.toLowerCase().includes(q))
  }, [all, query])

  // Evac-priority label (U1, P1, R2, …) per casualty — same convention as the slider.
  const labelById = useMemo(
    () => new Map(buildCasualtyStops(all.map(({ card: c }) => c)).map((s) => [s.id, s.label])),
    [all],
  )

  const handleSelect = (cardId: string, isActive: boolean) => {
    if (!isActive) restoreFromQueue(cardId)
    onAfterSelect?.()
  }

  const menuCard = menu ? all.find((a) => a.card.id === menu.cardId) : null
  const menuItems: ContextMenuItem[] = menuCard
    ? [
        { key: 'view', label: 'View note', icon: FileText, onAction: () => openExportForCard(menuCard.card) },
        {
          key: 'reset',
          label: 'Reset card',
          icon: RotateCcw,
          onAction: () => {
            if (!menuCard.isActive) restoreFromQueue(menuCard.card.id)
            resetCard()
          },
        },
        {
          key: 'discard',
          label: 'Discard',
          icon: Trash2,
          destructive: true,
          onAction: () => {
            if (menuCard.isActive) {
              discardActive()
              onAfterSelect?.()
            } else {
              discardFromQueue(menuCard.card.id)
            }
          },
        },
      ]
    : []

  const isPane = variant === 'pane'
  // Reveal surface under the swipe content — match the host so the tint reads the same.
  const surface = isPane ? 'bg-themewhite' : 'rounded-2xl'

  // In a sheet the Sheet's own fit-body is the scroll region (it has the iOS
  // scroll-region fix) — nesting a second capped scroller here fights it: the
  // sheet's overflow-hidden card clips the inner region before its cap is hit,
  // so rows past what fits are unreachable. Let the rows flow and the Sheet
  // scroll them. The pane keeps its own flex scroll.
  const bodyClass = variant === 'sheet' ? '' : 'flex-1 min-h-0 overflow-y-auto'

  return (
    <div className={`flex flex-col min-h-0${variant === 'pane' ? ' h-full' : ''}`}>
      {variant === 'pane' ? (
        <RailSearchRow value={query} onChange={setQuery} placeholder="Search casualties…" />
      ) : (
        <div className="shrink-0 px-3 pt-3 pb-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Search casualties…" />
        </div>
      )}

      <div className={bodyClass}>
        <div className={isPane ? 'py-1' : 'px-3 pt-1 pb-8 space-y-3'}>
          {filtered.map(({ card: c, isActive }) => {
            const code = labelById.get(c.id) ?? ''
            const onMore = (rect: DOMRect) => setMenu({ cardId: c.id, rect })
            return (
              <SwipeActionRow
                key={c.id}
                className={isPane ? undefined : 'rounded-2xl'}
                surfaceClassName={surface}
                onClick={() => handleSelect(c.id, isActive)}
                onLongPress={onMore}
              >
                {isPane
                  ? <CasualtyRailRow card={c} code={code} active={isActive} onMore={onMore} />
                  : <CasualtyCard card={c} code={code} selected={isActive} onMore={onMore} />}
              </SwipeActionRow>
            )
          })}
          {filtered.length === 0 && (
            <p className="px-4 py-6 text-center text-[10pt] text-tertiary">No casualties match.</p>
          )}
        </div>
      </div>

      {menu && menuCard && (
        <AnchoredMenu
          isOpen
          layout="list"
          anchorRect={menu.rect}
          onClose={() => setMenu(null)}
          items={menuItems}
          row={
            <div className={`${isPane ? 'rounded-xl bg-themewhite' : 'rounded-2xl'} overflow-hidden`}>
              {isPane
                ? <CasualtyRailRow card={menuCard.card} code={labelById.get(menuCard.card.id) ?? ''} active={menuCard.isActive} />
                : <CasualtyCard card={menuCard.card} code={labelById.get(menuCard.card.id) ?? ''} selected={menuCard.isActive} />}
            </div>
          }
        />
      )}
    </div>
  )
})
