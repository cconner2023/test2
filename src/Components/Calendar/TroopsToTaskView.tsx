import { useMemo, useCallback, useRef, useEffect, useState, Fragment } from 'react'
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react'
import { useSubClusters } from '../../Hooks/useSubClusters'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import { toDateKey, formatShortDayLabel } from '../../Types/CalendarTypes'
import { useCategoryColors } from '../../Hooks/useCategoryColors'
import { snapshotHtml } from './menuPress'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { DatePickerPane } from '@/Components/primitives/FormInputs'
import { getDisplayName } from '../../Utilities/nameUtils'

interface TroopsToTaskViewProps {
  date: Date
  events: CalendarEvent[]
  medics: ClinicMedic[]
  onSelectEvent: (id: string) => void
  onEventContextMenu?: (eventId: string, rect: DOMRect, html: string) => void
  onAssign: (eventId: string, userId: string) => void
  onUnassign: (eventId: string, userId: string) => void
  onDateChange: (date: Date) => void
}

function DayGrid({ days }: { days: DaySlot[] }) {
  return (
    <>
      {days.map((day, dayIdx) => (
        <div
          key={day.dateKey}
          className={`absolute top-0 bottom-0 ${DAY_BORDER}`}
          style={{ left: dayIdx * DAY_WIDTH, width: DAY_WIDTH }}
        />
      ))}
    </>
  )
}

const NAME_COL_WIDTH = 180
const DAYS_BUFFER = 7
const LOAD_THRESHOLD = 2
const LANE_HEIGHT = 24
const LANE_GAP = 2
const ROW_PAD = 4
const GROUP_HEADER_HEIGHT = 28
const MS_PER_DAY = 24 * 60 * 60 * 1000
const DAY_WIDTH = 110
const PX_PER_HOUR = DAY_WIDTH / 24
const DAY_BORDER = 'border-l-2 border-l-primary/20'

const HQ_GROUP_ID = '__hq__'

interface DaySlot {
  date: Date
  dateKey: string
  label: string
}

function generateDays(centerDate: Date, before: number, after: number): DaySlot[] {
  const days: DaySlot[] = []
  for (let i = -before; i <= after; i++) {
    const d = new Date(centerDate)
    d.setDate(d.getDate() + i)
    d.setHours(0, 0, 0, 0)
    days.push({
      date: d,
      dateKey: toDateKey(d),
      label: formatShortDayLabel(d),
    })
  }
  return days
}

function getEventPosition(event: CalendarEvent, days: DaySlot[]) {
  const firstDayMs = days[0].date.getTime()
  const lastDayEndMs = days[days.length - 1].date.getTime() + MS_PER_DAY

  const startMs = Math.max(new Date(event.start_time).getTime(), firstDayMs)
  const endMs = Math.min(new Date(event.end_time).getTime(), lastDayEndMs)

  if (endMs <= firstDayMs || startMs >= lastDayEndMs) return null

  const startDay = Math.floor((startMs - firstDayMs) / MS_PER_DAY)
  const endDay = Math.floor((endMs - firstDayMs - 1) / MS_PER_DAY)
  return { left: startDay * DAY_WIDTH, width: Math.max((endDay - startDay + 1) * DAY_WIDTH, DAY_WIDTH) }
}

interface PositionedEvent {
  event: CalendarEvent
  left: number
  width: number
  lane: number
}

function assignLanes(assignments: CalendarEvent[], days: DaySlot[]): PositionedEvent[] {
  const positioned: PositionedEvent[] = []

  for (const event of assignments) {
    const pos = getEventPosition(event, days)
    if (!pos) continue
    positioned.push({ event, left: pos.left, width: pos.width, lane: 0 })
  }

  positioned.sort((a, b) => a.left - b.left || b.width - a.width)

  const laneEnds: number[] = []
  for (const item of positioned) {
    let lane = 0
    while (lane < laneEnds.length && laneEnds[lane] > item.left) lane++
    item.lane = lane
    if (lane >= laneEnds.length) laneEnds.push(item.left + item.width)
    else laneEnds[lane] = item.left + item.width
  }

  return positioned
}

