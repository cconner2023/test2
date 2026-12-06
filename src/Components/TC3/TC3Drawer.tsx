import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Plus, RotateCcw, Trash2, Users, X } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { Sheet } from '@/Components/primitives/Sheet'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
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
  const resetCard = useTC3Store((s) => s.resetCard)
  const discardActive = useTC3Store((s) => s.discardActive)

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
  const [activeId, setActiveId] = useState<string | null>(null)
  const activeRef = useRef<string | null>(null)
  const evictors = useRef(new Map<string, () => void>())
  const claimDetail = useCallback((id: string, onEvict: () => void) => {
    const prev = activeRef.current
    if (prev && prev !== id) {
      const evict = evictors.current.get(prev)
      evictors.current.delete(prev)
      evict?.()
    }
    evictors.current.set(id, onEvict)
    activeRef.current = id
    setActiveId(id)
  }, [])
  const releaseDetail = useCallback((id: string) => {
    evictors.current.delete(id)
    if (activeRef.current !== id) return
    activeRef.current = null
    setActiveId(null)
  }, [])
  const detailOpen = activeId !== null
  const detailValue = useMemo<TC3DetailValue>(
    () => ({ paneRef, activeId, claimDetail, releaseDetail }),
    [activeId, claimDetail, releaseDetail],
  )

  const handleNew = () => {
    pushToQueue()
    if (isMobile) setRosterOpen(false)
  }

  const rosterActions = <PillButton icon={Plus} onClick={handleNew} label="New casualty" />

  const mobileMenuItems: ContextMenuItem[] = [
    { key: 'roster', label: 'Casualties', icon: Users, onAction: () => setRosterOpen(true) },
    { key: 'new', label: 'New casualty', icon: Plus, onAction: handleNew },
    { key: 'reset', label: 'Reset card', icon: RotateCcw, onAction: resetCard },
    { key: 'discard', label: 'Delete', icon: Trash2, destructive: true, onAction: discardActive },
  ]

  const header = isMobile
    ? {
        title: 'TC3',
        rightContent: (
          <HeaderPill>
            <HeaderMenuPill items={mobileMenuItems} />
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
