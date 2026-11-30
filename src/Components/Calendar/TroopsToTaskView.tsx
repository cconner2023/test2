import { useMemo, useCallback, useRef, useEffect, useState, Fragment } from 'react'
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react'
import { useSubClusters } from '../../Hooks/useSubClusters'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import type { CalendarT2TZoom } from '../../stores/useCalendarStore'
import { toDateKey, formatShortDayLabel } from '../../Types/CalendarTypes'
import { useCategoryColors } from '../../Hooks/useCategoryColors'
import { snapshotHtml } from './menuPress'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import { UserAvatar } from '../Settings/UserAvatar'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { DatePickerCalendar } from '@/Components/primitives/FormInputs'
import { PaneSurface } from '@/Components/primitives/PaneCard'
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
  /** Timeline cell granularity. Changing this remounts the view (keyed in CalendarPanel). */
  zoom?: CalendarT2TZoom
}

/** Background vertical gridlines for one row — same tick cadence as the time header. */
function DayGrid({ days, ticks, dayWidth }: { days: DaySlot[]; ticks: DayTick[]; dayWidth: number }) {
  return (
    <>
      {days.map((day, dayIdx) =>
        ticks.map(t => (
          <div
            key={`${day.dateKey}-${t.minutes}`}
            className={`absolute top-0 bottom-0 ${tickBorder(t.kind)}`}
            style={{ left: dayIdx * dayWidth + t.offset, width: t.width }}
          />
        )),
      )}
    </>
  )
}

const NAME_COL_WIDTH = 180
const DAYS_BUFFER = 7 // 7 before + 7 after = 15 days
const LOAD_THRESHOLD = 2 // days from edge before loading more
const LANE_HEIGHT = 24
const LANE_GAP = 2
const ROW_PAD = 4 // top + bottom padding inside row
const GROUP_HEADER_HEIGHT = 28 // px — collapsible sub-cluster header row (expanded state)
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** HQ / unassigned bucket — medics with no (or a stale) sub-cluster id sort here. */
const HQ_GROUP_ID = '__hq__'

/**
 * Per-zoom geometry. All three modes share the same continuous time→px axis and
 * the same infinite multi-day scroll; only the cell unit (and thus px-per-hour,
 * gridline cadence, and whether events snap to whole days) changes.
 */
interface ZoomCfg {
  pxPerHour: number
  dayWidth: number
  /** Gridline / header-tick spacing within a day, in minutes. */
  tickMinutes: number
  /** Day mode: collapse each event to the whole-day cells it touches. */
  snapToDay: boolean
}

const ZOOM_CFG: Record<CalendarT2TZoom, ZoomCfg> = {
  // 1 cell = 1 hour — original implementation.
  hour:     { pxPerHour: 80,      dayWidth: 1920, tickMinutes: 60,   snapToDay: false },
  // 1 cell = 20 min — finer grid, ~1.5× zoom.
  expanded: { pxPerHour: 120,     dayWidth: 2880, tickMinutes: 20,   snapToDay: false },
  // 1 cell = 1 day — longitudinal projection, zoomed out.
  day:      { pxPerHour: 110 / 24, dayWidth: 110, tickMinutes: 1440, snapToDay: true },
}

type TickKind = 'day' | 'hour' | 'sub'
interface DayTick {
  minutes: number
  offset: number
  width: number
  kind: TickKind
  /** Hour label ("0100") for hour ticks; day ticks render the day label instead. */
  label: string
}

/** Ticks within a single day for the given zoom — identical for every day, so memoize per cfg. */
function buildTicks(cfg: ZoomCfg): DayTick[] {
  const out: DayTick[] = []
  const cellW = cfg.pxPerHour * (cfg.tickMinutes / 60)
  for (let m = 0; m < 1440; m += cfg.tickMinutes) {
    const kind: TickKind = m === 0 ? 'day' : m % 60 === 0 ? 'hour' : 'sub'
    out.push({
      minutes: m,
      offset: (m / 60) * cfg.pxPerHour,
      width: cellW,
      kind,
      label: m % 60 === 0 ? `${String(m / 60).padStart(2, '0')}00` : '',
    })
  }
  return out
}

const tickBorder = (kind: TickKind): string =>
  kind === 'day'
    ? 'border-l-2 border-l-primary/20'
    : kind === 'hour'
      ? 'border-l border-l-primary/10'
      : 'border-l border-l-primary/5'

