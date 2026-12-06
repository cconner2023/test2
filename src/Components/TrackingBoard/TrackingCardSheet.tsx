import type { ReactNode } from 'react'
import { CardMorphSheet } from '@/Components/primitives/CardMorphSheet'
import { MobilePageHeader } from '@/Components/primitives/MobilePageHeader'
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
        <>
          <div className={`relative shrink-0 ${content}`}>
            <div aria-hidden className={`absolute inset-x-0 top-0 h-1 ${accentFor(entry).bg}`} />
            <MobilePageHeader
              title={<BrnSheetHead entry={entry} only="title" />}
              actions={headRight}
            />
          </div>
          <div className={`shrink-0 pl-3.5 pr-4 pt-0.5 pb-2.5 ${content}`}>
            <BrnSheetHead entry={entry} only="place" />
          </div>
          <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${content}`}>
            <div className="px-4 pt-1 pb-4">{children}</div>
          </div>
          {footer && <div className={`shrink-0 px-3 pt-2 pb-2.5 border-t border-primary/5 ${content}`}>{footer}</div>}
        </>
      )}
    </CardMorphSheet>
  )
}
