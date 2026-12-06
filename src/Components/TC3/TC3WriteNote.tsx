import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ClipboardList, Copy, Share2 } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { OverlayActionMenu } from '@/Components/primitives/OverlayActionMenu'
import { AddFab } from '@/Components/primitives/AddFab'
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs'
import { Section, SectionCard } from '@/Components/primitives/Section'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { BarcodeDisplay } from '../Barcode'
import { copyText } from '../../Utilities/clipboardUtils'
import { emitCopied } from '../../lib/copyFeedback'
import { useTC3Store } from '../../stores/useTC3Store'
import { useAuthStore, selectIsAuthenticated } from '../../stores/useAuthStore'
import { useSavedNotesStore } from '../../stores/useSavedNotesStore'
import { SAVED_NOTES_CAP } from '../../lib/savedNotesDb'
import { formatTC3Note, formatMISTReport } from '../../Utilities/TC3Formatter'
import { encodeTC3Card } from '../../Utilities/tc3Codec'
import { encryptBarcode } from '../../Utilities/barcodeCodec'
import { TC3BodyDiagramSvg } from './TC3BodyDiagramSvg'
import { TC3NineLine } from './TC3NineLine'
import { orderByPriority, buildCasualtyStops } from './casualtyOrder'
import type { TC3Card } from '../../Types/TC3Types'
import type { UserTypes } from '../../Data/User'

function casualtyName(card: TC3Card): string {
  return [card.casualty.lastName, card.casualty.firstName].filter(Boolean).join(', ')
}

// ── Single-card section — owns its own encode/copy/share state ────────────

interface TC3CardSectionProps {
  card: TC3Card
  profile: UserTypes
  userId: string | undefined
  isAuthenticated: boolean
  /** Reports the encoded string up to the shell, for the header's save action. */
  onEncoded?: (text: string) => void
}

function TC3CardSection({ card, profile, userId, isAuthenticated, onEncoded }: TC3CardSectionProps) {
  const [encodedText, setEncodedText] = useState('')

  const noteText = useMemo(() => formatTC3Note(card, profile), [card, profile])
  const compactString = useMemo(() => encodeTC3Card(card, userId), [card, userId])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const encrypted = isAuthenticated ? await encryptBarcode(compactString) : null
      if (cancelled) return
      const next = encrypted ?? compactString
      setEncodedText(next)
      onEncoded?.(next)
    })()
    return () => { cancelled = true }
  }, [compactString, isAuthenticated, onEncoded])

  // Plain text — the card carries no rich flavor worth preserving.
  const handleCopy = (text: string, label?: string) => { void copyText(text, label) }

  const handleShare = async () => {
    if (!navigator.share) return
    try {
      await navigator.share({ title: 'TC3 Casualty Card', text: noteText })
    } catch {
      // User cancelled the share sheet — nothing to report.
    }
  }

  const hasMarkers = card.markers.length > 0

  // Corner actions self-consolidate via OverlayActionMenu: one action renders as
  // its own tile, several collapse behind a single ellipsis.
  const noteItems: ContextMenuItem[] = [
    { key: 'mist', label: 'Copy MIST handoff', icon: ClipboardList, onAction: () => handleCopy(formatMISTReport(card), 'MIST handoff copied') },
    { key: 'note', label: 'Copy note text', icon: Copy, onAction: () => handleCopy(noteText) },
  ]
  const encodedItems: ContextMenuItem[] = [
    { key: 'encoded', label: 'Copy encoded text', icon: Copy, onAction: () => handleCopy(encodedText) },
    ...(typeof navigator.share === 'function'
      ? [{ key: 'share', label: 'Share note', icon: Share2, onAction: () => { void handleShare() } }]
      : []),
  ]

  return (
    <div className="space-y-4">
      {/* Body diagram with markers */}
      {hasMarkers && (
        <Section title="Injury Diagram" className="">
          <SectionCard className="p-3">
            <TC3BodyDiagramSvg markers={card.markers} readOnly compact numbered />
          </SectionCard>
        </Section>
      )}

      {/* Note text */}
      <Section title="Note Preview" className="">
        <div className="relative">
          <OverlayActionMenu items={noteItems} shadow="sm" />
          <SectionCard>
            <pre className="px-4 pt-3 pb-4 text-tertiary text-[9pt] whitespace-pre-wrap">
              {noteText || 'No content'}
            </pre>
          </SectionCard>
        </div>
      </Section>

      {/* Encoded barcode */}
      <Section title="Encoded Note" className="">
        <div className="relative">
          <OverlayActionMenu items={encodedItems} shadow="sm" />
          <SectionCard>
            <div className="px-3 pt-3 pb-4">
              {encodedText && <BarcodeDisplay encodedText={encodedText} layout={encodedText.length > 300 ? 'col' : 'row'} />}
            </div>
          </SectionCard>
        </div>
      </Section>
    </div>
  )
}

