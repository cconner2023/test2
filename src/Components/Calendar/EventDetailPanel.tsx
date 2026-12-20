import { useEffect, useState } from 'react'
import { reverseGeocode } from '../MapOverlay/searchResolver'
import { latLngToUTM } from '../MapOverlay/utmProjection'
import { OverlayTilePreview } from '../MapOverlay/OverlayTilePreview'
import { useMapOverlaysStore } from '../../stores/useMapOverlaysStore'
import type { OverlayFeature } from '../../Types/MapOverlayTypes'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import { SectionHeader } from '@/Components/primitives/Section'
import { formatShortDayLabel } from '../../Types/CalendarTypes'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { INSET } from '@/Components/primitives/rowDensity'

interface AssignedPerson {
  id: string
  initials: string
  name: string
  avatarId?: string | null
  firstName?: string | null
  lastName?: string | null
}

interface LinkedPropertyItem {
  id: string
  name: string
  nsn: string | null
}

interface EventDetailPanelProps {
  event: CalendarEvent
  assignedNames?: AssignedPerson[]
  linkedPropertyItems?: LinkedPropertyItem[]
  overlayOptions?: {
    id: string
    name: string
    center?: [number, number]
    features?: { id: string; label: string; type: 'waypoint' | 'route' | 'area'; lat?: number; lng?: number }[]
  }[]
}