interface DaySlot {
  date: Date
  dateKey: string
  label: string // "Mon, Mar 22"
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

/** Position an event block relative to the timeline origin (first day, hour 0) */
function getEventPosition(event: CalendarEvent, days: DaySlot[], cfg: ZoomCfg) {
  const firstDayMs = days[0].date.getTime()
  const lastDayEndMs = days[days.length - 1].date.getTime() + MS_PER_DAY

  const startMs = Math.max(new Date(event.start_time).getTime(), firstDayMs)
  const endMs = Math.min(new Date(event.end_time).getTime(), lastDayEndMs)

  if (endMs <= firstDayMs || startMs >= lastDayEndMs) return null

  // Day mode: snap to the whole-day cells the event touches, so a longitudinal
  // glance shows which days a medic is committed regardless of intra-day timing.
  if (cfg.snapToDay) {
    const startDay = Math.floor((startMs - firstDayMs) / MS_PER_DAY)
    const endDay = Math.floor((endMs - firstDayMs - 1) / MS_PER_DAY) // inclusive; midnight-end stays in prior day
    const left = startDay * cfg.dayWidth
    const width = Math.max((endDay - startDay + 1) * cfg.dayWidth, cfg.dayWidth)
    return { left, width }
  }

  const startHoursFromOrigin = (startMs - firstDayMs) / (1000 * 60 * 60)
  const endHoursFromOrigin = (endMs - firstDayMs) / (1000 * 60 * 60)

  const left = startHoursFromOrigin * cfg.pxPerHour
  const width = Math.max((endHoursFromOrigin - startHoursFromOrigin) * cfg.pxPerHour, 30)

  return { left, width }
}

interface PositionedEvent {
  event: CalendarEvent
  left: number
  width: number
  lane: number
}

/** Assign non-overlapping lanes to events, sorted by start time */
function assignLanes(assignments: CalendarEvent[], days: DaySlot[], cfg: ZoomCfg): PositionedEvent[] {
  const positioned: PositionedEvent[] = []

  for (const event of assignments) {
    const pos = getEventPosition(event, days, cfg)
    if (!pos) continue
    positioned.push({ event, left: pos.left, width: pos.width, lane: 0 })
  }

  // Sort by left position, then wider events first
  positioned.sort((a, b) => a.left - b.left || b.width - a.width)

  // Greedy lane assignment: track the right edge of each lane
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

export function TroopsToTaskView({ date, events, medics, onSelectEvent, onEventContextMenu, onDateChange, zoom = 'hour' }: TroopsToTaskViewProps) {
  const { resolve: resolveCategoryColor } = useCategoryColors()
  const cfg = ZOOM_CFG[zoom]
  const ticks = useMemo(() => buildTicks(cfg), [cfg])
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

  // Compute the horizontal pixel position of "now" relative to the timeline origin
  const computeNowX = useCallback(() => {
    const now = new Date()
    const nowKey = toDateKey(now)
    const dayIndex = days.findIndex(d => d.dateKey === nowKey)
    if (dayIndex < 0) return null
    const fractionalHours = now.getHours() + now.getMinutes() / 60
    return dayIndex * cfg.dayWidth + fractionalHours * cfg.pxPerHour
  }, [days, cfg])

  // Update now-line every 60 seconds
  useEffect(() => {
    const update = () => setNowLineX(computeNowX())
    update()
    const interval = setInterval(update, 60_000)
    return () => clearInterval(interval)
  }, [computeNowX])

  const totalWidth = NAME_COL_WIDTH + days.length * cfg.dayWidth

  // Filter to timed events that fall within our buffered range
  const visibleEvents = useMemo(() => {
    const firstKey = days[0].dateKey
    const lastKey = days[days.length - 1].dateKey
    return events.filter(e => {
      const eStart = e.start_time.slice(0, 10)
      const eEnd = e.end_time.slice(0, 10)
      return eEnd >= firstKey && eStart <= lastKey
    })
  }, [events, days])

  // Assignments per medic — lane-resolved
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
      map.set(id, assignLanes(evts, days, cfg))
    }
    return map
  }, [medics, visibleEvents, days, cfg])

  const unassignedLanes = useMemo(() =>
    assignLanes(visibleEvents.filter(e => e.assigned_to.length === 0), days, cfg),
    [visibleEvents, days, cfg]
  )

  // ── Sub-cluster grouping — collapsible personnel tree (mirrors SupervisorTree) ──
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

  // Only group when the clinic actually defines sub-clusters; otherwise the view
  // stays a flat personnel list (unchanged behavior). Medics keep their incoming
  // order within each bucket — no alphabetical re-sort.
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
    // Drop any empty group — the HQ bucket and every real sub-cluster header
    // render only when they hold at least one (filter-surviving) medic.
    return groups.filter(g => g.medics.length > 0)
  }, [medics, subClusters])

  // Roll a collapsed group's members up into one lane-stacked summary bar so the
  // cluster's commitments stay visible at a glance even while its rows are hidden.
  // An event assigned to several members of the same group renders once (deduped).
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
      map.set(g.id, assignLanes(evts, days, cfg))
    }
    return map
  }, [medicGroups, visibleEvents, days, cfg])

  // Number of personnel grid tracks (group headers + visible medic rows + unassigned),
  // so the trailing 1fr footer stays last and the now-line's `1 / -2` span is correct.
  const personnelTrackCount = (grouped
    ? medicGroups.reduce((n, g) => n + 1 + (collapsedGroups.has(g.id) ? 0 : g.medics.length), 0)
    : medics.length) + (unassignedLanes.length > 0 ? 1 : 0)

  // Scroll to current time on mount (or selected date center if not today)
  useEffect(() => {
    if (initialScrollDone.current) return
    const el = scrollRef.current
    if (!el) return

    const viewportWidth = el.clientWidth - NAME_COL_WIDTH
    const now = new Date()
    const todayKey = toDateKey(now)
    const todayIndex = days.findIndex(d => d.dateKey === todayKey)

    if (todayIndex >= 0) {
      // Center on current time within today
      const fractionalHours = now.getHours() + now.getMinutes() / 60
      const nowX = todayIndex * cfg.dayWidth + fractionalHours * cfg.pxPerHour
      const sl = Math.max(0, nowX - viewportWidth / 2)
      el.scrollLeft = sl
      el.style.setProperty('--sl', String(sl))
      initialScrollDone.current = true
    } else {
      // Fallback: center on the selected date
      const dayIndex = days.findIndex(d => d.dateKey === toDateKey(date))
      if (dayIndex >= 0) {
        const dayLeft = dayIndex * cfg.dayWidth
        const sl = Math.max(0, dayLeft - viewportWidth / 2 + cfg.dayWidth / 2)
        el.scrollLeft = sl
        el.style.setProperty('--sl', String(sl))
        initialScrollDone.current = true
      }
    }
  }, [days, date, cfg])

  // Re-center when date changes externally (nav buttons)
  const prevDateRef = useRef(toDateKey(date))
  useEffect(() => {
    const newKey = toDateKey(date)
    if (newKey === prevDateRef.current) return
    prevDateRef.current = newKey

    const el = scrollRef.current
    if (!el) return

    let dayIndex = days.findIndex(d => d.dateKey === newKey)
    if (dayIndex < 0) {
      // Date outside buffer — regenerate
      setDays(generateDays(date, DAYS_BUFFER, DAYS_BUFFER))
      return
    }

    const dayLeft = dayIndex * cfg.dayWidth
    const viewportWidth = el.clientWidth - NAME_COL_WIDTH
    el.scrollTo({ left: Math.max(0, dayLeft - viewportWidth / 2 + cfg.dayWidth / 2), behavior: 'smooth' })
  }, [date, days, cfg])

  // IntersectionObserver to detect which day is visible → update label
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

  // Infinite scroll — load more days at edges
  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return

    // Drive sticky event titles via CSS custom property (no React re-renders)
    el.style.setProperty('--sl', String(el.scrollLeft))

    const { scrollLeft, scrollWidth, clientWidth } = el
    const dayPixelWidth = cfg.dayWidth

    // Near left edge — prepend days
    if (scrollLeft < dayPixelWidth * LOAD_THRESHOLD) {
      const firstDay = days[0].date
      const newFirst = new Date(firstDay)
      newFirst.setDate(newFirst.getDate() - DAYS_BUFFER)
      const newDays = generateDays(newFirst, 0, DAYS_BUFFER - 1)
      setDays(prev => [...newDays, ...prev])
      // Maintain scroll position
      requestAnimationFrame(() => {
        el.scrollLeft += newDays.length * cfg.dayWidth
      })
    }

    // Near right edge — append days
    if (scrollLeft + clientWidth > scrollWidth - dayPixelWidth * LOAD_THRESHOLD) {
      const lastDay = days[days.length - 1].date
      const newFirst = new Date(lastDay)
      newFirst.setDate(newFirst.getDate() + 1)
      const newDays = generateDays(newFirst, 0, DAYS_BUFFER - 1)
      setDays(prev => [...prev, ...newDays])
    }
  }, [days, cfg])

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
          <UserAvatar avatarId={medic.avatarId} avatarBlob={medic.avatarBlob} userId={medic.id} firstName={medic.firstName} lastName={medic.lastName} className={isMobile ? 'w-10 h-10' : 'w-7 h-7'} />
          <div className="min-w-0">
            <p className={`font-medium text-primary truncate ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{getDisplayName(medic)}</p>
            {medic.credential && (
              <p className="text-[9pt] text-tertiary truncate">{medic.credential}</p>
            )}
          </div>
        </div>

        <div className="flex-1 relative">
          {/* Hour grid lines with day dividers */}
          <DayGrid days={days} ticks={ticks} dayWidth={cfg.dayWidth} />

          {/* Event blocks — stacked in lanes */}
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

  /** Collapsible sub-cluster header row. Collapsed → rolls members' events up into one summary lane. */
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
          <DayGrid days={days} ticks={ticks} dayWidth={cfg.dayWidth} />
          {/* Rolled-up commitment bars while collapsed */}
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
        {/* Current time indicator — vertical red line spanning content rows (excludes trailing 1fr footer) */}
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

        {/* Time header with day boundaries */}
        <div className="sticky top-0 z-10 flex items-stretch bg-themewhite border-b border-primary/10">
          {/* Date nav in personnel column */}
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

          {/* Tick labels with day dividers — cadence follows the zoom (hour / 20-min / day) */}
          {days.map(day => (
            <div key={day.dateKey} className="flex shrink-0" ref={(el) => setDayRef(day.dateKey, el)} data-day-key={day.dateKey}>
              {ticks.map(t => (
                <div
                  key={t.minutes}
                  className={`px-1 py-1.5 ${tickBorder(t.kind)}`}
                  style={{ width: t.width }}
                >
                  {t.kind === 'day' ? (
                    <span className="text-[9pt] font-semibold text-primary truncate">{day.label}</span>
                  ) : t.kind === 'hour' ? (
                    <span className="text-[9pt] font-mono text-tertiary">{t.label}</span>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Personnel rows — grouped into collapsible sub-cluster sections when the clinic defines any. */}
        {(grouped
          ? medicGroups.map(group => (
              <Fragment key={group.id}>
                {renderGroupHeader(group)}
                {!collapsedGroups.has(group.id) && group.medics.map(renderMedicRow)}
              </Fragment>
            ))
          : medics.map(renderMedicRow)
        )}

        {/* Unassigned events row */}
        {unassignedLanes.length > 0 && (() => {
          const laneCount = Math.max(...unassignedLanes.map(p => p.lane)) + 1
          const rowHeight = Math.max(ROW_PAD * 2 + laneCount * (LANE_HEIGHT + LANE_GAP), 52)
          return (
            <div className="relative flex border-b border-primary/5 bg-themeredred/3" style={{ height: rowHeight }}>
              <div className={`sticky left-0 z-[5] shrink-0 flex items-center gap-2 border-r border-primary/10 bg-themeredred/5 ${isMobile ? 'px-3' : 'px-2'}`} style={{ width: NAME_COL_WIDTH }}>
                <span className="text-[9pt] font-semibold text-themeredred">UNASSIGNED</span>
              </div>
              <div className="flex-1 relative">
                <DayGrid days={days} ticks={ticks} dayWidth={cfg.dayWidth} />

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

        {/* Bottom padding */}
        <div className="h-20" />
      </div>

      <PaneSurface
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Jump to date"
      >
        <DatePickerCalendar
          value={toDateKey(date)}
          onChange={handlePickerChange}
          onClose={() => setPickerOpen(false)}
        />
      </PaneSurface>
    </div>
  )
}
