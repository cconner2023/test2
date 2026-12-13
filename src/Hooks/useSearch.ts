import { ListTree, Pill, ClipboardList, Brain, Calculator, MessageSquare, Users, CalendarDays, MapPin, Layers, Spline, Square, Warehouse, Package, FileText, type LucideIcon } from 'lucide-react';
import { useState, useRef, useCallback, useMemo, useEffect } from 'react'
import { clusterLabel } from '../Utilities/clusterLabel'
import { useShallow } from 'zustand/react/shallow'
import { catData } from '../Data/CatData'
import { medList } from '../Data/MedData'
import { stp68wTraining } from '../Data/TrainingTaskList'
import { kbCategories } from '../Data/KnowledgeBaseCategories'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useMapOverlaysStore, useMapOverlaysCache } from '../stores/useMapOverlaysStore'
import { useAuthStore } from '../stores/useAuthStore'
import { useInvalidation } from '../stores/useInvalidationStore'
import { getLocalPropertyItems, getLocalPropertyLocations } from '../lib/offlineDb'
import { ROOT_LOCATION_NAME } from '../Types/PropertyTypes'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../Utilities/propertyAuthorized'
import { useHandReceipts } from './useHandReceipts'
import { useClinicMedics } from './useClinicMedics'
import { useAuth } from './useAuth'
import { getDisplayName } from '../Utilities/nameUtils'
import { displayGroupName } from '../lib/signal/groupTypes'
import { useCallSearchResults } from './search/useCallSearchResults'
import { useTrackingSearchResults } from './search/useTrackingSearchResults'
import { useGuideSearchResults } from './search/useGuideSearchResults'
import { useAdminSearchResults } from './search/useAdminSearchResults'
import { useRosterSearchResults } from './search/useRosterSearchResults'
import { useKbSearchResults } from './search/useKbSearchResults'
import { useMapPlaceSearchResults } from './search/useMapPlaceSearchResults'
import { useSettingsSearchResults } from './search/useSettingsSearchResults'
import { useFeatureGate } from '../lib/featureGate'
import { allowsDomain, allowsType, compareBuckets, type SearchDomain } from './search/searchScope'
import { useShellStore } from '../stores/useShellStore'
import { useMapSearchStore } from '../stores/useMapSearchStore'
import { useNavigationStore } from '../stores/useNavigationStore'
import type { GuidelineType, SearchResultType } from '../Types/CatTypes'
import type { LocalPropertyItem, LocalPropertyLocation } from '../Types/PropertyTypes'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

const KB_HOSTED_TYPES = new Set<string>(['kb-entry', 'medication', 'training', 'screener', 'calculator', 'roster-member'])

