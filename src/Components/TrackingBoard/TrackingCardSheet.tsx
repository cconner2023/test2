import type { ReactNode } from 'react'
import { CardMorphSheet } from '@/Components/primitives/CardMorphSheet'
import { DesktopChrome, PillButton } from '@/Components/primitives/HeaderPill'
import { BrnSheetHead, accentFor, brnCardFace, type TrackingEntry } from './TrackingBoardPanel'
import { ChevronDown } from 'lucide-react'
import { SHELL_HEADER_H, useShellCard } from '@/Components/primitives/ComponentCard'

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
  const card = useShellCard()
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
      {(content, hosted) => entry && (
        <>
          <div className={`h-1 shrink-0 ${accentFor(entry).bg} ${content}`} />
          {card && hosted ? (
            <>
              <div
                {...card.pullHandlers}
                className={`relative shrink-0 flex items-end gap-1 px-2.5 pb-1 cursor-grab ${content}`}
                style={{ height: card.isFull ? SHELL_HEADER_H : 48, touchAction: 'none', transition: 'height 500ms cubic-bezier(.34,1.36,.5,1)' }}
              >
                <div
                  aria-hidden
                  className="absolute left-1/2 top-[5px] -ml-[19px] w-[38px] h-[5px] rounded-full bg-tertiary/25"
                  style={{ opacity: card.isFull ? 0 : 1, transition: 'opacity 250ms' }}
                />
                <DesktopChrome>
                  {card.isFull && <PillButton icon={ChevronDown} onClick={() => card.setFull(false)} label="Collapse" />}
                  <div className={`flex-1 min-w-0 h-9 flex items-center ${card.isFull ? '' : 'pl-1.5'}`}>
                    <BrnSheetHead entry={entry} only="title" />
                  </div>
                  {headRight && <div className="shrink-0 flex items-center">{headRight}</div>}
                </DesktopChrome>
              </div>
              <div className={`relative shrink-0 px-4 pt-0.5 pb-2.5 ${content}`}>
                <BrnSheetHead entry={entry} only="place" />
              </div>
            </>
          ) : (
            <div className={`relative shrink-0 px-4 pt-3 pb-2.5 ${content}`}>
              <BrnSheetHead entry={entry} reserveRight={!!headRight} />
              {headRight && (
                <div className="absolute top-2 right-2 z-10">
                  <DesktopChrome>{headRight}</DesktopChrome>
                </div>
              )}
            </div>
          )}
          <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${content}`}>
            <div className="px-4 pt-1 pb-4">{children}</div>
          </div>
          {footer && <div className={`shrink-0 px-3 pt-2 pb-2.5 border-t border-primary/5 ${content}`}>{footer}</div>}
        </>
      )}
    </CardMorphSheet>
  )
}
