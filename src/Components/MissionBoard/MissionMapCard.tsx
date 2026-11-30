import { useRef, useEffect, useState } from 'react'
import { Map as MapLibreMap, Marker } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Map as MapIcon } from 'lucide-react'
import { useGeolocation } from '../../Hooks/useGeolocation'
import { useTheme } from '../../Utilities/ThemeContext'
import { TILE_THEME_LIGHT, TILE_THEME_DARK } from '../MapOverlay/ThemedTileLayer'
import type { OverlayFeature } from '../../Types/MapOverlayTypes'
import { resolveColor } from '../../Types/MapOverlayTypes'
import { createPinElement } from '../MapOverlay/WaypointIcon'
import { computeOverlayBbox } from '../../lib/mapTileService'
import { addOverlayLayers, applyBasemap, baseStyle, bboxBounds, setOverlayData, toLibreZoom } from '../MapOverlay/maplibreKit'

const DEFAULT_CENTER: [number, number] = [38.8977, -77.0365]
const DEFAULT_ZOOM = 13

interface MissionMapCardProps {
  onClick: () => void
  overlayFeatures?: OverlayFeature[]
  overlayId?: string
}

export function MissionMapCard({ onClick, overlayFeatures, overlayId: _overlayId }: MissionMapCardProps) {
  const { theme } = useTheme()
  const { position, startWatching, stopWatching } = useGeolocation()
  const mapDivRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const gpsMarkerRef = useRef<Marker | null>(null)
  const markersRef = useRef<Marker[]>([])
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const tileTheme = theme === 'dark' ? TILE_THEME_DARK : TILE_THEME_LIGHT

  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: mapDivRef.current,
        style: baseStyle(tileTheme),
        center: [DEFAULT_CENTER[1], DEFAULT_CENTER[0]],
        zoom: toLibreZoom(DEFAULT_ZOOM),
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
      })
    } catch {
      setFailed(true)
      return
    }
    map.once('style.load', () => {
      addOverlayLayers(map, 'ov')
      setReady(true)
    })
    mapRef.current = map
    const t = setTimeout(() => map.resize(), 60)
    return () => {
      clearTimeout(t)
      markersRef.current.forEach(m => m.remove())
      markersRef.current = []
      gpsMarkerRef.current = null
      map.remove()
      mapRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    applyBasemap(map, { theme: tileTheme, below: 'ov-area-fill' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, theme])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const features = overlayFeatures ?? []
    setOverlayData(map, 'ov', features)
    markersRef.current.forEach(m => m.remove())
    markersRef.current = []
    for (const feature of features) {
      const geom = feature.geometry
      if (feature.type !== 'waypoint' && feature.label && geom.length >= 2) {
        let at: [number, number]
        if (feature.type === 'area') {
          at = [geom.reduce((t, p) => t + p[0], 0) / geom.length, geom.reduce((t, p) => t + p[1], 0) / geom.length]
        } else {
          const mid = Math.floor((geom.length - 1) / 2)
          at = [(geom[mid][0] + geom[mid + 1][0]) / 2, (geom[mid][1] + geom[mid + 1][1]) / 2]
        }
        const chip = document.createElement('div')
        chip.className = 'map-chip'
        chip.textContent = feature.label
        markersRef.current.push(new Marker({ element: chip, anchor: 'bottom', offset: [0, -8] }).setLngLat([at[1], at[0]]).addTo(map))
      }
      if (feature.type !== 'waypoint' || geom.length === 0) continue
      const [lat, lng] = geom[0]
      const color = resolveColor(feature.style?.color ?? 'var(--color-themeblue2)')
      const pin = createPinElement(feature.waypoint_type, color, { tracking: feature.tracking })
      pin.el.style.pointerEvents = 'none'
      markersRef.current.push(new Marker({ element: pin.el, anchor: 'top-left', offset: [-pin.anchorX, -pin.anchorY] }).setLngLat([lng, lat]).addTo(map))
    }
    if (features.length > 0 && !position) {
      const bbox = computeOverlayBbox(features)
      if (bbox) map.fitBounds(bboxBounds(bbox), { padding: 20, maxZoom: toLibreZoom(14), duration: 0 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, overlayFeatures])

  useEffect(() => {
    startWatching()
    return () => stopWatching()
  }, [startWatching, stopWatching])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !position) return
    const lngLat: [number, number] = [position.lng, position.lat]
    if (gpsMarkerRef.current) {
      gpsMarkerRef.current.setLngLat(lngLat)
    } else {
      const pin = createPinElement('friendly', '#3B82F6')
      pin.el.style.pointerEvents = 'none'
      gpsMarkerRef.current = new Marker({ element: pin.el, anchor: 'top-left', offset: [-pin.anchorX, -pin.anchorY] }).setLngLat(lngLat).addTo(map)
      if ((overlayFeatures ?? []).length === 0) map.jumpTo({ center: lngLat })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position])

  return (
    <div className="relative w-full h-full">
      {failed
        ? <div className="w-full h-full flex items-center justify-center bg-themewhite2 text-tertiary"><MapIcon size={18} /></div>
        : <div ref={mapDivRef} className="w-full h-full" />}
      {/* Transparent tap target over the map */}
      <div
        className="absolute inset-0 z-[500] cursor-pointer"
        onClick={onClick}
      />
      {position && (
        <span className="absolute top-1.5 left-1.5 z-[600] text-[9pt] md:text-[9pt] font-semibold px-1.5 py-0.5 rounded bg-themewhite/80 text-secondary pointer-events-none">
          GPS
        </span>
      )}
    </div>
  )
}
