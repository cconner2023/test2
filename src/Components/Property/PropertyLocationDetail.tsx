import { useCallback } from 'react'
import { usePropertyPhotoUrl } from '../../lib/propertyPhotoService'
import { Download } from 'lucide-react'
import type { LocalPropertyItem, LocalPropertyLocation, HolderInfo } from '../../Types/PropertyTypes'
import { downloadBlob } from '../../Utilities/downloadUtils'
import { dataUrlToBlob } from '../../Utilities/imageUtils'
import { PropertyLocationTree } from './PropertyLocationTree'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { ItemTimeline } from '../Timeline/ItemTimeline'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { INSET } from '@/Components/primitives/rowDensity'

const EMPTY_HOLDERS: Map<string, HolderInfo> = new Map()

interface PropertyLocationDetailProps {
  location: LocalPropertyLocation
  locations: LocalPropertyLocation[]
  items: LocalPropertyItem[]
  holders?: Map<string, HolderInfo>
  onNavigateZone: (locationId: string) => void
  onSelectItem: (item: LocalPropertyItem) => void
  onOpenItemMenu?: (item: LocalPropertyItem, rect: DOMRect) => void
  onOpenLocationMenu?: (loc: LocalPropertyLocation, rect: DOMRect) => void
  cardHost?: CardMorphHost
}

export function PropertyLocationDetail({
  location,
  locations,
  items,
  holders,
  onNavigateZone,
  onSelectItem,
  onOpenItemMenu,
  onOpenLocationMenu,
  cardHost,
}: PropertyLocationDetailProps) {
  const isMobile = useIsMobile()

  const photoUrl = usePropertyPhotoUrl(location)
  const photoExt = photoUrl?.startsWith('data:image/png') ? 'png' : 'jpg'
  const photoFilename = `${(location.name || 'photo').trim().replace(/[^\w.-]+/g, '_') || 'photo'}.${photoExt}`
  const handleDownloadPhoto = useCallback(() => {
    if (photoUrl) downloadBlob(dataUrlToBlob(photoUrl), photoFilename)
  }, [photoUrl, photoFilename])

  return (
    <div className="flex flex-col pt-1 pb-2">
      {photoUrl && (
        <button
          type="button"
          onClick={handleDownloadPhoto}
          className={`w-full flex items-center gap-2 ${INSET} py-2 text-left hover:bg-secondary/5 active:opacity-70 transition-colors`}
        >
          <span className="flex-1 min-w-0 text-[10pt] text-primary truncate">{photoFilename}</span>
          <Download size={15} className="shrink-0 text-tertiary" />
        </button>
      )}

      <PropertyLocationTree
        rootId={location.id}
        locations={locations}
        items={items}
        holders={holders}
        onSelectLocation={(loc) => onNavigateZone(loc.id)}
        onSelectItem={onSelectItem}
        onOpenItemMenu={onOpenItemMenu}
        onOpenLocationMenu={onOpenLocationMenu}
      />

      {location.kind === 'vehicle' && (
        <div className="pb-3">
          <ItemTimeline
            subjectId={location.id}
            clinicId={location.clinic_id}
            locations={locations}
            holders={holders ?? EMPTY_HOLDERS}
            hideWhenEmpty
            cardHost={cardHost}
            zIndex={isMobile ? 1300 : undefined}
          />
        </div>
      )}
    </div>
  )
}
