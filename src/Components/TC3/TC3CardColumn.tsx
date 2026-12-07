import { memo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { AddFab } from '@/Components/primitives/AddFab'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { useIsMobile, useIsWide } from '../../Hooks/useIsMobile'
import { useTC3Store } from '../../stores/useTC3Store'
import type { TC3Card } from '../../Types/TC3Types'
import { CasualtyInfoForm } from './CasualtyInfoForm'
import { MechanismForm } from './MechanismForm'
import { BodyDiagram } from './BodyDiagram'
import { VitalsForm } from './VitalsForm'
import { NotesPanel } from './NotesPanel'

function isPopulated(card: TC3Card): boolean {
  return (
    card.markers.length > 0 ||
    card.medications.length > 0 ||
    card.vitals.length > 0 ||
    card.mechanism.types.length > 0 ||
    !!card.casualty.lastName ||
    !!card.casualty.firstName ||
    !!card.notes
  )
}

/**
 * The whole patient card as ONE scrollable column — the DD1380 front and back
 * merged (casualty · mechanism · body diagram · vitals · notes). Replaces the
 * old desktop 2-column grid and the mobile front/back wizard carousel; used by
 * TC3Drawer on both platforms. Export (Note & Barcode) is the bottom-right
 * advance FAB over a glass footer — the WriteNote NoteWizardFooter idiom.
 *
 * The Markers list and the Interventions list are both gone: the body diagram's
 * leader-line labels already name every pin, and treatment vs intervention is
 * differentiated on the marker itself.
 *
 * THREE LAYOUTS, NOT TWO. The side-by-side body pane only goes up at `lg`
 * (useIsWide) — at `md` the drawer's casualty rail already eats the width, so a
 * half-pane figure there was narrower than the forms beside it. md therefore
 * gets the same single column as mobile with the figure inline, and only the
 * mobile chrome (glass header clearance, safe-area padding, roster Sheet) stays
 * keyed to useIsMobile. There is no divider between the two lg panes: the body
 * pane's backdrop feathers in from its top and left edges instead, so the seam
 * is a fade rather than a rule.
 *
 * SURFACE: themewhite — the drawer's own surface, matching the roster rail and
 * the detail pane either side of it. It is NOT a canvas-coloured full-bleed
 * center like the map drawers (Property / MapOverlay); TC3 has no canvas, so a
 * canvas colour here just read as a darker column between two lighter panes.
 *
 * HEADER CLEARANCE: on mobile TC3Drawer floats a glass header, so the clearance
 * lives INSIDE this column rather than on the host wrapper — content has to
 * scroll UNDER the frosted band or the glass has nothing to blur and degrades
 * to a static bar. `--drawer-header-h` is only published while the header
 * floats, so the `0px` fallback makes it a no-op on desktop.
 */
export const TC3CardColumn = memo(function TC3CardColumn() {
  const card = useTC3Store((s) => s.card)
  const openExport = useTC3Store((s) => s.openExport)
  const [editingMarker, setEditingMarker] = useState<string | null>(null)
  const isMobile = useIsMobile()
  const twoPane = useIsWide()

  const hasData = isPopulated(card)

  const diagramProps = { editingMarkerId: editingMarker, onEditMarker: setEditingMarker }

  return (
    <div className="relative h-full flex bg-themewhite">
      <div className={`relative h-full flex flex-col min-w-0 ${twoPane ? 'w-[38%]' : 'w-full'}`}>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div
            className={`w-full px-3 space-y-6 ${hasData ? 'pb-28' : 'pb-4'}`}
            style={{ paddingTop: 'calc(var(--drawer-header-h, 0px) + 1rem)' }}
          >
            <CasualtyInfoForm />

            <MechanismForm />

            {!twoPane && (
              <div>
                <BodyDiagram {...diagramProps} />
              </div>
            )}

            <VitalsForm />

            <NotesPanel />

          </div>
        </div>
      </div>

      {twoPane && (
        <div className="w-[62%] min-w-0 h-full">
          <BodyDiagram {...diagramProps} fill />
        </div>
      )}

      {/* Export — advance FAB over a glass footer (WriteNote NoteWizardFooter idiom). */}
      {hasData && (
        <div
          className={`absolute bottom-0 inset-x-0 z-20 flex justify-end pointer-events-none pt-8 ${isMobile ? 'px-6' : 'px-4'}`}
          style={{ paddingBottom: isMobile ? 'max(1.5rem, calc(var(--sab, 0px) + 1.5rem))' : '1rem' }}
        >
          <GlassBand edge="bottom" className="inset-0" />
          <AddFab
            onClick={() => openExport()}
            icon={ChevronRight}
            label="Export note & barcode"
          />
        </div>
      )}
    </div>
  )
})
