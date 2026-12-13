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
