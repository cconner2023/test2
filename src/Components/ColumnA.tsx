import { useRef, useEffect, memo } from 'react'
import { CategoryList } from './CategoryList'
import { MissionBoardPanel } from './MissionBoard/MissionBoardPanel'
import { useColumnSwipe, panelMotion } from '../Hooks/useColumnSwipe'
import type { SearchResultType } from '../Types/CatTypes'
import {
  useNavigationStore,
  selectIsMobileColumnB,
} from '../stores/useNavigationStore'

interface ColumnAProps {
  onNavigate: (result: SearchResultType) => void
  onEdgeDrag?: (offset: number) => void
  onEdgeDragEnd?: (offset: number, velocity: number) => void
  onRightEdgeDrag?: (offset: number) => void
  onRightEdgeDragEnd?: (offset: number, velocity: number) => void
}

export const ColumnA = memo(function ColumnA({ onNavigate, onEdgeDrag, onEdgeDragEnd, onRightEdgeDrag, onRightEdgeDragEnd }: ColumnAProps) {
  const selectedCategory = useNavigationStore((s) => s.selectedCategory)
  const isMobile = useNavigationStore((s) => s.isMobile)
  const panelIndex = useNavigationStore((s) => s.columnAPanel)
  const isMobileColumnB = useNavigationStore(selectIsMobileColumnB)
  const handleBackClick = useNavigationStore((s) => s.handleBackClick)

  const isVisible = !isMobileColumnB
  const panelCount = isMobile ? 2 : 3

  const activePanel = Math.min(panelIndex, panelCount - 1)

  const swipe = useColumnSwipe({
    enabled: isMobile && isVisible,
    panelIndex: activePanel,
    onSwipeBack: handleBackClick,
    onEdgeDrag,
    onEdgeDragEnd,
    onRightEdgeDrag,
    onRightEdgeDragEnd,
  })

  const panelProps = (i: number) => ({
    ...panelMotion(i, activePanel),
    className: 'absolute inset-0 overflow-y-auto bg-themewhite motion-reduce:!transition-none',
  })

  // Panel scroll refs
  const panel0ScrollRef = useRef<HTMLDivElement>(null)
  const subcategoryScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (subcategoryScrollRef.current) subcategoryScrollRef.current.scrollTop = 0
  }, [selectedCategory])

  const mobilePanelPadding = isMobile ? 'calc(var(--sat, 0px) + var(--nav-h,4rem) + 4px)' : undefined

  return (
    <div
      className="h-full overflow-hidden relative flex flex-col"
      style={{
        touchAction: 'pan-y',
      }}
      {...swipe.dragHandlers}
    >
      <div ref={swipe.containerRef} className="relative flex-1 min-h-0">
        <div ref={panel0ScrollRef} {...panelProps(0)}>
          <div className="px-2 md:px-0 min-h-full" style={{ paddingTop: mobilePanelPadding }}>
            {isMobile && (
              <div data-gesture-zone className="pb-2">
                <MissionBoardPanel />
              </div>
            )}
            <CategoryList mobilePanel="main" onNavigate={onNavigate} />
          </div>
        </div>

        <div ref={subcategoryScrollRef} {...panelProps(1)}>
          <div className="px-2 md:px-0 min-h-full" style={{ paddingTop: mobilePanelPadding }}>
            <CategoryList mobilePanel="subcategory" onNavigate={onNavigate} />
          </div>
        </div>

        {!isMobile && (
          <div {...panelProps(2)}>
            <div className="px-2 md:px-0 min-h-full">
              <CategoryList mobilePanel="guidelines" onNavigate={onNavigate} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
})
