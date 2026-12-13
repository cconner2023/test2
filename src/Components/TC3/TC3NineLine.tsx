import { memo, useCallback, useMemo, useState } from 'react'
import { Copy, Swords } from 'lucide-react'
import { MedevacCard, type MedevacLine } from '../Medevac/MedevacCard'
import { Section } from '@/Components/primitives/Section'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useTC3Store } from '../../stores/useTC3Store'
import {
  deriveMedevacFromTC3Cards,
  mergeMedevacOverrides,
} from '../../Utilities/medevacFromTC3'
import type { TC3Card } from '../../Types/TC3Types'
import { TC3NineLineEditor } from './TC3NineLineEditor'
import { copyText } from '../../Utilities/clipboardUtils'

interface TC3NineLineProps {
  card?: TC3Card
  scope?: 'card' | 'all'
}

function formatProjectionText(req: ReturnType<typeof deriveMedevacFromTC3Cards>): string {
  const lines: string[] = ['9-LINE MEDEVAC', '--------------']
  const l3 = (['A','B','C','D','E'] as const)
    .filter(p => (req.l3[p] ?? 0) > 0)
    .map(p => `${req.l3[p]}${p}`).join(', ') || '0'
  lines.push(`L1 - PICKUP SITE: ${req.l1 || '__________'}${req.l1d ? ` (${req.l1d})` : ''}`)
  lines.push(`L2 - RADIO: ${[req.l2f, req.l2c, req.l2s].filter(Boolean).join(' / ') || '__________'}`)
  lines.push(`L3 - PRECEDENCE: ${l3}`)
  lines.push(`L4 - EQUIPMENT: ${req.l4.join(', ')}`)
  lines.push(`L5 - PATIENT TYPE: ${req.l5l}L / ${req.l5a}A`)
  const wounds = (req.l6wounds ?? []).map(w => w.text).filter(Boolean).join('; ') || 'None documented'
  lines.push(`L6 - WOUNDS: ${wounds}`)
  lines.push(`L7 - MARKING: ${req.l7}${req.l7 === 'C' && req.l7c ? ` (${req.l7c})` : ''}${req.l7 === 'E' && req.l7o ? ` (${req.l7o})` : ''}`)
  const l8 = (['A','B','C','D','E'] as const)
    .filter(n => (req.l8[n] ?? 0) > 0)
    .map(n => `${req.l8[n]}${n}`).join(', ') || '__________'
  lines.push(`L8 - NATIONALITY: ${l8}`)
  lines.push(`L9 - TERRAIN: ${req.l9p || '__________'}`)
  return lines.join('\n')
}

export const TC3NineLine = memo(function TC3NineLine({ card, scope = 'card' }: TC3NineLineProps) {
  const [editorLine, setEditorLine] = useState<MedevacLine | null>(null)

  const activeCard = useTC3Store(s => s.card)
  const queue = useTC3Store(s => s.casualtyQueue)
  const overrides = useTC3Store(s => s.medevacOverrides)
  const setMedevacOverride = useTC3Store(s => s.setMedevacOverride)
  const pushBlankCasualties = useTC3Store(s => s.pushBlankCasualties)

  const isMascal = queue.length > 0

  const sessionCards = useMemo<TC3Card[]>(() => {
    const anchor = card ?? activeCard
    const queued = scope === 'all' ? queue.map(q => q.card) : []
    const seen = new Set<string>()
    return [anchor, ...queued].filter(c => {
      if (!c || seen.has(c.id)) return false
      seen.add(c.id)
      return true
    })
  }, [card, activeCard, queue, scope])

  const derived = useMemo(() => deriveMedevacFromTC3Cards(sessionCards), [sessionCards])
  const projection = useMemo(() => {
    const merged = mergeMedevacOverrides(derived, overrides)
    if (!isMascal) return merged
    return {
      ...merged,
      l3: derived.l3,
      l5l: derived.l5l,
      l5a: derived.l5a,
      l6wounds: derived.l6wounds,
      l8: derived.l8,
    }
  }, [derived, overrides, isMascal])

  const lockedLines = useMemo<MedevacLine[]>(
    () => (isMascal ? (projection.mode === 'peacetime' ? ['l3', 'l5', 'l6', 'l8'] : ['l3', 'l5', 'l8']) : []),
    [isMascal, projection.mode],
  )

  const handleLineClick = useCallback((line: MedevacLine) => {
    setEditorLine(line)
  }, [])

  const handleClose = useCallback(() => {
    setEditorLine(null)
  }, [])

  const handleL3Grow = useCallback((delta: number) => {
    const needed = (sessionCards.length + delta) - sessionCards.length
    if (needed > 0) pushBlankCasualties(needed)
  }, [sessionCards.length, pushBlankCasualties])

  if (sessionCards.length === 0) return null

  const l3Total = (['A','B','C','D','E'] as const).reduce((s, p) => s + (projection.l3[p] ?? 0), 0)
  const undercount = l3Total > 0 && l3Total < sessionCards.length

  const handleCopy = () => { void copyText(formatProjectionText(projection), '9-Line copied') }

  const wartime = projection.mode === 'wartime'
  const cornerItems: ContextMenuItem[] = [
    { key: 'copy', label: 'Copy 9-line text', icon: Copy, onAction: handleCopy },
    {
      key: 'mode',
      label: wartime ? 'Switch to peacetime' : 'Switch to wartime',
      icon: Swords,
      onAction: () => setMedevacOverride('mode', wartime ? 'peacetime' : 'wartime'),
    },
  ]

  return (
    <>
      <Section
        title="9-Line MEDEVAC"
        className=""
        action={<SectionMenu items={cornerItems} label="9-Line actions" />}
      >
        <MedevacCard data={projection} onLineClick={handleLineClick} lockedLines={lockedLines} />

        {undercount && (
          <p className="mt-2 text-[9pt] text-themeyellow px-3">
            L3 total ({l3Total}) is below the casualty count ({sessionCards.length}). Untriaged casualties aren't counted.
          </p>
        )}
      </Section>

      <TC3NineLineEditor
        isOpen={editorLine !== null}
        line={editorLine}
        data={projection}
        setOverride={setMedevacOverride}
        onL3GrowDelta={handleL3Grow}
        onClose={handleClose}
      />
    </>
  )
})