const ALL_KEY = '__all__'

interface TC3AllSectionProps {
  entries: { card: TC3Card; heading: string }[]
  profile: UserTypes
}

function TC3AllSection({ entries, profile }: TC3AllSectionProps) {
  const noteText = useMemo(
    () => entries
      .map(({ card, heading }) => `=== ${heading} ===\n\n${formatTC3Note(card, profile)}`)
      .join('\n\n\n'),
    [entries, profile],
  )
  const mistText = useMemo(
    () => entries
      .map(({ card, heading }) => `=== ${heading} ===\n\n${formatMISTReport(card)}`)
      .join('\n\n\n'),
    [entries],
  )

  const handleShare = async () => {
    if (!navigator.share) return
    try {
      await navigator.share({ title: 'TC3 Casualty Cards', text: noteText })
    } catch {
      return
    }
  }

  const items: ContextMenuItem[] = [
    { key: 'mist', label: 'Copy all MIST handoffs', icon: ClipboardList, onAction: () => { void copyText(mistText, 'MIST handoffs copied') } },
    { key: 'note', label: 'Copy all note text', icon: Copy, onAction: () => { void copyText(noteText) } },
    ...(typeof navigator.share === 'function'
      ? [{ key: 'share', label: 'Share all notes', icon: Share2, onAction: () => { void handleShare() } }]
      : []),
  ]

  return (
    <Section title={`All Casualties (${entries.length})`} className="">
      <div className="relative">
        <OverlayActionMenu items={items} shadow="sm" />
        <SectionCard>
          <pre className="px-4 pt-3 pb-4 text-tertiary text-[9pt] whitespace-pre-wrap">
            {noteText || 'No content'}
          </pre>
        </SectionCard>
      </div>
    </Section>
  )
}

// ── Pane shell ────────────────────────────────────────────────────────────

interface TC3WriteNoteProps {
  isVisible: boolean
  onClose: () => void
  /** Preview a specific card (single, from queue) */
  card?: TC3Card
}

