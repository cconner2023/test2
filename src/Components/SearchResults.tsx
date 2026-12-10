import { useState, useEffect, useMemo } from 'react';
import {
    LayoutGrid, Stethoscope, ListTree, Pill, GraduationCap, ClipboardCheck,
    Calculator, User, Users, MessageSquare, CalendarDays, Layers, MapPin,
    Package, Warehouse, FileText, Search, Phone, Building2, BookOpenText, Shield, IdCard, SlidersHorizontal, type LucideIcon,
} from 'lucide-react';
import type { SearchResultType } from "../Types/CatTypes";
import { SkeletonRows } from '@/Components/primitives/Skeleton';
import { SearchDropdownCard } from '@/Components/primitives/SearchDropdown';
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs';
import { kbCategories } from '../Data/KnowledgeBaseCategories'
import { SEARCH_BUCKETS, bucketOf, type SearchBucket } from '@/Hooks/search/searchScope'

export interface SearchResultsProps {
    results: SearchResultType[]
    searchTerm: string
    onResultClick: (result: SearchResultType) => void
    isSearching?: boolean
    className?: string
    blankState?: React.ReactNode
    footer?: React.ReactNode
    hideIcons?: boolean
}

// Per-type avatar: icon + tint for the leading circle, label for the fallback subtitle.
const TYPE_CONFIG: Record<string, { label: string; icon: LucideIcon; tint: string }> = {
    category: { label: 'Category', icon: LayoutGrid, tint: 'bg-themeblue3/15 text-themeblue1' },
    CC: { label: 'Complaint', icon: Stethoscope, tint: 'bg-themeblue3/10 text-themeblue1' },
    medication: { label: 'Medication', icon: Pill, tint: 'bg-themeyellowlow/30 text-secondary' },
    training: { label: 'Guideline', icon: GraduationCap, tint: 'bg-themeblue3/10 text-themeblue1' },
    DDX: { label: 'DDX', icon: ListTree, tint: 'bg-themeblue3/10 text-themeblue1' },
    screener: { label: 'Screener', icon: ClipboardCheck, tint: 'bg-themegreen/15 text-themegreen' },
    calculator: { label: 'Calculator', icon: Calculator, tint: 'bg-themeblue2/15 text-themeblue2' },
    'chat-contact': { label: 'Chat', icon: User, tint: 'bg-themeblue1/15 text-themeblue1' },
    'chat-group': { label: 'Group', icon: Users, tint: 'bg-themeblue1/15 text-themeblue1' },
    'chat-message': { label: 'Message', icon: MessageSquare, tint: 'bg-themeblue1/15 text-themeblue1' },
    'calendar-event': { label: 'Event', icon: CalendarDays, tint: 'bg-themepurple/15 text-themepurple' },
    'map-overlay': { label: 'Map', icon: Layers, tint: 'bg-themeyellow/15 text-themeyellow' },
    'map-feature': { label: 'Map pin', icon: MapPin, tint: 'bg-themeyellow/15 text-themeyellow' },
    'property-item': { label: 'Item', icon: Package, tint: 'bg-themeblue2/15 text-themeblue2' },
    'property-zone': { label: 'Zone', icon: Warehouse, tint: 'bg-themeblue2/15 text-themeblue2' },
    'da2062': { label: 'DA 2062', icon: FileText, tint: 'bg-themeblue2/15 text-themeblue2' },
    'tracking-entry': { label: 'Tracking', icon: IdCard, tint: 'bg-themeredred/15 text-themeredred' },
    call: { label: 'Call', icon: Phone, tint: 'bg-themeblue1/15 text-themeblue1' },
    'roster-member': { label: 'Roster', icon: Shield, tint: 'bg-themegreen/15 text-themegreen' },
    'admin-user': { label: 'User', icon: User, tint: 'bg-themeblue3/10 text-themeblue1' },
    'admin-clinic': { label: 'Clinic', icon: Building2, tint: 'bg-themeblue3/10 text-themeblue1' },
    'admin-location': { label: 'Location', icon: MapPin, tint: 'bg-themeblue3/10 text-themeblue1' },
    'kb-entry': { label: 'Knowledge Base', icon: BookOpenText, tint: 'bg-themeblue3/10 text-themeblue1' },
    'guide-section': { label: 'Guide', icon: BookOpenText, tint: 'bg-themewhite2 text-secondary' },
    'map-place': { label: 'Place', icon: MapPin, tint: 'bg-themeyellow/15 text-themeyellow' },
    'settings-item': { label: 'Settings', icon: SlidersHorizontal, tint: 'bg-themewhite2 text-secondary' },
}

const FALLBACK_TYPE = { label: '', icon: Search, tint: 'bg-themewhite2 text-tertiary' }

type Scope = 'all' | SearchBucket

const SCOPE_LABEL: Record<SearchBucket, string> = {
    clinical: 'Clinical',
    comms: 'Comms',
    property: 'Property',
    calendar: 'Calendar',
    map: 'Map',
    settings: 'Settings',
    guide: 'Guide',
    people: 'People',
}

const SCOPES: { key: SearchBucket; label: string }[] =
    SEARCH_BUCKETS.map(key => ({ key, label: SCOPE_LABEL[key] }))

const TRAINING_LABELS: Record<string, string> = {
    medcom: 'MEDCOM',
    'stp-task': 'STP task',
}

