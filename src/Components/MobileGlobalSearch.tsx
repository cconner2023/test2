import { SearchResults } from './SearchResults'
import type { SearchResultType } from '../Types/CatTypes'

interface MobileGlobalSearchProps {
  isOpen: boolean
  value: string
  onClose: () => void
  results: SearchResultType[]
  isSearching: boolean
  onResultClick: (result: SearchResultType) => void
}

const BELOW_HEADER = 'calc(var(--sat, 0px) + var(--nav-h,4rem))'

export function MobileGlobalSearch({ isOpen, value, onClose, results, isSearching, onResultClick }: MobileGlobalSearchProps) {
  if (!isOpen) return null
  const hasQuery = value.trim().length > 0

  return (
    <>
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 z-[45]"
        style={{ top: BELOW_HEADER }}
        onPointerDown={onClose}
      />
      {hasQuery && (
        <div
          className="absolute inset-x-0 z-[46] px-3 pt-1 flex flex-col pointer-events-none"
          style={{ top: BELOW_HEADER, maxHeight: `calc(100% - ${BELOW_HEADER} - var(--sab, 0px) - 0.75rem)` }}
        >
          <div className="pointer-events-auto min-h-0 flex flex-col">
            <SearchResults
              results={results}
              searchTerm={value}
              onResultClick={onResultClick}
              isSearching={isSearching}
            />
          </div>
        </div>
      )}
    </>
  )
}
