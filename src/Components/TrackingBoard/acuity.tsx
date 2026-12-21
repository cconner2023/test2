import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ACUITY_LEVELS, ACUITY_META, tintOf, type TrackingAcuity, type TrackingEntry } from './trackingModel'

export function AcuityBadge({ acuity, complete = false, muted = false, className = '' }: { acuity: TrackingAcuity | null; complete?: boolean; muted?: boolean; className?: string }) {
  if (!acuity) return null
  const m = ACUITY_META[acuity]
  const t = tintOf(acuity, complete)
  return (
    <span
      title={m.label}
      aria-label={m.label}
      className={`shrink-0 inline-flex items-center justify-center min-w-[22px] h-[18px] px-1 rounded-md text-[8pt] font-mono font-bold leading-none ${
        muted ? 'border border-current text-tertiary' : `${t.shell} ${t.foot}`
      } ${className}`}
    >
      {m.mark}
    </span>
  )
}

export const buildAcuityReactions = (e: TrackingEntry, onAcuity?: (entry: TrackingEntry, acuity: TrackingAcuity | null) => void): ContextMenuItem[] =>
  onAcuity
    ? ACUITY_LEVELS.map(a => ({
        key: `cat-${a}`,
        label: ACUITY_META[a].label,
        node: <AcuityBadge acuity={a} muted={e.acuity !== a} />,
        onAction: () => onAcuity(e, e.acuity === a ? null : a),
      }))
    : []