function typeLabel(result: SearchResultType): string {
    if (result.type === 'training' && result.data?.guidelineType) {
        const label = TRAINING_LABELS[result.data.guidelineType]
        if (label) return label
    }
    return (TYPE_CONFIG[result.type] ?? FALLBACK_TYPE).label
}

/** Secondary line: the result's context (breadcrumb / subtitle) when it has
 *  one, prefixed by its type so the row still says what kind of thing it is. */
function subtitleFor(result: SearchResultType): string {
    const d = result.data
    let detail: string | undefined
    if ((result.type === 'CC' || result.type === 'DDX') && d?.categoryRef) detail = d.categoryRef.text
    else if (result.type === 'training' && d?.guidelineType === 'stp-task' && d.skillLevel) detail = `${d.skillLevel} › ${d.subjectArea}`
    else if (result.type === 'training' && d?.guidelineType === 'medcom' && d?.categoryRef) detail = d.categoryRef.text
    else if ((result.type === 'screener' || result.type === 'calculator') && d?.kbCategoryId) detail = kbCategories.find(c => c.id === d.kbCategoryId)?.description
    else if ((result.type === 'chat-message' || result.type === 'chat-contact') && d?.chatSubtitle) detail = d.chatSubtitle
    else if (result.type === 'calendar-event' && d?.eventSubtitle) detail = d.eventSubtitle
    else if (result.type === 'map-feature' && d?.featureSubtitle) detail = d.featureSubtitle
    else if ((result.type === 'property-item' || result.type === 'da2062') && d?.propertySubtitle) detail = d.propertySubtitle
    else if (d?.subtitle) detail = d.subtitle
    const label = typeLabel(result)
    if (!detail) return label
    return label ? `${label} · ${detail}` : detail
}

export function SearchResultRow({
    icon: Icon,
    tint = 'bg-themewhite2 text-tertiary',
    text,
    subtitle,
    onClick,
}: {
    icon?: LucideIcon
    tint?: string
    text: string
    subtitle?: string
    onClick: () => void
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-themewhite2 active:bg-themewhite2 transition-colors"
        >
            {Icon && (
                <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tint}`}>
                    <Icon className="w-[18px] h-[18px]" />
                </span>
            )}
            <span className="flex-1 min-w-0">
                <span className="block text-[11pt] text-primary truncate">{text}</span>
                {subtitle && <span className="block text-[9pt] text-tertiary truncate mt-0.5">{subtitle}</span>}
            </span>
        </button>
    )
}

export function SearchResults({
    results,
    searchTerm,
    onResultClick,
    isSearching = false,
    className = '',
    blankState,
    footer,
    hideIcons = false,
}: SearchResultsProps) {
    // Refining a query keeps the previous results on screen; the skeleton is only for
    // a search with nothing to show yet.
    const showLoading = isSearching && results.length === 0
    const [scope, setScope] = useState<Scope>('all')

    // Reset to All only when the box is emptied — a chosen scope survives typing.
    useEffect(() => { if (!searchTerm.trim()) setScope('all') }, [searchTerm])

    const counts = useMemo(() => {
        const c: Record<string, number> = {}
        for (const r of results) {
            const s = bucketOf(r.type)
            c[s] = (c[s] ?? 0) + 1
        }
        return c
    }, [results])

    const visible = useMemo(
        () => scope === 'all' ? results : results.filter(r => bucketOf(r.type) === scope),
        [results, scope],
    )

    if (!searchTerm.trim()) {
        if (!blankState && !footer) return null
        return (
            <SearchDropdownCard selfScroll className={`pt-1 ${className}`} footer={footer}>
                {blankState && <div className="min-h-0 overflow-y-auto overscroll-contain pb-2">{blankState}</div>}
            </SearchDropdownCard>
        )
    }

    const presentScopes = SCOPES.filter(s => counts[s.key] > 0)

    let body: React.ReactNode
    if (showLoading) {
        body = <SkeletonRows count={5} variant="avatar" divided={false} className="py-1" />
    } else if (results.length === 0) {
        body = (
            <div className="px-4 py-6 text-center">
                <p className="text-[10pt] text-primary">No results for "{searchTerm.trim()}"</p>
                <p className="text-[9pt] text-tertiary mt-1">Try different keywords</p>
            </div>
        )
    } else {
        body = (
            <>
                {presentScopes.length >= 2 && (
                    <UnderlineTabs
                        tabs={[{ key: 'all' as Scope, label: 'All' }, ...presentScopes]}
                        value={scope}
                        onChange={setScope}
                        ariaLabel="Result type"
                        className="shrink-0 px-4 mb-1 border-b border-primary/6"
                    />
                )}
                <div className="min-h-0 overflow-y-auto overscroll-contain pb-2">
                    {visible.map((result, index) => {
                        const { icon, tint } = TYPE_CONFIG[result.type] ?? FALLBACK_TYPE
                        return (
                            <SearchResultRow
                                key={`${result.type}-${result.id}-${result.data?.categoryId || 0}-${index}`}
                                icon={hideIcons ? undefined : icon}
                                tint={tint}
                                text={result.text}
                                subtitle={subtitleFor(result)}
                                onClick={() => onResultClick(result)}
                            />
                        )
                    })}
                </div>
            </>
        )
    }

    return (
        <SearchDropdownCard selfScroll className={`pt-1 ${className}`} footer={footer}>
            {body}
        </SearchDropdownCard>
    )
}