function formatDateTime(iso: string, allDay: boolean): string {
  const d = new Date(iso)
  if (allDay) return formatShortDayLabel(d)
  return `${formatShortDayLabel(d)} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
}

export function EventDetailPanel({ event, assignedNames = [], linkedPropertyItems = [], overlayOptions }: EventDetailPanelProps) {
  const isMobile = useIsMobile()
  const txt = isMobile ? 'text-sm' : 'text-[10pt]'
  const rowPad = `${INSET} ${isMobile ? 'py-3' : 'py-2.5'}`
  const openMapOverlay = useNavigationStore(s => s.setShowMapOverlayDrawer)
  const openPropertyItem = useNavigationStore(s => s.setShowPropertyDrawer)
  const overlaysCache = useMapOverlaysStore(s => s.overlays)

  return (
    <div>
      <div className={isMobile ? 'py-4 space-y-4' : 'py-3 space-y-3'}>
        <div className="space-y-3">
          <div className="divide-y divide-themeblue3/10">
            <div className={rowPad}>
              <SectionHeader>Date</SectionHeader>
              <p className={`text-primary ${txt}`}>
                {formatDateTime(event.start_time, event.all_day)}
                {!event.all_day && (
                  <span> - {formatDateTime(event.end_time, false)}</span>
                )}
                {event.report_time && (
                  <span> · Report: {event.report_time}</span>
                )}
              </p>
            </div>

            <div className={rowPad}>
              <SectionHeader>Assigned</SectionHeader>
              <div className="flex items-center gap-2 flex-wrap">
                {assignedNames.length === 0 ? (
                  <span className={`text-primary ${txt}`}>Unassigned</span>
                ) : (
                  assignedNames.map((person) => (
                    <span key={person.id} className={`inline-flex items-center gap-1.5 text-primary ${txt}`}>
                      <span>{person.name}</span>
                    </span>
                  ))
                )}
              </div>
            </div>

            {(() => {
              const fullIds = event.linked_overlays ?? []
              const featureAnchors = (event.linked_features ?? []).filter(f => !fullIds.includes(f.overlay_id))
              const hasLocation = !!event.location
              const hasMaps = !!overlayOptions && (fullIds.length > 0 || featureAnchors.length > 0)
              if (!hasLocation && !hasMaps) return null
              const overlayFor = (id: string) => overlayOptions?.find(o => o.id === id)
              const cachedOverlay = (id: string) => overlaysCache.find(o => o.id === id)
              type Row = {
                key: string; name: string; lat?: number; lng?: number; onClick: () => void
                overlayId: string
                features: OverlayFeature[]
              }
              const rows: Row[] = []
              for (const id of fullIds) {
                const o = overlayFor(id)
                rows.push({
                  key: `full-${id}`,
                  name: o?.name ?? '—',
                  lat: o?.center?.[0],
                  lng: o?.center?.[1],
                  onClick: () => openMapOverlay(true, id),
                  overlayId: id,
                  features: cachedOverlay(id)?.features ?? [],
                })
              }
              for (const f of featureAnchors) {
                const o = overlayFor(f.overlay_id)
                const feat = o?.features?.find(x => x.id === f.feature_id)
                const cachedFeat = cachedOverlay(f.overlay_id)?.features.find(x => x.id === f.feature_id)
                rows.push({
                  key: `feat-${f.overlay_id}-${f.feature_id}`,
                  name: feat?.label ?? '(feature)',
                  lat: feat?.lat,
                  lng: feat?.lng,
                  onClick: () => openMapOverlay(true, f.overlay_id, f.feature_id),
                  overlayId: f.overlay_id,
                  features: cachedFeat ? [cachedFeat] : [],
                })
              }
              return (
                <div className={rowPad}>
                  <SectionHeader>Where</SectionHeader>
                  {hasLocation && (
                    <p className={`text-primary ${txt}`}>{event.location}</p>
                  )}
                  {hasMaps && (
                    <div className={`flex flex-col gap-2 ${hasLocation ? 'mt-2' : ''}`}>
                      {rows.map(r => (
                        <div key={r.key} className="flex flex-col gap-1.5">
                          {r.features.length > 0 && (
                            <OverlayTilePreview
                              features={r.features}
                              overlayId={r.overlayId}
                              onClick={r.onClick}
                              className="rounded-xl h-[150px]"
                            />
                          )}
                          <LinkedLocationRow name={r.name} lat={r.lat} lng={r.lng} onClick={r.onClick} txt={txt} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {event.uniform && (
              <div className={rowPad}>
                <SectionHeader>Uniform</SectionHeader>
                <p className={`text-primary ${txt}`}>{event.uniform}</p>
              </div>
            )}

            {event.description && (
              <div className={rowPad}>
                <SectionHeader>Notes</SectionHeader>
                <p className={`text-primary whitespace-pre-wrap ${txt}`}>{event.description}</p>
              </div>
            )}

            {linkedPropertyItems.length > 0 && (
              <div className={rowPad}>
                <SectionHeader>Equipment</SectionHeader>
                <div className="space-y-1.5">
                  {linkedPropertyItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openPropertyItem(true, item.id)}
                      className="flex flex-col items-start text-left min-w-0 active:scale-[0.99] transition-all"
                    >
                      <span className={`text-themeblue3 hover:underline truncate max-w-full ${txt}`}>{item.name}</span>
                      {item.nsn && <span className="text-[9pt] text-primary">{item.nsn}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={isMobile ? 'h-16 shrink-0' : 'h-8 shrink-0'} />
      </div>
    </div>
  )
}

interface LinkedLocationRowProps {
  name: string
  lat?: number
  lng?: number
  onClick: () => void
  txt: string
}

function formatUtm(lat: number, lng: number): string {
  const u = latLngToUTM(lat, lng)
  return `${u.zone}${u.northern ? 'N' : 'S'} ${Math.round(u.easting)} ${Math.round(u.northing)}`
}

function LinkedLocationRow({ name, lat, lng, onClick, txt }: LinkedLocationRowProps) {
  const [address, setAddress] = useState<string | null>(null)
  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    let cancelled = false
    reverseGeocode(lat, lng).then(result => {
      if (!cancelled) setAddress(result)
    })
    return () => { cancelled = true }
  }, [lat, lng])
  const hasCoord = lat !== undefined && lng !== undefined
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start text-left active:scale-[0.99] transition-all"
    >
      <span className={`text-themeblue3 hover:underline ${txt}`}>{name}</span>
      {address && (
        <span className="text-[9pt] text-primary truncate max-w-full">{address}</span>
      )}
      {hasCoord && (
        <span className="text-[9pt] text-primary font-mono">{formatUtm(lat!, lng!)}</span>
      )}
    </button>
  )
}

