import type { SearchResultType } from '../../Types/CatTypes'

export type SearchResultKind = SearchResultType['type']

export type SearchDomain =
    | 'clinical'
    | 'kb'
    | 'comms'
    | 'calendar'
    | 'map'
    | 'property'
    | 'tracking'
    | 'roster'
    | 'admin'
    | 'guide'
    | 'settings'

export type ShellSearchScope =
    | 'comms'
    | 'calendar'
    | 'map'
    | 'property'
    | 'tracking'
    | 'training'
    | 'admin'
    | 'guide'
    | 'settings'

export const DOMAIN_TYPES: Record<SearchDomain, readonly SearchResultKind[]> = {
    clinical: ['category', 'CC', 'DDX', 'training', 'medication', 'screener', 'calculator'],
    kb: ['kb-entry'],
    comms: ['chat-contact', 'chat-group', 'chat-message', 'call'],
    calendar: ['calendar-event'],
    map: ['map-overlay', 'map-feature', 'map-place'],
    property: ['property-item', 'property-zone', 'da2062'],
    tracking: ['tracking-entry'],
    roster: ['roster-member'],
    admin: ['admin-user', 'admin-clinic', 'admin-location'],
    guide: ['guide-section'],
    settings: ['settings-item'],
}

const SCOPE_TYPES: Record<ShellSearchScope, readonly SearchResultKind[]> = {
    comms: DOMAIN_TYPES.comms,
    calendar: DOMAIN_TYPES.calendar,
    map: DOMAIN_TYPES.map,
    property: DOMAIN_TYPES.property,
    tracking: DOMAIN_TYPES.tracking,
    training: [
        ...DOMAIN_TYPES.kb,
        'medication',
        'screener',
        'calculator',
        'training',
        ...DOMAIN_TYPES.roster,
    ],
    admin: DOMAIN_TYPES.admin,
    guide: DOMAIN_TYPES.guide,
    settings: DOMAIN_TYPES.settings,
}

const MAIN_EXCLUDED: ReadonlySet<SearchResultKind> = new Set<SearchResultKind>([
    ...DOMAIN_TYPES.admin,
    ...DOMAIN_TYPES.roster,
    ...DOMAIN_TYPES.guide,
])

const SCOPE_SETS = Object.fromEntries(
    Object.entries(SCOPE_TYPES).map(([scope, types]) => [scope, new Set(types)]),
) as Record<ShellSearchScope, ReadonlySet<SearchResultKind>>

export function allowsType(scope: ShellSearchScope | null, type: SearchResultKind): boolean {
    return scope ? SCOPE_SETS[scope].has(type) : !MAIN_EXCLUDED.has(type)
}

export function allowsDomain(scope: ShellSearchScope | null, domain: SearchDomain): boolean {
    return DOMAIN_TYPES[domain].some(t => allowsType(scope, t))
}

export type SearchBucket =
    | 'clinical'
    | 'comms'
    | 'calendar'
    | 'property'
    | 'map'
    | 'settings'
    | 'guide'
    | 'people'

export const SEARCH_BUCKETS: readonly SearchBucket[] = [
    'clinical',
    'comms',
    'calendar',
    'property',
    'map',
    'settings',
    'guide',
    'people',
]

const BUCKET_OF: Record<SearchResultKind, SearchBucket> = {
    category: 'clinical',
    CC: 'clinical',
    DDX: 'clinical',
    training: 'clinical',
    medication: 'clinical',
    screener: 'clinical',
    calculator: 'clinical',
    'kb-entry': 'clinical',
    'tracking-entry': 'clinical',
    'chat-contact': 'comms',
    'chat-group': 'comms',
    'chat-message': 'comms',
    call: 'comms',
    'property-item': 'property',
    'property-zone': 'property',
    da2062: 'property',
    'map-overlay': 'map',
    'map-feature': 'map',
    'map-place': 'map',
    'guide-section': 'guide',
    'calendar-event': 'calendar',
    'settings-item': 'settings',
    'roster-member': 'people',
    'admin-user': 'people',
    'admin-clinic': 'people',
    'admin-location': 'people',
}

const BUCKET_RANK = Object.fromEntries(
    SEARCH_BUCKETS.map((bucket, i) => [bucket, i]),
) as Record<SearchBucket, number>

export function bucketOf(type: SearchResultKind): SearchBucket {
    return BUCKET_OF[type]
}

export function compareBuckets(a: SearchResultKind, b: SearchResultKind): number {
    return BUCKET_RANK[BUCKET_OF[a]] - BUCKET_RANK[BUCKET_OF[b]]
}
