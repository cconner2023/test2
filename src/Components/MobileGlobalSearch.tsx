import { SearchResults } from './SearchResults'
import { useShellSearchStore } from '../stores/useShellSearchStore'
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
  const takeover = useShellSearchStore(s => s.takeover)
  if (!isOpen) return null

  const term = takeover ? takeover.value : value
  const hasQuery = term.trim().length > 0
  const showCard = takeover
    ? hasQuery || !!takeover.blankState || !!takeover.footer
    : hasQuery

  const handlePick = (result: SearchResultType) => {
    if (!takeover) {
      onResultClick(result)
      return
    }
    if (takeover.onResultClick(result) === true) return
    onClose()
  }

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
              results={takeover ? takeover.results : results}
              searchTerm={term}
              onResultClick={handlePick}
              isSearching={takeover ? !!takeover.isSearching : isSearching}
              blankState={takeover?.blankState}
              footer={takeover?.footer}
              hideIcons={takeover?.hideIcons}
            />
          </div>
        </div>
      )}
    </>
  )
}
