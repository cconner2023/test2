import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Users, Plus, Download, X } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { Sheet } from '@/Components/primitives/Sheet'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { useTC3Store } from '../../stores/useTC3Store'
import { TC3CardColumn } from './TC3CardColumn'
import { CasualtyList } from './CasualtyList'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { orderByPriority, buildCasualtyStops } from './casualtyOrder'
import { TC3DetailContext, type TC3DetailValue } from './TC3DetailContext'

interface TC3DrawerProps {
  isVisible: boolean
  onClose: () => void
}

export const TC3Drawer = memo(function TC3Drawer({ isVisible, onClose }: TC3DrawerProps) {
  const isMobile = useIsMobile()
  const [rosterOpen, setRosterOpen] = useState(false)

  const card = useTC3Store((s) => s.card)
  const casualtyQueue = useTC3Store((s) => s.casualtyQueue)
  const pushToQueue = useTC3Store((s) => s.pushToQueue)
  const restoreFromQueue = useTC3Store((s) => s.restoreFromQueue)
  const openExportForCards = useTC3Store((s) => s.openExportForCards)

  const rosterCount = casualtyQueue.length + 1
  const isMASCAL = rosterCount > 1

  const sliderStops = useMemo(
    () =>
      buildCasualtyStops(
        orderByPriority([{ card }, ...casualtyQueue.map((e) => ({ card: e.card }))]).map((r) => r.card),
      ),
    [card, casualtyQueue],
  )
  const handleSliderSelect = useCallback(
    (id: string) => {
      if (id !== card.id) restoreFromQueue(id)
    },
    [card.id, restoreFromQueue],
  )

  const paneRef = useRef<HTMLDivElement>(null)
  const [detailCount, setDetailCount] = useState(0)
  const registerDetail = useCallback(
    (open: boolean) => setDetailCount((c) => Math.max(0, c + (open ? 1 : -1))),
    [],
  )
  const detailOpen = detailCount > 0
  const detailValue = useMemo<TC3DetailValue>(() => ({ paneRef, registerDetail }), [registerDetail])

  const allCards = useMemo(
    () =>
      [card, ...casualtyQueue.map((e) => e.card)].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [card, casualtyQueue],
  )

  const handleNew = () => {
    pushToQueue()
    if (isMobile) setRosterOpen(false)
  }

  const handleExportAll = () => {
    openExportForCards(allCards)
    if (isMobile) setRosterOpen(false)
  }

  const rosterActions = (
    <>
      <PillButton icon={Plus} onClick={handleNew} label="New casualty" />
      {isMASCAL && <PillButton icon={Download} onClick={handleExportAll} label="Export all" />}
    </>
  )

  const header = isMobile
    ? {
        title: 'TC3',
        leftContent: (
          <HeaderPill>
            <PillButton icon={Users} onClick={() => setRosterOpen(true)} label="Casualties" />
          </HeaderPill>
        ),
        hideDefaultClose: true,
      }
    : {
        title: 'TC3',
        hideDefaultClose: true,
        rightContent: (
          <HeaderPill>
            {rosterActions}
            <PillButton icon={X} onClick={onClose} label="Close" />
          </HeaderPill>
        ),
      }

  return (
    <TC3DetailContext.Provider value={detailValue}>
      <BaseDrawer
        isVisible={isVisible}
        onClose={onClose}
        mobilePanel
        fullHeight="95dvh"
        header={header}
        glassHeader={isMobile}
        scrollDisabled
      >
        {isMobile ? (
          <div className="relative h-full">
            <TC3CardColumn />
            {isMASCAL && (
              <BottomIsland
                glass
                stops={sliderStops}
                activeId={card.id}
                onSelect={handleSliderSelect}
                role="slider"
                ariaLabel="Casualty"
                stopNoun="Casualty"
                maxVisible={5}
              />
            )}
          </div>
        ) : (
          <div className="flex h-full relative">
            <DesktopRail>
              <CasualtyList variant="pane" />
            </DesktopRail>
            <div className="relative flex-1 min-w-0 h-full">
              <TC3CardColumn />
              <PaneCard
                isOpen={detailOpen}
                onClose={() => {}}
                title="Casualty editor"
                header={false}
                selfScroll
                keepMounted
                closeOnEsc={false}
                zIndex={40}
              >
                <div ref={paneRef} className="flex flex-col flex-1 min-h-0" />
              </PaneCard>
            </div>
          </div>
        )}
        {isMobile && (
          <Sheet
            isOpen={rosterOpen}
            onClose={() => setRosterOpen(false)}
            title="Casualties"
            zIndex={1200}
            actions={<PillButton icon={Plus} onClick={handleNew} label="New casualty" />}
          >
            <CasualtyList variant="sheet" onAfterSelect={() => setRosterOpen(false)} />
          </Sheet>
        )}
      </BaseDrawer>
    </TC3DetailContext.Provider>
  )
})
