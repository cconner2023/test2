import type { ReactNode } from 'react'
import { INSET, insetScope } from '@/Components/primitives/rowDensity'
import { CardMorphSheet } from '@/Components/primitives/CardMorphSheet'
import { MobilePageHeader } from '@/Components/primitives/MobilePageHeader'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { BrnSheetHead, accentFor, brnCardFace, type TrackingEntry } from './TrackingBoardPanel'

interface TrackingCardSheetProps {
  entry: TrackingEntry | null
  open: boolean
  onClose: () => void
  headRight?: ReactNode
  footer?: ReactNode
  overlays?: ReactNode
  children: ReactNode
  loading?: boolean
  zIndex?: number
}

export function TrackingCardSheet({
  entry, open, onClose, headRight, footer, overlays, children, loading = false, zIndex = 1200,
}: TrackingCardSheetProps) {
  return (
    <CardMorphSheet
      faceId={entry?.id ?? null}
      face={brnCardFace}
      open={open}
      onClose={onClose}
      label={entry?.brnLabel ?? ''}
      overlays={overlays}
      loading={loading}
      zIndex={zIndex}
    >
      {content => entry && (
        <div className={`contents ${insetScope(false, !!headRight)}`}>
          <div className={`relative shrink-0 ${content}`}>
            <div aria-hidden className={`absolute inset-x-0 top-0 h-1 ${accentFor(entry).bg}`} />
            <MobilePageHeader
              title={<BrnSheetHead entry={entry} only="title" />}
              actions={headRight}
            />
          </div>
          <div className={`shrink-0 ${INSET} pt-0.5 pb-2.5 ${content}`}>
            <BrnSheetHead entry={entry} only="place" />
          </div>
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${content}`}>
              <div className={`pt-1 ${footer ? 'pb-28' : 'pb-4'}`}>{children}</div>
            </div>
            {footer && (
              <div className={`absolute inset-x-0 bottom-0 z-10 pb-[max(0rem,var(--sab,0px))] ${content}`}>
                <GlassBand edge="bottom" className="inset-0" />
                <div className={`${INSET} pt-3 pb-3`}>{footer}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </CardMorphSheet>
  )
}