export function TroopsToTaskView({ date, events, medics, onSelectEvent, onEventContextMenu, onDateChange }: TroopsToTaskViewProps) {
  const { resolve: resolveCategoryColor } = useCategoryColors()
  const eventContextHandler = useCallback((eventId: string) => onEventContextMenu
    ? (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        onEventContextMenu(eventId, e.currentTarget.getBoundingClientRect(), snapshotHtml(e.currentTarget as HTMLElement))
      }
    : undefined, [onEventContextMenu])
  const isMobile = useIsMobile()
  const scrollRef = useRef<HTMLDivElement>(null)
  const dayMarkerRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [days, setDays] = useState(() => generateDays(date, DAYS_BUFFER, DAYS_BUFFER))
  const [visibleDateLabel, setVisibleDateLabel] = useState('')
  const initialScrollDone = useRef(false)
  const [nowLineX, setNowLineX] = useState<number | null>(null)

  const computeNowX = useCallback(() => {
    const now = new Date()
    const nowKey = toDateKey(now)
    const dayIndex = days.findIndex(d => d.dateKey === nowKey)
    if (dayIndex < 0) return null
    const fractionalHours = now.getHours() + now.getMinutes() / 60
    return dayIndex * DAY_WIDTH + fractionalHours * PX_PER_HOUR
  }, [days])

  useEffect(() => {
    const update = () => setNowLineX(computeNowX())
    update()
    const interval = setInterval(update, 60_000)
    return () => clearInterval(interval)
  }, [computeNowX])

  const totalWidth = NAME_COL_WIDTH + days.length * DAY_WIDTH

  const visibleEvents = useMemo(() => {
    const firstKey = days[0].dateKey
    const lastKey = days[days.length - 1].dateKey
    return events.filter(e => {
      const eStart = e.start_time.slice(0, 10)
      const eEnd = e.end_time.slice(0, 10)
      return eEnd >= firstKey && eStart <= lastKey
    })
  }, [events, days])

  const medicLanes = useMemo(() => {
    const raw = new Map<string, CalendarEvent[]>()
    for (const medic of medics) raw.set(medic.id, [])
    for (const event of visibleEvents) {
      for (const userId of event.assigned_to) {
        const existing = raw.get(userId) ?? []
        existing.push(event)
        raw.set(userId, existing)
      }
    }
    const map = new Map<string, PositionedEvent[]>()
    for (const [id, evts] of raw) {
      map.set(id, assignLanes(evts, days))
    }
    return map
  }, [medics, visibleEvents, days])

  const unassignedLanes = useMemo(() =>
    assignLanes(visibleEvents.filter(e => e.assigned_to.length === 0), days),
    [visibleEvents, days]
  )

  const { subClusters } = useSubClusters()
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const toggleGroup = useCallback((id: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const grouped = subClusters.length > 0
  const medicGroups = useMemo(() => {
    const knownIds = new Set(subClusters.map(s => s.id))
    const groups: { id: string; name: string; medics: ClinicMedic[] }[] = [
      { id: HQ_GROUP_ID, name: 'HQ / Unassigned', medics: [] },
      ...subClusters.map(s => ({ id: s.id, name: s.name, medics: [] as ClinicMedic[] })),
    ]
    const byId = new Map(groups.map(g => [g.id, g]))
    for (const m of medics) {
      const key = m.subClusterId && knownIds.has(m.subClusterId) ? m.subClusterId : HQ_GROUP_ID
      byId.get(key)!.medics.push(m)
    }
    return groups.filter(g => g.medics.length > 0)
  }, [medics, subClusters])

  const groupRollupLanes = useMemo(() => {
    const map = new Map<string, PositionedEvent[]>()
    for (const g of medicGroups) {
      const memberIds = new Set(g.medics.map(m => m.id))
      const seen = new Set<string>()
      const evts: CalendarEvent[] = []
      for (const e of visibleEvents) {
        if (seen.has(e.id)) continue
        if (e.assigned_to.some(id => memberIds.has(id))) { seen.add(e.id); evts.push(e) }
      }
      map.set(g.id, assignLanes(evts, days))
    }
    return map
  }, [medicGroups, visibleEvents, days])

  const personnelTrackCount = (grouped
    ? medicGroups.reduce((n, g) => n + 1 + (collapsedGroups.has(g.id) ? 0 : g.medics.length), 0)
    : medics.length) + (unassignedLanes.length > 0 ? 1 : 0)

  useEffect(() => {
    if (initialScrollDone.current) return
    const el = scrollRef.current
    if (!el) return

    const viewportWidth = el.clientWidth - NAME_COL_WIDTH
    const now = new Date()
    const todayKey = toDateKey(now)
    const todayIndex = days.findIndex(d => d.dateKey === todayKey)

    if (todayIndex >= 0) {
      const fractionalHours = now.getHours() + now.getMinutes() / 60
      const nowX = todayIndex * DAY_WIDTH + fractionalHours * PX_PER_HOUR
      const sl = Math.max(0, nowX - viewportWidth / 2)
      el.scrollLeft = sl
      el.style.setProperty('--sl', String(sl))
      initialScrollDone.current = true
    } else {
      const dayIndex = days.findIndex(d => d.dateKey === toDateKey(date))
      if (dayIndex >= 0) {
        const dayLeft = dayIndex * DAY_WIDTH
        const sl = Math.max(0, dayLeft - viewportWidth / 2 + DAY_WIDTH / 2)
        el.scrollLeft = sl
        el.style.setProperty('--sl', String(sl))
        initialScrollDone.current = true
      }
    }
  }, [days, date])

  const prevDateRef = useRef(toDateKey(date))
  useEffect(() => {
    const newKey = toDateKey(date)
    if (newKey === prevDateRef.current) return
    prevDateRef.current = newKey

    const el = scrollRef.current
    if (!el) return

    let dayIndex = days.findIndex(d => d.dateKey === newKey)
    if (dayIndex < 0) {
      setDays(generateDays(date, DAYS_BUFFER, DAYS_BUFFER))
      return
    }

    const dayLeft = dayIndex * DAY_WIDTH
    const viewportWidth = el.clientWidth - NAME_COL_WIDTH
    el.scrollTo({ left: Math.max(0, dayLeft - viewportWidth / 2 + DAY_WIDTH / 2), behavior: 'smooth' })
  }, [date, days])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const dateKey = entry.target.getAttribute('data-day-key')
            const day = days.find(d => d.dateKey === dateKey)
            if (day) setVisibleDateLabel(day.label)
          }
        }
      },
      {
        root: el,
        rootMargin: '0px -60% 0px -30%',
        threshold: 0,
      }
    )

    dayMarkerRefs.current.forEach(marker => observer.observe(marker))
    return () => observer.disconnect()
  }, [days])

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return

    el.style.setProperty('--sl', String(el.scrollLeft))

    const { scrollLeft, scrollWidth, clientWidth } = el
    const dayPixelWidth = DAY_WIDTH

    if (scrollLeft < dayPixelWidth * LOAD_THRESHOLD) {
      const firstDay = days[0].date
      const newFirst = new Date(firstDay)
      newFirst.setDate(newFirst.getDate() - DAYS_BUFFER)
      const newDays = generateDays(newFirst, 0, DAYS_BUFFER - 1)
      setDays(prev => [...newDays, ...prev])
      requestAnimationFrame(() => {
        el.scrollLeft += newDays.length * DAY_WIDTH
      })
    }

    if (scrollLeft + clientWidth > scrollWidth - dayPixelWidth * LOAD_THRESHOLD) {
      const lastDay = days[days.length - 1].date
      const newFirst = new Date(lastDay)
      newFirst.setDate(newFirst.getDate() + 1)
      const newDays = generateDays(newFirst, 0, DAYS_BUFFER - 1)
      setDays(prev => [...prev, ...newDays])
    }
  }, [days])

  const prevDay = useCallback(() => {
    const d = new Date(date)
    d.setDate(d.getDate() - 1)
    onDateChange(d)
  }, [date, onDateChange])

  const nextDay = useCallback(() => {
    const d = new Date(date)
    d.setDate(d.getDate() + 1)
    onDateChange(d)
  }, [date, onDateChange])

  const [pickerOpen, setPickerOpen] = useState(false)
  const openPicker = useCallback(() => setPickerOpen(true), [])
  const handlePickerChange = useCallback((iso: string) => {
    onDateChange(new Date(iso + 'T00:00:00'))
    setPickerOpen(false)
  }, [onDateChange])

  const dateNavLabel = visibleDateLabel || date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

  const setDayRef = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) dayMarkerRefs.current.set(key, el)
    else dayMarkerRefs.current.delete(key)
  }, [])

  const renderMedicRow = (medic: ClinicMedic) => {
    const positioned = medicLanes.get(medic.id) ?? []
    const laneCount = positioned.length > 0 ? Math.max(...positioned.map(p => p.lane)) + 1 : 1
    const rowHeight = Math.max(ROW_PAD * 2 + laneCount * (LANE_HEIGHT + LANE_GAP), 52)
    return (
      <div key={medic.id} className="relative flex border-b border-primary/5" style={{ height: rowHeight }}>
        <div
          className={`sticky left-0 z-[5] shrink-0 flex items-center border-r border-primary/10 bg-themewhite ${isMobile ? 'gap-3 px-3' : 'gap-2 px-2'}`}
          style={{ width: NAME_COL_WIDTH }}
        >
          <div className="min-w-0">
            <p className={`font-medium text-primary truncate ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{getDisplayName(medic)}</p>
            {medic.credential && (
              <p className="text-[9pt] text-tertiary truncate">{medic.credential}</p>
            )}
          </div>
        </div>

        <div className="flex-1 relative">
          <DayGrid days={days} />

          {positioned.map(({ event, left, width, lane }) => {
            return (
              <button
                key={event.id}
                onClick={() => onSelectEvent(event.id)}
                onContextMenu={eventContextHandler(event.id)}
                className="absolute rounded text-left overflow-hidden transition-all duration-150 active:scale-[0.98] bg-primary/5 flex items-stretch gap-1"
                style={{
                  left,
                  width,
                  top: ROW_PAD + lane * (LANE_HEIGHT + LANE_GAP),
                  height: LANE_HEIGHT,
                }}
              >
                <div className={`w-0.5 shrink-0 rounded-full ${resolveCategoryColor(event.category, event.color).solid}`} />
                <p
                  className="absolute inset-y-0 right-0 text-[9pt] font-normal truncate text-primary pr-1.5"
                  style={{
                    left: `clamp(2px, calc(var(--sl, 0) * 1px - ${left}px), ${Math.max(2, width - 40)}px)`,
                    lineHeight: `${LANE_HEIGHT}px`,
                    paddingLeft: 6,
                  }}
                >
                  {event.title}
                  {width > 80 && (
                    <span className="text-[9pt] md:text-[9pt] text-tertiary ml-1.5">
                      {new Date(event.start_time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
                    </span>
                  )}
                </p>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const renderGroupHeader = (group: { id: string; name: string; medics: ClinicMedic[] }) => {
    const collapsed = collapsedGroups.has(group.id)
    const rollup = collapsed ? (groupRollupLanes.get(group.id) ?? []) : []
    const laneCount = rollup.length > 0 ? Math.max(...rollup.map(p => p.lane)) + 1 : 1
    const rowHeight = collapsed
      ? Math.max(ROW_PAD * 2 + laneCount * (LANE_HEIGHT + LANE_GAP), GROUP_HEADER_HEIGHT)
      : GROUP_HEADER_HEIGHT
    return (
      <div key={group.id} className="relative flex border-b border-primary/10 bg-secondary/5" style={{ height: rowHeight }}>
        <button
          type="button"
          onClick={() => toggleGroup(group.id)}
          className="sticky left-0 z-[6] shrink-0 flex items-center gap-1.5 border-r border-primary/10 bg-themewhite px-2 text-left hover:bg-secondary/5 transition-colors"
          style={{ width: NAME_COL_WIDTH }}
          title={collapsed ? `Expand ${group.name}` : `Collapse ${group.name}`}
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5 shrink-0 text-tertiary" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0 text-tertiary" />}
          <span className="text-[9pt] font-semibold uppercase tracking-wider text-tertiary truncate flex-1">{group.name}</span>
        </button>
        <div className="flex-1 relative">
          <DayGrid days={days} />
          {rollup.map(({ event, left, width, lane }) => (
            <button
              key={event.id}
              type="button"
              onClick={() => onSelectEvent(event.id)}
              onContextMenu={eventContextHandler(event.id)}
              className="absolute rounded text-left overflow-hidden transition-all duration-150 active:scale-[0.98] bg-primary/10 flex items-stretch gap-1"
              style={{
                left,
                width,
                top: ROW_PAD + lane * (LANE_HEIGHT + LANE_GAP),
                height: LANE_HEIGHT,
              }}
            >
              <div className={`w-0.5 shrink-0 rounded-full ${resolveCategoryColor(event.category, event.color).solid}`} />
              <p
                className="absolute inset-y-0 right-0 text-[9pt] font-normal truncate text-primary pr-1.5"
                style={{
                  left: `clamp(2px, calc(var(--sl, 0) * 1px - ${left}px), ${Math.max(2, width - 40)}px)`,
                  lineHeight: `${LANE_HEIGHT}px`,
                  paddingLeft: 6,
                }}
              >
                {event.title}
              </p>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      ref={scrollRef}
      className="touch-pan-xy h-full min-h-0 min-w-0 overflow-auto overscroll-contain"
      onScroll={handleScroll}
    >
      <div className="relative" style={{ minWidth: totalWidth, display: 'grid', gridTemplateRows: `auto repeat(${personnelTrackCount}, auto) 1fr` }}>
        {nowLineX !== null && (
          <div
            className="absolute top-0 bottom-0 z-[11] pointer-events-none"
            style={{ left: NAME_COL_WIDTH + nowLineX, gridRow: '1 / -2' }}
          >
            <div className="relative h-full">
              <div className="absolute top-0 w-2 h-2 -translate-x-1/2 rounded-full bg-themeredred" />
              <div className="absolute top-0 bottom-0 w-px -translate-x-1/2 bg-themeredred" />
            </div>
          </div>
        )}

        <div className="sticky top-0 z-10 flex items-stretch bg-themewhite border-b border-primary/10">
          <div className="sticky left-0 z-20 shrink-0 border-r border-primary/10 flex items-center justify-between px-1.5 py-1 bg-themewhite" style={{ width: NAME_COL_WIDTH }}>
            <button onClick={prevDay} className="w-6 h-6 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95">
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button onClick={openPicker} className="text-[9pt] font-semibold text-primary hover:text-themeblue2 transition-colors active:scale-95 truncate" title="Pick a date">
              {dateNavLabel}
            </button>
            <button onClick={nextDay} className="w-6 h-6 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95">
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {days.map(day => (
            <div
              key={day.dateKey}
              className={`shrink-0 px-1 py-1.5 ${DAY_BORDER}`}
              style={{ width: DAY_WIDTH }}
              ref={(el) => setDayRef(day.dateKey, el)}
              data-day-key={day.dateKey}
            >
              <span className="text-[9pt] font-semibold text-primary truncate">{day.label}</span>
            </div>
          ))}
        </div>

        {(grouped
          ? medicGroups.map(group => (
              <Fragment key={group.id}>
                {renderGroupHeader(group)}
                {!collapsedGroups.has(group.id) && group.medics.map(renderMedicRow)}
              </Fragment>
            ))
          : medics.map(renderMedicRow)
        )}

        {unassignedLanes.length > 0 && (() => {
          const laneCount = Math.max(...unassignedLanes.map(p => p.lane)) + 1
          const rowHeight = Math.max(ROW_PAD * 2 + laneCount * (LANE_HEIGHT + LANE_GAP), 52)
          return (
            <div className="relative flex border-b border-primary/5 bg-themeredred/3" style={{ height: rowHeight }}>
              <div className={`sticky left-0 z-[5] shrink-0 flex items-center gap-2 border-r border-primary/10 bg-themeredred/5 ${isMobile ? 'px-3' : 'px-2'}`} style={{ width: NAME_COL_WIDTH }}>
                <span className="text-[9pt] font-semibold text-themeredred">UNASSIGNED</span>
              </div>
              <div className="flex-1 relative">
                <DayGrid days={days} />

                {unassignedLanes.map(({ event, left, width, lane }) => (
                  <button
                    key={event.id}
                    onClick={() => onSelectEvent(event.id)}
                    onContextMenu={eventContextHandler(event.id)}
                    className="absolute rounded border-2 border-dashed overflow-hidden transition-all duration-150 active:scale-[0.98] border-themeredred/30 bg-themeredred/5 text-themeredred"
                    style={{
                      left,
                      width,
                      top: ROW_PAD + lane * (LANE_HEIGHT + LANE_GAP),
                      height: LANE_HEIGHT,
                    }}
                  >
                    <p
                      className="absolute inset-y-0 right-0 text-[9pt] font-normal truncate px-1.5"
                      style={{
                        left: `clamp(0px, calc(var(--sl, 0) * 1px - ${left}px), ${Math.max(0, width - 40)}px)`,
                        lineHeight: `${LANE_HEIGHT}px`,
                      }}
                    >
                      {event.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )
        })()}

        <div className="h-20" />
      </div>

      <DatePickerPane
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        value={toDateKey(date)}
        onChange={handlePickerChange}
        title="Jump to date"
      />
    </div>
  )
}
