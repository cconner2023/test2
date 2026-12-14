import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BearingReference } from '../lib/declination'
import { isLowPowerRenderer } from '../Components/MapOverlay/renderTier'

export type CoordDisplay = 'latlng' | 'mgrs' | 'utm'
export type LabelMode = 'always' | 'selected'
export type MapViewMode = 'flat' | '3d'
export type MapLayerKey = 'hillshade' | 'contours' | 'landcover' | 'water' | 'buildings' | 'roads'

interface MapPrefsState {
  bearingReference: BearingReference
  coordDisplay: CoordDisplay
  basemapId: string
  labelMode: LabelMode
  viewMode: MapViewMode
  hiddenLayers: MapLayerKey[]
  toggleLayer: (key: MapLayerKey) => void
  setBearingReference: (ref: BearingReference) => void
  setCoordDisplay: (mode: CoordDisplay) => void
  setBasemapId: (id: string) => void
  setLabelMode: (mode: LabelMode) => void
  setViewMode: (mode: MapViewMode) => void
}

export const useMapPrefsStore = create<MapPrefsState>()(
  persist(
    (set) => ({
      bearingReference: 'true',
      coordDisplay: 'mgrs',
      basemapId: 'osm',
      labelMode: 'selected',
      viewMode: isLowPowerRenderer() ? 'flat' : '3d',
      hiddenLayers: [],
      toggleLayer: (key) => set((s) => ({
        hiddenLayers: s.hiddenLayers.includes(key) ? s.hiddenLayers.filter(k => k !== key) : [...s.hiddenLayers, key],
      })),
      setBearingReference: (bearingReference) => set({ bearingReference }),
      setCoordDisplay: (coordDisplay) => set({ coordDisplay }),
      setBasemapId: (basemapId) => set({ basemapId }),
      setLabelMode: (labelMode) => set({ labelMode }),
      setViewMode: (viewMode) => set({ viewMode }),
    }),
    {
      name: 'map-prefs',
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<MapPrefsState>),
        ...(isLowPowerRenderer() ? { viewMode: 'flat' as const } : {}),
      }),
    },
  ),
)