export function useSearch() {
    const [searchInput, setSearchInput] = useState('')
    const [staticResults, setStaticResults] = useState<SearchResultType[]>([])
    const [isSearching, setIsSearching] = useState(false)
    const searchTimeoutRef = useRef<number>(0)

    const { isAuthenticated, user, profile, clinicId } = useAuth()
    const userId = user?.id ?? null

    const kbEnabled = useFeatureGate('knowledgeBase')
    const isMobile = useNavigationStore(s => s.isMobile)
    const shellScope = useShellStore(s => s.cards[s.cards.length - 1]?.searchScope ?? null)
    const scope = isMobile ? shellScope : null
    const storedFacet = useMapSearchStore(s => s.facet)
    const mapFacet = scope === 'map' ? storedFacet : null
    const scoped = useCallback(
        (domain: SearchDomain) => (allowsDomain(scope, domain) ? searchInput : ''),
        [scope, searchInput],
    )
    const commsQuery = scoped('comms')
    const calendarQuery = scoped('calendar')
    const mapQuery = scoped('map')
    const propertyQuery = scoped('property')
    const { medics } = useClinicMedics()
    const conversations = useMessagingStore(useShallow(s => s.conversations))
    const groups = useMessagingStore(useShallow(s => s.groups))
    const deletedConversations = useMessagingStore(useShallow(s => s.deletedConversations))

    const calendarEvents = useCalendarStore(useShallow(s => s.events))
    useMapOverlaysCache(isAuthenticated ? clinicId : null)
    const overlays = useMapOverlaysStore(useShallow(s => s.overlays))

    const isDevRole = useAuthStore(s => s.isDevRole)
    const propertiesGen = useInvalidation('properties')
    const [propItems, setPropItems] = useState<LocalPropertyItem[]>([])
    const [propLocs, setPropLocs] = useState<LocalPropertyLocation[]>([])
    useEffect(() => {
        if (!isAuthenticated || !clinicId) { setPropItems([]); setPropLocs([]); return }
        let cancelled = false
        Promise.all([getLocalPropertyItems(clinicId), getLocalPropertyLocations(clinicId)])
            .then(([items, locs]) => { if (!cancelled) { setPropItems(items); setPropLocs(locs) } })
            .catch(() => {})
        return () => { cancelled = true }
    }, [isAuthenticated, clinicId, propertiesGen])
    const { receipts, itemsById: receiptItemsById } = useHandReceipts(
        isAuthenticated && isDevRole ? clinicId : null,
    )

    const selfMedic: ClinicMedic | null = useMemo(() => (
        userId
            ? { id: userId, firstName: profile.firstName ?? null, lastName: profile.lastName ?? 'Notes', middleInitial: null, rank: profile.rank ?? null, credential: null, avatarId: null }
            : null
    ), [userId, profile.firstName, profile.lastName, profile.rank])

    const searchIndex = useMemo(() => {
        const items: SearchResultType[] = []

        const addGuidelines = (
            guidelines: Array<{ id?: number; icon?: string; text?: string }> | undefined,
            category: typeof catData[0],
            symptom: NonNullable<typeof catData[0]['contents']>[0],
            guidelineType: GuidelineType,
            resultType: 'training' | 'DDX',
            defaultIcon: LucideIcon
        ) => {
            guidelines?.forEach((guideline, index) => {
                if (guideline?.text) {
                    items.push({
                        type: resultType,
                        id: guideline.id ?? index,
                        icon: defaultIcon,
                        text: guideline.text,
                        data: {
                            categoryId: category.id,
                            symptomId: symptom.id,
                            categoryRef: category,
                            symptomRef: symptom,
                            guidelineType,
                            guidelineId: guideline.id ?? index
                        }
                    })
                }
            })
        }

        catData.forEach(category => {
            items.push({
                type: 'category',
                id: category.id,
                text: category.text,
                data: {
                    categoryRef: category,
                    categoryId: category.id
                }
            })
        })

        catData.forEach(category => {
            category.contents?.forEach(symptom => {
                items.push({
                    type: 'CC',
                    id: symptom.id,
                    text: symptom.text,
                    data: {
                        categoryId: category.id,
                        symptomId: symptom.id,
                        categoryRef: category,
                        symptomRef: symptom
                    }
                })

                addGuidelines(symptom.DDX, category, symptom, 'DDX', 'DDX', ListTree)
                addGuidelines(symptom.medcom, category, symptom, 'medcom', 'training', Pill)
            })
        })

        medList.forEach((medication, index) => {
            items.push({
                type: 'medication',
                id: index,
                text: medication.text,
                data: {
                    medicationData: medication
                }
            })
        })

        const taskSymptomMap = new Map<string, { categoryId: number; symptomId: number; categoryRef: typeof catData[0]; symptomRef: NonNullable<typeof catData[0]['contents']>[0] }>()
        catData.forEach(category => {
            category.contents?.forEach(symptom => {
                symptom.stp?.forEach(stpEntry => {
                    if ('icon' in stpEntry && stpEntry.icon && !taskSymptomMap.has(stpEntry.icon)) {
                        taskSymptomMap.set(stpEntry.icon, {
                            categoryId: category.id,
                            symptomId: symptom.id,
                            categoryRef: category,
                            symptomRef: symptom,
                        })
                    }
                })
            })
        })

        const seenTaskIds = new Set<string>()
        stp68wTraining.forEach(skillLevelEntry => {
            skillLevelEntry.subjectArea.forEach(area => {
                area.tasks.forEach(task => {
                    if (!seenTaskIds.has(task.id)) {
                        seenTaskIds.add(task.id)
                        const symptomContext = taskSymptomMap.get(task.id)
                        items.push({
                            type: 'training',
                            id: items.length,
                            icon: ClipboardList,
                            text: task.title,
                            data: {
                                guidelineType: 'stp-task',
                                taskId: task.id,
                                skillLevel: skillLevelEntry.skillLevel,
                                subjectArea: area.name,
                                ...(symptomContext && {
                                    categoryId: symptomContext.categoryId,
                                    symptomId: symptomContext.symptomId,
                                    categoryRef: symptomContext.categoryRef,
                                    symptomRef: symptomContext.symptomRef,
                                }),
                            }
                        })
                    }
                })
            })
        })

        kbCategories.forEach((cat, index) => {
            if (cat.comingSoon) return
            if (cat.group === 'screening') {
                items.push({
                    type: 'screener',
                    id: index,
                    icon: Brain,
                    text: cat.label,
                    data: { kbCategoryId: cat.id }
                })
            } else if (cat.group === 'calculators') {
                items.push({
                    type: 'calculator',
                    id: index,
                    icon: Calculator,
                    text: cat.label,
                    data: { kbCategoryId: cat.id }
                })
            }
        })

        return items
    }, [])

    const handleSearchChange = useCallback((value: string) => {
        setSearchInput(value)

        if (!value.trim()) {
            setStaticResults([])
            setIsSearching(false)
            return
        }

        setIsSearching(true)

        if (searchTimeoutRef.current) {
            window.clearTimeout(searchTimeoutRef.current)
        }

        searchTimeoutRef.current = window.setTimeout(() => {
            const lowerValue = value.toLowerCase()

            const typePriority: Record<string, number> = {
                'category': 1,
                'CC': 2,
                'screener': 3,
                'calculator': 3,
                'training': 4,
                'DDX': 5,
                'medication': 6
            }

            const filteredItems = searchIndex
                .filter(item => item.text.toLowerCase().includes(lowerValue))
                .slice(0, 100)

            const results = filteredItems
                .sort((a, b) => {
                    const priorityA = typePriority[a.type] || 5
                    const priorityB = typePriority[b.type] || 5
                    if (priorityA !== priorityB) return priorityA - priorityB
                    return a.text.localeCompare(b.text)
                })

            setStaticResults(results)
            setIsSearching(false)
        }, 150)
    }, [searchIndex])

    const clearSearch = useCallback(() => {
        setSearchInput('')
        setStaticResults([])
        setIsSearching(false)
        if (searchTimeoutRef.current) {
            window.clearTimeout(searchTimeoutRef.current)
            searchTimeoutRef.current = 0
        }
    }, [])

    const chatResults = useMemo<SearchResultType[]>(() => {
        const q = commsQuery.trim().toLowerCase()
        if (!q || !isAuthenticated || !userId) return []

        const allMedics: ClinicMedic[] = selfMedic ? [selfMedic, ...medics] : medics
        const medicMap = new Map<string, ClinicMedic>()
        for (const m of allMedics) medicMap.set(m.id, m)

        const out: SearchResultType[] = []
        const matchedKeys = new Set<string>()

        for (const m of allMedics) {
            const haystacks = [
                m.firstName,
                m.lastName,
                m.rank,
                m.credential,
                m.clinicName,
                m.clinicName ? clusterLabel(m.clinicId, m.clinicName) : null,
                [m.rank, m.lastName].filter(Boolean).join(' '),
            ]
            if (haystacks.some(h => h?.toLowerCase().includes(q))) {
                if (matchedKeys.has(m.id)) continue
                matchedKeys.add(m.id)
                out.push({
                    type: 'chat-contact',
                    id: m.id,
                    icon: MessageSquare,
                    text: getDisplayName(m),
                    data: {
                        peerId: m.id,
                        peerName: getDisplayName(m),
                        chatSubtitle: m.clinicName ? clusterLabel(m.clinicId, m.clinicName) : undefined,
                    },
                })
            }
        }

        for (const g of Object.values(groups)) {
            if (g.systemType) continue
            const gName = displayGroupName(g.name)
            if (gName.toLowerCase().includes(q)) {
                if (matchedKeys.has(g.groupId)) continue
                matchedKeys.add(g.groupId)
                out.push({
                    type: 'chat-group',
                    id: g.groupId,
                    icon: Users,
                    text: gName,
                    data: {
                        groupId: g.groupId,
                        peerName: gName,
                    },
                })
            }
        }

        for (const [key, msgs] of Object.entries(conversations)) {
            if (matchedKeys.has(key)) continue
            if (groups[key]?.systemType) continue
            const tombstoneAt = deletedConversations[key]
            for (const msg of msgs) {
                if (msg.threadId || msg.messageType === 'request-accepted') continue
                if (tombstoneAt && msg.createdAt < tombstoneAt) continue
                const text = msg.plaintext
                if (text && text.toLowerCase().includes(q)) {
                    const isGroup = !!groups[key]
                    const medic = medicMap.get(key)
                    const peerName = isGroup
                        ? displayGroupName(groups[key].name)
                        : (medic ? getDisplayName(medic) : (key === userId ? 'Notes' : 'Unknown'))
                    out.push({
                        type: 'chat-message',
                        id: `${key}:${msg.id ?? msg.createdAt}`,
                        icon: isGroup ? Users : MessageSquare,
                        text,
                        data: {
                            peerId: isGroup ? undefined : key,
                            groupId: isGroup ? key : undefined,
                            peerName,
                            matchedText: text,
                            chatSubtitle: peerName,
                        },
                    })
                    matchedKeys.add(key)
                    break
                }
            }
        }

        return out.slice(0, 40)
    }, [commsQuery, isAuthenticated, userId, selfMedic, medics, groups, conversations, deletedConversations])

    const calendarResults = useMemo<SearchResultType[]>(() => {
        const q = calendarQuery.trim().toLowerCase()
        if (!q || !isAuthenticated) return []

        const out: SearchResultType[] = []
        for (const event of calendarEvents) {
            const hay = [event.title, event.description, event.location, event.opord_notes]
            if (!hay.some(h => h?.toLowerCase().includes(q))) continue
            const date = event.start_time?.slice(0, 10) ?? ''
            const subtitle = [date, event.category].filter(Boolean).join(' · ')
            out.push({
                type: 'calendar-event',
                id: event.id,
                icon: CalendarDays,
                text: event.title || '(untitled event)',
                data: {
                    eventId: event.id,
                    eventSubtitle: subtitle,
                },
            })
            if (out.length >= 20) break
        }
        return out
    }, [calendarQuery, isAuthenticated, calendarEvents])

    const mapResults = useMemo<SearchResultType[]>(() => {
        const q = mapQuery.trim().toLowerCase()
        if (!isAuthenticated) return []

        if (mapFacet && mapFacet !== 'pins') return []

        if (mapFacet === 'pins') {
            const pins: SearchResultType[] = []
            for (const overlay of overlays) {
                for (const feature of overlay.features) {
                    if (feature.type !== 'waypoint' || feature.geometry.length === 0) continue
                    const label = feature.label?.toLowerCase()
                    const notes = feature.notes?.toLowerCase()
                    if (q && !label?.includes(q) && !notes?.includes(q)) continue
                    pins.push({
                        type: 'map-feature',
                        id: `${overlay.id}:${feature.id}`,
                        icon: MapPin,
                        text: feature.label || '(pin)',
                        data: {
                            overlayId: overlay.id,
                            overlayName: overlay.name,
                            featureId: feature.id,
                            featureSubtitle: overlay.name,
                        },
                    })
                    if (pins.length >= 40) return pins
                }
            }
            return pins
        }

        if (!q) return []

        const out: SearchResultType[] = []
        for (const overlay of overlays) {
            const overlayNameHit = overlay.name?.toLowerCase().includes(q)
                || overlay.description?.toLowerCase().includes(q)
            if (overlayNameHit) {
                out.push({
                    type: 'map-overlay',
                    id: overlay.id,
                    icon: Layers,
                    text: overlay.name || '(untitled overlay)',
                    data: {
                        overlayId: overlay.id,
                        overlayName: overlay.name,
                    },
                })
                if (out.length >= 20) break
            }
            for (const feature of overlay.features) {
                if (out.length >= 20) break
                const label = feature.label?.toLowerCase()
                const notes = feature.notes?.toLowerCase()
                if (!label?.includes(q) && !notes?.includes(q)) continue
                out.push({
                    type: 'map-feature',
                    id: `${overlay.id}:${feature.id}`,
                    icon: feature.type === 'route' ? Spline : feature.type === 'area' ? Square : MapPin,
                    text: feature.label || `(${feature.type})`,
                    data: {
                        overlayId: overlay.id,
                        overlayName: overlay.name,
                        featureId: feature.id,
                        featureSubtitle: overlay.name,
                    },
                })
            }
            if (out.length >= 20) break
        }
        return out
    }, [mapQuery, isAuthenticated, overlays, mapFacet])

    const propertyResults = useMemo<SearchResultType[]>(() => {
        const q = propertyQuery.trim().toLowerCase()
        if (!q || !isAuthenticated) return []

        const locNameById = new Map<string, string>()
        for (const l of propLocs) locNameById.set(l.id, l.name)

        const out: SearchResultType[] = []

        for (const loc of propLocs) {
            if (loc.deleted_at || loc.name === ROOT_LOCATION_NAME) continue
            if (!loc.name.toLowerCase().includes(q)) continue
            out.push({
                type: 'property-zone',
                id: loc.id,
                icon: Warehouse,
                text: loc.name,
                data: { zoneId: loc.id },
            })
            if (out.length >= 20) break
        }

        let itemCount = 0
        for (const item of propItems) {
            if (itemCount >= 20) break
            if (item.deleted_at || item.turned_in_at || isLinContainer(item) || isAuthTarget(item) || isZoneShadow(item)) continue
            const locName = item.location_id ? locNameById.get(item.location_id) : null
            const hit =
                item.name.toLowerCase().includes(q) ||
                !!item.nomenclature?.toLowerCase().includes(q) ||
                !!item.nsn?.toLowerCase().includes(q) ||
                !!item.lin?.toLowerCase().includes(q) ||
                !!item.serial_number?.toLowerCase().includes(q) ||
                !!item.notes?.toLowerCase().includes(q) ||
                !!locName?.toLowerCase().includes(q)
            if (!hit) continue
            const subtitle = [
                item.is_serialized && item.serial_number ? item.serial_number
                    : (!item.is_serialized && item.quantity > 1 ? `Qty ${item.quantity}` : null),
                locName,
            ].filter(Boolean).join(' · ')
            out.push({
                type: 'property-item',
                id: item.id,
                icon: Package,
                text: item.name,
                data: { itemId: item.id, propertySubtitle: subtitle || undefined },
            })
            itemCount++
        }

        let receiptCount = 0
        for (const r of receipts) {
            if (receiptCount >= 20) break
            const recipientHit = r.recipientLabel.toLowerCase().includes(q)
            const itemHit = !recipientHit && r.entries.some(e => {
                const it = receiptItemsById.get(e.item_id)
                return !!it?.name?.toLowerCase().includes(q)
                    || !!it?.serial_number?.toLowerCase().includes(q)
                    || !!it?.nsn?.toLowerCase().includes(q)
            })
            if (!recipientHit && !itemHit) continue
            const date = r.recordedAt.slice(0, 10)
            const subtitle = [r.status === 'open' ? 'Signed out' : 'Returned', date]
                .filter(Boolean).join(' · ')
            out.push({
                type: 'da2062',
                id: r.handReceiptId,
                icon: FileText,
                text: r.recipientLabel,
                data: { handReceiptId: r.handReceiptId, propertySubtitle: subtitle },
            })
            receiptCount++
        }

        return out
    }, [propertyQuery, isAuthenticated, propItems, propLocs, receipts, receiptItemsById])

    const callResults = useCallSearchResults(commsQuery)
    const trackingResults = useTrackingSearchResults(scoped('tracking'))
    const guideResults = useGuideSearchResults(scoped('guide'))
    const adminResults = useAdminSearchResults(scoped('admin'))
    const rosterResults = useRosterSearchResults(scoped('roster'))
    const kbResults = useKbSearchResults(kbEnabled ? scoped('kb') : '')
    const mapPlaceResults = useMapPlaceSearchResults(mapQuery)
    const settingsResults = useSettingsSearchResults(scoped('settings'))

    const searchResults = useMemo<SearchResultType[]>(() => {
        return [...staticResults, ...kbResults, ...trackingResults, ...chatResults, ...callResults, ...calendarResults, ...propertyResults, ...mapResults, ...mapPlaceResults, ...settingsResults, ...guideResults, ...rosterResults, ...adminResults]
            .filter(r => kbEnabled || !KB_HOSTED_TYPES.has(r.type))
            .filter(r => allowsType(scope, r.type))
            .sort((a, b) => compareBuckets(a.type, b.type))
    }, [chatResults, callResults, trackingResults, guideResults, rosterResults, adminResults, kbResults, calendarResults, mapResults, mapPlaceResults, propertyResults, settingsResults, staticResults, scope, kbEnabled])

    return {
        searchInput,
        setSearchInput,
        searchResults,
        isSearching,
        handleSearchChange,
        clearSearch,
    }
}