import { useState } from 'react'
import { clusterLabel } from '../../../Utilities/clusterLabel'
import { Users } from 'lucide-react'
import { useEchelonSummaries } from '../../../Hooks/useEchelonSummaries'
import { ChildClinicRosterSheet } from './ChildClinicRosterSheet'
import { PageSectionHeader } from '@/Components/primitives/Section'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { RowMoreButton } from '@/Components/primitives/ListItemRow'
import { TileGrid } from '../SettingsPage'

export function SubordinateClustersManager({
  clinicId,
  isSupervisor,
  currentUserId,
  onSelectChild,
  activeChildId,
}: {
  clinicId: string | null
  isSupervisor: boolean
  currentUserId: string | null
  onSelectChild?: (child: { id: string; name: string }) => void
  activeChildId?: string | null
}) {
  const { cards } = useEchelonSummaries(clinicId, isSupervisor)
  const [openChild, setOpenChild] = useState<{ id: string; name: string } | null>(null)
  const [menu, setMenu] = useState<{ rect: DOMRect; child: { id: string; name: string } } | null>(null)
  if (cards.length === 0) return null

  const handleOpen = (child: { id: string; name: string }) => {
    if (onSelectChild) onSelectChild(child)
    else setOpenChild(child)
  }

  return (
    <section>
      <PageSectionHeader>Subordinate Clusters</PageSectionHeader>
      <div className="rounded-xl bg-themewhite2 overflow-hidden">
        <div className="p-2">
          <TileGrid>
            {cards.map((card) => (
              <div
                key={card.clinicId}
                data-list-row
                className={`w-full flex items-center gap-3 py-2 px-2 rounded-lg hover:bg-secondary/5 transition-all ${
                  card.clinicId === activeChildId ? 'bg-themeblue3/8' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleOpen({ id: card.clinicId, name: card.clinicName })}
                  className="flex-1 min-w-0 text-left active:scale-95 transition-transform"
                >
                  <p className="text-sm font-medium text-primary truncate">
                    {clusterLabel(card.clinicId, card.clinicName)}
                    <span className="text-tertiary font-normal"> · {card.medicCount} personnel</span>
                  </p>
                </button>
                <RowMoreButton
                  onMore={(rect) => setMenu({ rect, child: { id: card.clinicId, name: card.clinicName } })}
                />
              </div>
            ))}
          </TileGrid>
        </div>
      </div>

      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        layout="list"
        align="right"
        items={menu ? [
          { key: 'roster', label: 'View roster', icon: Users, onAction: () => handleOpen(menu.child) },
        ] : []}
        onClose={() => setMenu(null)}
      />

      {!onSelectChild && openChild && (
        <ChildClinicRosterSheet
          clinicId={openChild.id}
          clinicName={openChild.name}
          currentUserId={currentUserId}
          onClose={() => setOpenChild(null)}
        />
      )}
    </section>
  )
}
