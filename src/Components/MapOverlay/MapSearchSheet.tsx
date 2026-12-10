import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Globe, Grid3x3, Search } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { TextInput } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { ListGroupLabel } from '@/Components/primitives/Section'
import { EMPTY_MGRS_GRID, MgrsGridInput, mgrsGridString, type MgrsGridValue } from '@/Components/DomainInputs'
import { SearchResultRow } from '@/Components/SearchResults'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { parseMgrsParts } from '../../lib/mgrsFormat'
import { geocodeErrorMessage, resolveExact, searchAddresses, type GeoBias, type SearchResult } from './searchResolver'

export type MapSearchMode = 'grid' | 'address' | 'latlng'

const MODE_TITLE: Record<MapSearchMode, string> = {
  grid: 'Grid coords',
  address: 'Address',
  latlng: 'Lat/Lng',
}

export function mapSearchModeItems(open: (mode: MapSearchMode) => void): ContextMenuItem[] {
  return [
    { key: 'grid', label: MODE_TITLE.grid, icon: Grid3x3, onAction: () => open('grid') },
    { key: 'address', label: MODE_TITLE.address, icon: Building2, onAction: () => open('address') },
    { key: 'latlng', label: MODE_TITLE.latlng, icon: Globe, onAction: () => open('latlng') },
  ]
}

export function MapSearchSheet({ mode, gridAnchor, bias, onClose, onPick }: {
  mode: MapSearchMode | null
  gridAnchor: string
  bias?: GeoBias | null
  onClose: () => void
  onPick: (result: SearchResult) => void
}) {
  const [grid, setGrid] = useState<MgrsGridValue>(EMPTY_MGRS_GRID)
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [address, setAddress] = useState('')
  const [hits, setHits] = useState<SearchResult[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const anchorRef = useRef(gridAnchor)
  anchorRef.current = gridAnchor

  useEffect(() => {
    if (!mode) return
    setError(null)
    if (mode === 'grid') {
      const parts = parseMgrsParts(anchorRef.current)
      setGrid({ gzd: parts?.gzd ?? '', sq: parts?.square ?? '', east: '', north: '' })
    }
    if (mode === 'latlng') {
      setLat('')
      setLng('')
    }
    if (mode === 'address') {
      setHits([])
      setPending(false)
    }
  }, [mode])

  const query = mode === 'grid'
    ? mgrsGridString(grid)
    : mode === 'latlng'
      ? (lat.trim() && lng.trim() ? `${lat.trim()}, ${lng.trim()}` : '')
      : ''
  const exact = useMemo(() => (query ? resolveExact(query) : null), [query])

  const take = (result: SearchResult) => {
    onPick(result)
    onClose()
  }

  const goExact = () => {
    if (exact) take(exact)
  }

  const runAddress = async () => {
    const q = address.trim()
    if (!q || pending) return
    setPending(true)
    setError(null)
    try {
      const found = await searchAddresses(q, 6, bias)
      setHits(found)
      if (found.length === 0) setError('No address matched — try the street without a building number')
    } catch (e) {
      setHits([])
      setError(geocodeErrorMessage(e))
    } finally {
      setPending(false)
    }
  }

  const clean = (raw: string) => raw.replace(/[^0-9.\-]/g, '').slice(0, 12)

  const actions = mode === 'address' && address.trim() && !pending
    ? <PillButton icon={Search} iconSize={18} onClick={() => void runAddress()} label="Search addresses" />
    : undefined

  return (
    <PaneSurface
      isOpen={!!mode}
      onClose={onClose}
      title={mode ? MODE_TITLE[mode] : ''}
      actions={actions}
      side="left"
      inset={252}
      zIndex={1250}
      desktopZIndex={1030}
      maxHeight={75}
    >
      <div className="pb-4">
        {mode === 'grid' && (
          <MgrsGridInput value={grid} onChange={setGrid} onComplete={goExact} />
        )}
        {mode === 'latlng' && (
          <>
            <TextInput
              label="Latitude"
              value={lat}
              onChange={(v) => {
                if (v.includes(',')) {
                  const [a = '', b = ''] = v.split(',')
                  setLat(clean(a))
                  setLng(clean(b))
                  return
                }
                setLat(clean(v))
              }}
              placeholder="38.89767"
              inputMode="decimal"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); goExact() } }}
            />
            <TextInput
              label="Longitude"
              value={lng}
              onChange={(v) => setLng(clean(v))}
              placeholder="-77.03655"
              inputMode="decimal"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); goExact() } }}
            />
          </>
        )}
        {mode === 'address' && (
          <TextInput
            label="Address"
            value={address}
            onChange={(v) => { setAddress(v); setError(null) }}
            placeholder="Street, city, place"
            autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void runAddress() } }}
          />
        )}

        {pending && <SkeletonRows count={3} variant="text" divided={false} />}
        {error && <ErrorDisplay type="error" strip message={error} />}

        {mode !== 'address' && exact && (
          <>
            <ListGroupLabel>Match</ListGroupLabel>
            <SearchResultRow text={exact.label} subtitle="Go to on map" onClick={() => take(exact)} />
          </>
        )}

        {mode === 'address' && hits.length > 0 && (
          <>
            <ListGroupLabel>Results</ListGroupLabel>
            {hits.map((hit) => (
              <SearchResultRow
                key={`${hit.lat},${hit.lng}`}
                text={hit.label}
                subtitle={hit.detail}
                onClick={() => take(hit)}
              />
            ))}
          </>
        )}
      </div>
    </PaneSurface>
  )
}
