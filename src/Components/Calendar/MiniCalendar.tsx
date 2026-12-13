import { useState, useEffect, useCallback, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import { toDateKey } from '../../Types/CalendarTypes'

interface MiniCalendarProps {
  selectedDate: string
  onSelectDate: (dateKey: string) => void
  events: CalendarEvent[]
  hideHeader?: boolean
  displayMonth?: Date
  onDisplayMonthChange?: (month: Date) => void
}

const DOW_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function buildMonthGrid(displayMonth: Date): Date[] {
  const year = displayMonth.getFullYear()
  const month = displayMonth.getMonth()
  const firstOfMonth = new Date(year, month, 1)
  const firstDow = firstOfMonth.getDay()
  const leadingDays = firstDow === 0 ? 6 : firstDow - 1

  const grid: Date[] = []
  for (let i = leadingDays; i > 0; i--) {
    grid.push(new Date(year, month, 1 - i))
  }
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  for (let d = 1; d <= daysInMonth; d++) {
    grid.push(new Date(year, month, d))
  }
  const remaining = 42 - grid.length
  for (let d = 1; d <= remaining; d++) {
    grid.push(new Date(year, month + 1, d))
  }
  return grid
}

function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

export function MiniCalendar({ selectedDate, onSelectDate, events, hideHeader, displayMonth: controlledMonth, onDisplayMonthChange }: MiniCalendarProps) {
  const todayKey = useMemo(() => toDateKey(new Date()), [])

  const [internalMonth, setInternalMonth] = useState(() => {
    const [y, m] = selectedDate.split('-').map(Number)
    return new Date(y, m - 1, 1)
  })

  const displayMonth = controlledMonth ?? internalMonth
  const setDisplayMonth = useCallback((updater: Date | ((d: Date) => Date)) => {
    const next = typeof updater === 'function' ? updater(displayMonth) : updater
    if (onDisplayMonthChange) onDisplayMonthChange(next)
    else setInternalMonth(next)
  }, [displayMonth, onDisplayMonthChange])

  useEffect(() => {
    const [y, m] = selectedDate.split('-').map(Number)
    const selected = new Date(y, m - 1, 1)
    if (!isSameMonth(selected, displayMonth)) {
      setDisplayMonth(selected)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate])

  const eventDateSet = useMemo(() => {
    const set = new Set<string>()
    for (const e of events) {
      set.add(e.start_time.slice(0, 10))
    }
    return set
  }, [events])

  const grid = useMemo(() => buildMonthGrid(displayMonth), [displayMonth])

  const monthHeaderLabel = displayMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const prevMonth = useCallback(() => {
    setDisplayMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))
  }, [setDisplayMonth])

  const nextMonth = useCallback(() => {
    setDisplayMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))
  }, [setDisplayMonth])

  const jumpToToday = useCallback(() => {
    const now = new Date()
    setDisplayMonth(new Date(now.getFullYear(), now.getMonth(), 1))
  }, [setDisplayMonth])

  const handleDayClick = useCallback((date: Date) => {
    onSelectDate(toDateKey(date))
  }, [onSelectDate])

  return (
    <div className="px-3 pt-2 pb-1 select-none">
      {!hideHeader && (
        <div className="flex items-center justify-between mb-1">
          <button
            onClick={prevMonth}
            className="w-6 h-6 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={jumpToToday}
            className="text-[10pt] font-semibold text-primary hover:text-themeblue2 transition-colors active:scale-95"
            title="Jump to today"
          >
            {monthHeaderLabel}
          </button>

          <button
            onClick={nextMonth}
            className="w-6 h-6 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95"
            aria-label="Next month"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-7">
        {DOW_LABELS.map((label, i) => (
          <div key={i} className="text-center text-[9pt] md:text-[9pt] font-medium text-tertiary uppercase py-0.5">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {grid.map((date, i) => {
          const key = toDateKey(date)
          const isCurrentMonth = isSameMonth(date, displayMonth)
          const isToday = key === todayKey
          const isSelected = key === selectedDate
          const hasEvents = eventDateSet.has(key)

          return (
            <div
              key={i}
              className={`flex flex-col items-center rounded ${
                isToday && !isSelected ? 'bg-themeblue3/60 border border-themeblue2/30' : ''
              } ${isSelected ? 'bg-themeblue3 border border-themeblue2/30' : ''}`}
            >
              <button
                onClick={() => handleDayClick(date)}
                className={`w-6 h-6 flex items-center justify-center text-[9pt] transition-transform active:scale-95 ${
                  isSelected
                    ? 'text-white font-semibold'
                    : isToday
                      ? 'text-white font-semibold'
                      : isCurrentMonth
                        ? 'text-primary hover:bg-primary/8 rounded'
                        : 'text-tertiary hover:bg-primary/5 rounded'
                }`}
              >
                {date.getDate()}
              </button>
              {hasEvents && !isSelected && (
                <div className="w-1 h-1 rounded-full bg-themeblue3 -mt-0.5" />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
