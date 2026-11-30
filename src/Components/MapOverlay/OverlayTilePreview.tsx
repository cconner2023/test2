import { useRef, useEffect, useState } from 'react'
import { Map as MapLibreMap, Marker } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useTheme } from '../../Utilities/ThemeContext'
import { getTileTheme } from './ThemedTileLayer'
import { computeOverlayBbox } from '../../lib/mapTileService'
import type { OverlayFeature } from '../../Types/MapOverlayTypes'
import { resolveColor } from '../../Types/MapOverlayTypes'
import { createPinElement } from './WaypointIcon'
import { addOverlayLayers, applyBasemap, baseStyle, bboxBounds, setOverlayData, toLibreZoom } from './maplibreKit'
import { OverlaySnapshot } from './OverlaySnapshot'

/**
 * Static, non-interactive map preview with REAL themed tiles. Unlike
 * OverlaySnapshot (a tile-less SVG of geometry only), this mounts a locked
 * Leaflet map and renders the actual basemap behind the features — served
 * offline from the per-overlay IDB tile cache (getTileFromCache), falling
 * back to network only when a tile isn't cached.
 *
 * No GPS watcher, no controls, no panning — cheap enough for a detail panel
 * (1–2 instances), but heavier than OverlaySnapshot. Prefer OverlaySnapshot
 * for scrolling lists / message bubbles where live tiles aren't worth it.
 *
 * NO-PHI INVARIANT: renders only geometry/labels/glyphs already on the
 * OverlayFeature.
 */
interface OverlayTilePreviewProps {
  features: OverlayFeature[]
  /** Overlay whose downloaded tiles back the offline cache. Uncached tiles fall back to network. */
  overlayId?: string
  /** Tile source the overlay's tiles were cached under (defaults to OSM street). */
  basemapId?: string
  onClick?: () => void
  className?: string
}

export function OverlayTilePreview({ features, overlayId, basemapId, onClick, className }: OverlayTilePreviewProps) {
  const { theme, themeName } = useTheme()
  const mapDivRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<Marker[]>([])
  const wrapRef = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState<{ w: number; h: number } | null>(null)
  const tileTheme = getTileTheme(themeName, theme)

  useEffect(() => {
    const el = wrapRef.current
    if (!el || visible) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        io.disconnect()
        setVisible(true)
      }
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible || !mapDivRef.current || mapRef.current) return
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: mapDivRef.current,
        style: baseStyle(tileTheme),
        center: [0, 0],
        zoom: toLibreZoom(13),
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
      })
    } catch {
      const el = wrapRef.current
      setFailed({ w: el?.clientWidth || 240, h: el?.clientHeight || 120 })
      return
    }
    map.once('style.load', () => {
      addOverlayLayers(map, 'ov', { readOnly: false })
      setReady(true)
    })
    mapRef.current = map
    const t = setTimeout(() => map.resize(), 60)
    return () => {
      clearTimeout(t)
      markersRef.current.forEach(m => m.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    applyBasemap(map, { basemapId, theme: tileTheme, overlayId, useCache: !!overlayId, below: 'ov-area-fill' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, theme, themeName, overlayId, basemapId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    setOverlayData(map, 'ov', features)
    markersRef.current.forEach(m => m.remove())
    markersRef.current = []
    for (const feature of features) {
      if (feature.type !== 'waypoint' && feature.label && feature.geometry.length >= 2) {
        const pts = feature.geometry
        let at: [number, number]
        if (feature.type === 'area') {
          at = [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length]
        } else {
          const mid = Math.floor((pts.length - 1) / 2)
          at = [(pts[mid][0] + pts[mid + 1][0]) / 2, (pts[mid][1] + pts[mid + 1][1]) / 2]
        }
        const chip = document.createElement('div')
        chip.className = 'map-chip'
        chip.textContent = feature.label
        markersRef.current.push(new Marker({ element: chip, anchor: 'bottom', offset: [0, -8] }).setLngLat([at[1], at[0]]).addTo(map))
      }
      if (feature.type !== 'waypoint' || feature.geometry.length === 0) continue
      const [lat, lng] = feature.geometry[0]
      const color = resolveColor(feature.style?.color ?? 'var(--color-themeblue2)')
      const pin = createPinElement(feature.waypoint_type, color, { tracking: feature.tracking })
      pin.el.style.pointerEvents = 'none'
      markersRef.current.push(new Marker({ element: pin.el, anchor: 'top-left', offset: [-pin.anchorX, -pin.anchorY] }).setLngLat([lng, lat]).addTo(map))
    }
    const bbox = computeOverlayBbox(features)
    if (bbox) map.fitBounds(bboxBounds(bbox), { padding: 16, maxZoom: toLibreZoom(16), duration: 0 })
  }, [ready, features])

  if (failed) {
    return <OverlaySnapshot features={features} width={failed.w} height={failed.h} onClick={onClick} className={className} />
  }

  return (
    <div ref={wrapRef} className={`relative overflow-hidden bg-themewhite2 ${className ?? ''}`}>
      <div ref={mapDivRef} className="w-full h-full" />
      {onClick && (
        <div className="absolute inset-0 z-[500] cursor-pointer active:scale-[0.99] transition-transform" onClick={onClick} />
      )}
    </div>
  )
}
