import { useRef, type KeyboardEvent } from 'react'
import { Chip, ChipBar } from '@/Components/primitives/Chip'
import { parseMgrsParts } from '../../lib/mgrsFormat'

export type MapSearchMode = 'free' | 'grid' | 'address' | 'latlng'

export interface GridParts {
  gzd: string
  sq: string
  east: string
  north: string
}

export interface LatLngParts {
  lat: string
  lng: string
}

export const EMPTY_GRID: GridParts = { gzd: '', sq: '', east: '', north: '' }
export const EMPTY_LATLNG: LatLngParts = { lat: '', lng: '' }

export function gridQueryOf(parts: GridParts): string {
  const { gzd, sq, east, north } = parts
  if (!/^\d{1,2}[A-Z]$/.test(gzd) || !/^[A-Z]{2}$/.test(sq)) return ''
  if (!east || east.length !== north.length) return ''
  return `${gzd} ${sq} ${east} ${north}`
}

export function latLngQueryOf(parts: LatLngParts): string {
  const lat = parts.lat.trim()
  const lng = parts.lng.trim()
  if (!lat || !lng) return ''
  return `${lat}, ${lng}`
}

const MODE_OPTIONS: { key: Exclude<MapSearchMode, 'free'>; label: string }[] = [
  { key: 'grid', label: 'Grid coords' },
  { key: 'address', label: 'Address' },
  { key: 'latlng', label: 'Lat/Lng' },
]

export function MapSearchModeBar({ mode, onChange }: {
  mode: MapSearchMode
  onChange: (mode: MapSearchMode) => void
}) {
  return (
    <ChipBar layout="fixed" className="border-t border-primary/6">
      {MODE_OPTIONS.map(opt => (
        <Chip
          key={opt.key}
          active={mode === opt.key}
          onClick={() => onChange(mode === opt.key ? 'free' : opt.key)}
        >
          {opt.label}
        </Chip>
      ))}
    </ChipBar>
  )
}

const CELL = 'bg-transparent outline-none text-sm font-mono text-primary placeholder:text-tertiary/60 text-center min-w-0 py-1.5'

export function GridSearchField({ parts, onChange, onSubmit }: {
  parts: GridParts
  onChange: (parts: GridParts) => void
  onSubmit: () => void
}) {
  const sqRef = useRef<HTMLInputElement>(null)
  const eastRef = useRef<HTMLInputElement>(null)
  const northRef = useRef<HTMLInputElement>(null)

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    onSubmit()
  }

  return (
    <div
      className="flex items-center flex-1 min-w-0 divide-x divide-primary/10"
      onKeyDown={handleKeyDown}
      role="group"
      aria-label="Grid coordinate"
    >
      <input
        value={parts.gzd}
        onChange={(e) => {
          const raw = e.target.value.toUpperCase()
          const whole = parseMgrsParts(raw)
          if (whole && whole.easting) {
            onChange({ gzd: whole.gzd, sq: whole.square, east: whole.easting, north: whole.northing })
            northRef.current?.focus()
            return
          }
          const v = raw.replace(/[^0-9A-Z]/g, '').slice(0, 3)
          onChange({ ...parts, gzd: v })
          if (/^\d{1,2}[A-Z]$/.test(v)) sqRef.current?.focus()
        }}
        placeholder="18S"
        aria-label="Grid zone designator"
        autoFocus
        className={`${CELL} w-14 shrink-0`}
      />
      <input
        ref={sqRef}
        value={parts.sq}
        onChange={(e) => {
          const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
          onChange({ ...parts, sq: v })
          if (v.length === 2) eastRef.current?.focus()
        }}
        placeholder="UJ"
        aria-label="100 km square"
        className={`${CELL} w-11 shrink-0`}
      />
      <input
        ref={eastRef}
        value={parts.east}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 5)
          onChange({ ...parts, east: v })
          if (v.length === 5) northRef.current?.focus()
        }}
        placeholder="Easting"
        aria-label="Easting"
        inputMode="numeric"
        className={`${CELL} flex-1`}
      />
      <input
        ref={northRef}
        value={parts.north}
        onChange={(e) => onChange({ ...parts, north: e.target.value.replace(/\D/g, '').slice(0, 5) })}
        placeholder="Northing"
        aria-label="Northing"
        inputMode="numeric"
        className={`${CELL} flex-1`}
      />
    </div>
  )
}

export function LatLngSearchField({ parts, onChange, onSubmit }: {
  parts: LatLngParts
  onChange: (parts: LatLngParts) => void
  onSubmit: () => void
}) {
  const lngRef = useRef<HTMLInputElement>(null)

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    onSubmit()
  }

  const clean = (raw: string) => raw.replace(/[^0-9.\-]/g, '').slice(0, 12)

  return (
    <div
      className="flex items-center flex-1 min-w-0 divide-x divide-primary/10"
      onKeyDown={handleKeyDown}
      role="group"
      aria-label="Latitude and longitude"
    >
      <input
        value={parts.lat}
        onChange={(e) => {
          const raw = e.target.value
          if (raw.includes(',')) {
            const [lat = '', lng = ''] = raw.split(',')
            onChange({ lat: clean(lat), lng: clean(lng) })
            lngRef.current?.focus()
            return
          }
          onChange({ ...parts, lat: clean(raw) })
        }}
        placeholder="Latitude"
        aria-label="Latitude"
        inputMode="decimal"
        autoFocus
        className={`${CELL} flex-1`}
      />
      <input
        ref={lngRef}
        value={parts.lng}
        onChange={(e) => onChange({ ...parts, lng: clean(e.target.value) })}
        placeholder="Longitude"
        aria-label="Longitude"
        inputMode="decimal"
        className={`${CELL} flex-1`}
      />
    </div>
  )
}
