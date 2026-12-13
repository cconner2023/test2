import { Building2, Globe, Grid3x3, MapPin, X, type LucideIcon, History } from 'lucide-react';
import { SearchDropdownGroup } from '@/Components/primitives/SearchDropdown'
import { SearchResultRow } from '@/Components/SearchResults'
import { useMapSearchStore } from '@/stores/useMapSearchStore'
import {
    MAP_FACETS,
    MAP_FACET_HINT,
    MAP_FACET_LABEL,
    type MapSearchFacet,
} from '@/Hooks/search/searchScope'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { SearchResultType } from '@/Types/CatTypes'

const FACET_ICON: Record<MapSearchFacet, LucideIcon> = {
    pins: MapPin,
    address: Building2,
    mgrs: Grid3x3,
    latlng: Globe,
}

const RESULT_TITLE: Record<MapSearchFacet, string> = {
    pins: 'Pins',
    address: 'Addresses',
    mgrs: 'Match',
    latlng: 'Match',
}

const TINT = 'bg-themeyellow/15 text-themeyellow'

export function MapSearchFacets({ onQueryChange }: { onQueryChange: (value: string) => void }) {
    const facet = useMapSearchStore(s => s.facet)
    const setFacet = useMapSearchStore(s => s.setFacet)
    const gridAnchor = useMapSearchStore(s => s.gridAnchor)

    const pick = (next: MapSearchFacet) => {
        setFacet(next)
        onQueryChange(next === 'mgrs' && gridAnchor ? `${gridAnchor} ` : '')
    }

    const leave = () => {
        setFacet(null)
        onQueryChange('')
    }

    const holdFocus = (e: ReactMouseEvent) => e.preventDefault()

    if (facet) {
        return (
            <div onMouseDown={holdFocus}>
                <SearchDropdownGroup title="Searching">
                    <SearchResultRow
                        icon={FACET_ICON[facet]}
                        tint={TINT}
                        text={MAP_FACET_LABEL[facet]}
                        subtitle={MAP_FACET_HINT[facet]}
                        onClick={leave}
                    />
                    <SearchResultRow
                        icon={X}
                        text="Search the whole map"
                        onClick={leave}
                    />
                </SearchDropdownGroup>
            </div>
        )
    }

    return (
        <div onMouseDown={holdFocus}>
            <SearchDropdownGroup title="Search by">
                {MAP_FACETS.map(key => (
                    <SearchResultRow
                        key={key}
                        icon={FACET_ICON[key]}
                        tint={TINT}
                        text={MAP_FACET_LABEL[key]}
                        subtitle={MAP_FACET_HINT[key]}
                        onClick={() => pick(key)}
                    />
                ))}
            </SearchDropdownGroup>
        </div>
    )
}

export function MapSearchBlank({
    results,
    onResultClick,
    onQueryChange,
}: {
    results: SearchResultType[]
    onResultClick: (result: SearchResultType) => void
    onQueryChange: (value: string) => void
}) {
    const facet = useMapSearchStore(s => s.facet)
    const recents = useMapSearchStore(s => s.recentSearches)
    const clearRecents = useMapSearchStore(s => s.clearRecents)
    const showRecents = recents.length > 0 && results.length === 0
        && (facet === null || facet === 'address')

    return (
        <>
            <MapSearchFacets onQueryChange={onQueryChange} />

            {facet && results.length > 0 && (
                <SearchDropdownGroup title={RESULT_TITLE[facet]}>
                    {results.map(result => (
                        <SearchResultRow
                            key={`${result.type}-${result.id}`}
                            text={result.text}
                            subtitle={result.data?.featureSubtitle ?? result.data?.subtitle}
                            onClick={() => onResultClick(result)}
                        />
                    ))}
                </SearchDropdownGroup>
            )}

            {showRecents && (
                <SearchDropdownGroup
                    title="Recent"
                    trailing={(
                        <button
                            type="button"
                            onClick={clearRecents}
                            className="text-[9pt] text-tertiary hover:text-primary"
                            title="Clear recent searches"
                        >
                            Clear
                        </button>
                    )}
                >
                    {recents.map(entry => (
                        <SearchResultRow
                            key={`${entry.ts}-${entry.label}`}
                            text={entry.label}
                            subtitle={entry.query !== entry.label ? entry.query : undefined}
                            onClick={() => onResultClick({
                                type: 'map-place',
                                id: `place:recent:${entry.ts}`,
                                icon: History,
                                text: entry.label,
                                data: {
                                    mapPlace: { query: entry.query, lat: entry.lat, lng: entry.lng, label: entry.label },
                                    subtitle: 'Recent map search',
                                },
                            })}
                        />
                    ))}
                </SearchDropdownGroup>
            )}
        </>
    )
}
