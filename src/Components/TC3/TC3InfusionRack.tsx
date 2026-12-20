import { useId } from 'react'
import type { TC3Marker } from '../../Types/TC3Types'
import { markerShort } from '../../Utilities/tc3MarkerCatalog'

const ITEM_W = 50
const VIAL_ROUTES = ['IV', 'IM', 'IO', 'IN']

type Vessel = 'bag' | 'vial'

function vesselFor(m: TC3Marker): Vessel | null {
  if (m.kind === 'fluid' || m.kind === 'blood') return 'bag'
  if (m.kind !== 'med') return null
  if (m.rate) return 'bag'
  return VIAL_ROUTES.includes(m.route) ? 'vial' : null
}

function subFor(m: TC3Marker): string {
  if (m.rate) return m.rate
  return m.kind === 'med' ? m.dose : m.volume
}

function Bag({ sel, blood, running }: { sel: boolean; blood: boolean; running: boolean }) {
  const uid = useId().replace(/:/g, '')
  const body = 'M5 7.5Q5 6 6.5 6H17.5Q19 6 19 7.5V25Q19 28 15.5 29.5L13 30.5H11L8.5 29.5Q5 28 5 25Z'
  const stroke = sel ? 'stroke-themeyellow' : 'stroke-zone-accent'
  const liquid = blood ? 'fill-themeredred/45' : sel ? 'fill-themeyellow/30' : 'fill-zone-accent/28'
  return (
    <svg viewBox="0 0 24 42" width={22} height={38} className="overflow-visible">
      <defs>
        <clipPath id={`${uid}-b`}><path d={body} /></clipPath>
        <filter id={`${uid}-g`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={0.8} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <circle cx={12} cy={3} r={1.6} fill="none" className={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <path d={body} className={sel ? 'fill-themeyellow/10' : 'fill-zone-accent/10'} />
      <g clipPath={`url(#${uid}-b)`}>
        <rect x={4} y={14} width={16} height={18} className={liquid} />
        <path d="M5 14A7 1.4 0 0 0 19 14" fill="none" className={sel ? 'stroke-themeyellow/60' : 'stroke-zone-accent/60'} vectorEffect="non-scaling-stroke" />
        <path d="M5 10A7 1.4 0 0 0 19 10M5 19A7 1.4 0 0 0 19 19M5 24A7 1.4 0 0 0 19 24" fill="none" className={sel ? 'stroke-themeyellow/22' : 'stroke-zone-accent/22'} vectorEffect="non-scaling-stroke" />
        <path d="M6.5 10H9M6.5 14H8M6.5 18H9M6.5 22H8" fill="none" className={sel ? 'stroke-themeyellow/50' : 'stroke-zone-accent/50'} vectorEffect="non-scaling-stroke" />
      </g>
      <path d={body} fill="none" className={stroke} strokeWidth={1.3} vectorEffect="non-scaling-stroke" filter={`url(#${uid}-g)`} />
      <rect x={10.6} y={30.5} width={2.8} height={2} className={sel ? 'fill-themeyellow/70' : 'fill-zone-accent/70'} />
      <rect x={9.6} y={32.5} width={4.8} height={6} rx={1.2} className={sel ? 'fill-themeyellow/10' : 'fill-zone-accent/10'} />
      <rect x={9.6} y={32.5} width={4.8} height={6} rx={1.2} fill="none" className={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <rect x={10.4} y={36.4} width={3.2} height={1.6} className={liquid} />
      {running && (
        <circle cx={12} cy={33.6} r={0.75} className={`motion-reduce:hidden ${blood ? 'fill-themeredred' : sel ? 'fill-themeyellow' : 'fill-zone-accent'}`}>
          <animate attributeName="cy" values="33.6;36.4" dur="1.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.55 0 1 0.45" keyTimes="0;1" />
          <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.85;1" dur="1.2s" repeatCount="indefinite" />
        </circle>
      )}
      <path d="M12 38.5V42" fill="none" className={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Vial({ sel }: { sel: boolean }) {
  const uid = useId().replace(/:/g, '')
  const body = 'M7 15.5Q7 14 8.5 14H15.5Q17 14 17 15.5V36Q17 38 15 38H9Q7 38 7 36Z'
  const stroke = sel ? 'stroke-themeyellow' : 'stroke-zone-accent'
  return (
    <svg viewBox="0 0 24 42" width={22} height={38} className="overflow-visible">
      <defs>
        <clipPath id={`${uid}-v`}><path d={body} /></clipPath>
        <filter id={`${uid}-g`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={0.8} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect x={8} y={6} width={8} height={4.5} rx={1} className={sel ? 'fill-themeyellow/70' : 'fill-zone-accent/70'} />
      <rect x={9.2} y={10.5} width={5.6} height={3.5} className={sel ? 'fill-themeyellow/10' : 'fill-zone-accent/10'} />
      <path d="M9.2 10.5V14M14.8 10.5V14" fill="none" className={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <path d={body} className={sel ? 'fill-themeyellow/10' : 'fill-zone-accent/10'} />
      <g clipPath={`url(#${uid}-v)`}>
        <rect x={6} y={23} width={12} height={16} className={sel ? 'fill-themeyellow/28' : 'fill-zone-accent/28'} />
        <path d="M7 23A5 1.1 0 0 0 17 23" fill="none" className={sel ? 'stroke-themeyellow/60' : 'stroke-zone-accent/60'} vectorEffect="non-scaling-stroke" />
        <path d="M7 18A5 1.1 0 0 0 17 18M7 28A5 1.1 0 0 0 17 28M7 33A5 1.1 0 0 0 17 33" fill="none" className={sel ? 'stroke-themeyellow/22' : 'stroke-zone-accent/22'} vectorEffect="non-scaling-stroke" />
      </g>
      <path d={body} fill="none" className={stroke} strokeWidth={1.3} vectorEffect="non-scaling-stroke" filter={`url(#${uid}-g)`} />
    </svg>
  )
}

export function TC3InfusionRack({ markers, editingMarker, onSelect, maxWidth, font }: {
  markers: TC3Marker[]
  editingMarker: string | null
  onSelect?: (id: string, rect: DOMRect) => void
  maxWidth: number
  font: string
}) {
  const items = markers
    .map(m => ({ m, vessel: vesselFor(m) }))
    .filter((it): it is { m: TC3Marker; vessel: Vessel } => it.vessel !== null)
  if (items.length === 0) return null
  const cap = Math.max(1, Math.floor((maxWidth - 18) / ITEM_W))
  const shown = items.slice(-cap)
  const hidden = items.length - shown.length
  return (
    <div
      className="absolute top-1 right-1 flex items-start justify-end gap-1.5"
      style={{ maxWidth, fontFamily: font }}
      onClick={(e) => e.stopPropagation()}
    >
      {hidden > 0 && (
        <span className="self-center text-[9.5px] font-semibold text-tertiary">+{hidden}</span>
      )}
      {shown.map(({ m, vessel }) => {
        const sel = editingMarker === m.id
        const sub = subFor(m)
        return (
          <button
            key={m.id}
            type="button"
            disabled={!onSelect}
            onClick={(e) => onSelect?.(m.id, (e.currentTarget as HTMLButtonElement).getBoundingClientRect())}
            className={`flex w-11 flex-col items-center rounded-[3px] pt-0.5 pb-[3px] transition-colors ${
              onSelect ? 'cursor-pointer' : ''
            } ${sel ? 'bg-themeyellow/16' : ''} ${editingMarker && !sel ? 'opacity-40' : ''}`}
          >
            {vessel === 'bag'
              ? <Bag sel={sel} blood={m.kind === 'blood'} running={!!m.rate} />
              : <Vial sel={sel} />}
            <span className="mt-0.5 block w-full truncate text-center text-[9.5px] font-semibold leading-[1.15] text-primary">
              {markerShort(m)}
            </span>
            {sub && (
              <span className={`block w-full truncate text-center text-[8.5px] leading-[1.15] ${m.rate ? 'text-primary' : 'text-tertiary'}`}>
                {sub}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
