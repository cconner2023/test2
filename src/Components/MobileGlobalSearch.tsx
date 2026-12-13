import { SearchResults } from './SearchResults'
import { MapSearchBlank } from './MapOverlay/MapSearchFacets'
import { useTopShellCard } from '../stores/useShellStore'
import { useMapSearchStore } from '../stores/useMapSearchStore'
import type { SearchResultType } from '../Types/CatTypes'

interface MobileGlobalSearchProps {
  isOpen: boolean
  value: string
  onClose: () => void
  onQueryChange: (value: string) => void
  results: SearchResultType[]
  isSearching: boolean
  onResultClick: (result: SearchResultType) => void
}

const BELOW_HEADER = 'calc(var(--sat, 0px) + var(--nav-h,4rem))'

export function MobileGlobalSearch({ isOpen, value, onClose, onQueryChange, results, isSearching, onResultClick }: MobileGlobalSearchProps) {
  const scope = useTopShellCard()?.searchScope ?? null
  const facet = useMapSearchStore(s => s.facet)
  const isMap = scope === 'map'

  if (!isOpen) return null

  const term = isMap && facet ? '' : value
  const blankState = isMap
    ? <MapSearchBlank results={results} onResultClick={onResultClick} onQueryChange={onQueryChange} />
    : undefined
  const showCard = term.trim().length > 0 || !!blankState

  return (
    <>
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 z-[45]"
        style={{ top: BELOW_HEADER }}
        onPointerDown={onClose}
      />
      {showCard && (
        <div
          className="absolute inset-x-0 z-[46] px-3 pt-1 flex flex-col pointer-events-none"
          style={{ top: BELOW_HEADER, maxHeight: `calc(100% - ${BELOW_HEADER} - var(--sab, 0px) - 0.75rem)` }}
        >
          <div className="pointer-events-auto min-h-0 flex flex-col">
            <SearchResults
              results={results}
              searchTerm={term}
              onResultClick={onResultClick}
              isSearching={isSearching}
              blankState={blankState}
              hideIcons={isMap}
            />
          </div>
        </div>
      )}
    </>
  )
}