export const TC3WriteNote = memo(function TC3WriteNote({ isVisible, onClose, card: cardProp }: TC3WriteNoteProps) {
  const storeCard = useTC3Store((s) => s.card)
  const queue = useTC3Store((s) => s.casualtyQueue)
  const profile = useAuthStore((s) => s.profile)
  const userId = useAuthStore((s) => s.user?.id)
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const savedNotes = useSavedNotesStore((s) => s.notes)
  const saveNote = useSavedNotesStore((s) => s.save)
  const restoreFromQueue = useTC3Store((s) => s.restoreFromQueue)
  const [encoded, setEncoded] = useState('')
  const [showAll, setShowAll] = useState(false)
  const savedIdRef = useRef<string | undefined>(undefined)

  const singleCard = cardProp ?? storeCard

  // The live active card carries the casualty switcher.
  const isLiveActive = singleCard.id === storeCard.id

  // A different casualty is a different My Notes entry — never an update of the last.
  useEffect(() => { savedIdRef.current = undefined }, [singleCard.id, isVisible])

  useEffect(() => { setShowAll(false) }, [isVisible])

  const orderedCards = useMemo(
    () => orderByPriority([{ card: storeCard }, ...queue.map((q) => ({ card: q.card }))]).map((r) => r.card),
    [storeCard, queue],
  )

  const stops = useMemo(
    () => buildCasualtyStops(orderedCards).map((stop, i) => ({
      id: stop.id,
      code: stop.label,
      name: casualtyName(orderedCards[i]),
    })),
    [orderedCards],
  )

  const casualtyTabs = useMemo(
    () => [
      { key: ALL_KEY, label: 'All' },
      ...stops.map((s) => ({ key: s.id, label: [s.code, s.name].filter(Boolean).join(' · ') })),
    ],
    [stops],
  )

  const allEntries = useMemo(
    () => orderedCards.map((card, i) => ({
      card,
      heading: [stops[i]?.code, stops[i]?.name].filter(Boolean).join(' · '),
    })),
    [orderedCards, stops],
  )

  const pickCasualty = useCallback(
    (id: string) => {
      if (id === ALL_KEY) { setShowAll(true); return }
      setShowAll(false)
      if (id !== storeCard.id) restoreFromQueue(id)
    },
    [storeCard.id, restoreFromQueue],
  )

  const isUpdate = !!savedIdRef.current && savedNotes.some((n) => n.id === savedIdRef.current)
  const saveLabel = isUpdate
    ? 'Update My Notes'
    : savedNotes.length >= SAVED_NOTES_CAP ? 'Save to My Notes (replaces oldest)' : 'Save to My Notes'

  const handleSave = useCallback(async () => {
    if (!encoded) return
    const id = await saveNote({
      id: savedIdRef.current,
      userId: userId ?? null,
      kind: 'tc3',
      encodedText: encoded,
      symptomIcon: 'TC3',
      symptomText: 'TC3 Casualty Card',
      dispositionType: singleCard.evacuation.priority || '',
      dispositionText: singleCard.triage || 'Battle Injury',
    })
    if (!id) return
    savedIdRef.current = id
    emitCopied(isUpdate ? 'My Notes updated' : 'Saved to My Notes')
  }, [encoded, saveNote, userId, singleCard, isUpdate])

  const hasSwitcher = isLiveActive && stops.length > 1
  const allMode = showAll && hasSwitcher

  return (
    <PaneSurface
      isOpen={isVisible}
      onClose={onClose}
      title="TC3 note"
      width={480}
      maxHeight={90}
      desktopZIndex={70}
    >
      {hasSwitcher && (
        <div className="sticky top-0 z-10 px-4 pt-1 pb-1 border-b border-primary/6 bg-themewhite3/15 backdrop-blur-[18px] backdrop-saturate-[1.3]">
          <UnderlineTabs tabs={casualtyTabs} value={allMode ? ALL_KEY : singleCard.id} onChange={pickCasualty} ariaLabel="Casualty" />
        </div>
      )}

      <div className="px-4 py-3 space-y-4">
        {allMode ? (
          <>
            <TC3AllSection entries={allEntries} profile={profile} />

            <Section title="9-Line MEDEVAC" className="">
              <TC3NineLine card={singleCard} scope="all" />
            </Section>
          </>
        ) : (
          <>
            <TC3CardSection
              card={singleCard}
              profile={profile}
              userId={userId}
              isAuthenticated={isAuthenticated}
              onEncoded={setEncoded}
            />

            {/* Auto-derived 9-line MEDEVAC */}
            <Section title="9-Line MEDEVAC" className="">
              <TC3NineLine card={singleCard} />
            </Section>
          </>
        )}
      </div>

      {!!encoded && !allMode && (
        <div className="sticky bottom-4 z-10 flex justify-end px-4 pt-2 pointer-events-none">
          <AddFab icon={Check} label={saveLabel} onClick={() => { void handleSave() }} />
        </div>
      )}
    </PaneSurface>
  )
})
