import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { X, Plus, Shield } from 'lucide-react';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { CalendarPanel, type CalendarPanelActions } from './Calendar/CalendarPanel'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { MiniCalendar } from './Calendar/MiniCalendar'
import { DatePickerPane } from '@/Components/primitives/FormInputs'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { PersonnelRow, PersonnelGroupBand } from '@/Components/primitives/PersonnelRow'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useIsMobile } from '../Hooks/useIsMobile'
import { useAuth } from '../Hooks/useAuth'
import { useClinicMedics } from '../Hooks/useClinicMedics'
import { useClinicGroupedMedics } from '../Hooks/useClinicGroupedMedics'
import { getDisplayName } from '../Utilities/nameUtils'
import { SearchResults } from './SearchResults'
import { SyncNotice, useSyncNotice } from './SyncNotice'
import { CategoryColorSettings } from './Calendar/CategoryColorSettings'
import { SupervisorClinicFilterPanel, ClusterFilterPanel } from './SupervisorClinicSwitcher'
import { useScopedSupervisingClinic } from '../Hooks/useScopedSupervisingClinic'
import { useSubClusters } from '../Hooks/useSubClusters'
import { toDateKey } from '../Utilities/dates'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import type { SearchResultType } from '../Types/CatTypes'

interface CalendarDrawerProps {
    isVisible: boolean
    onClose: () => void
}

const medicMatches = (medic: ClinicMedic, q: string) =>
    getDisplayName(medic).toLowerCase().includes(q)
    || (medic.credential?.toLowerCase().includes(q) ?? false)

export function CalendarDrawer({ isVisible, onClose }: CalendarDrawerProps) {
    useScopedSupervisingClinic()
    const isMobile = useIsMobile()
    const { isSupervisorRole } = useAuth()
    const syncNotice = useSyncNotice(isVisible)

    const {
        events, personnelFilter, togglePersonnelFilter, togglePersonnelGroup, clearPersonnelFilter,
        monthLabel, viewMode, rosterSearchQuery, setRosterSearchQuery,
        selectedDate, setSelectedDate,
    } = useCalendarStore(useShallow(s => ({
        events: s.events,
        personnelFilter: s.personnelFilter,
        togglePersonnelFilter: s.togglePersonnelFilter,
        togglePersonnelGroup: s.togglePersonnelGroup,
        clearPersonnelFilter: s.clearPersonnelFilter,
        monthLabel: s.monthLabel,
        viewMode: s.currentView,
        rosterSearchQuery: s.rosterSearchQuery,
        setRosterSearchQuery: s.setRosterSearchQuery,
        selectedDate: s.selectedDate,
        setSelectedDate: s.setSelectedDate,
    })))

    const [scrollNonce, setScrollNonce] = useState(1)
    const initialDate = useNavigationStore(s => s.calendarDrawerInitialDate)
    const clearInitialDate = useNavigationStore(s => s.clearCalendarDrawerInitialDate)

    useEffect(() => {
        if (isVisible) {
            const key = initialDate || toDateKey(new Date())
            setSelectedDate(key)
            setScrollNonce(n => n + 1)
            if (initialDate) clearInitialDate()
        }
    }, [isVisible, initialDate, setSelectedDate, clearInitialDate])

    const [showDatePopover, setShowDatePopover] = useState(false)
    const [showSettings, setShowSettings] = useState(false)
    const panelActions = useRef<CalendarPanelActions | null>(null)
    const { medics } = useClinicMedics()
    const { ownClinicMedics } = useClinicGroupedMedics(medics)
    const { subClusters } = useSubClusters()
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
    const toggleGroupCollapse = (id: string) =>
        setCollapsedGroups(prev => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })

    const handleMobileDateSelect = useCallback((dateKey: string) => {
        setSelectedDate(dateKey)
        setShowDatePopover(false)
    }, [setSelectedDate])

    const layoutSection = isSupervisorRole ? (
        <div className="px-5 py-4">
            <CategoryColorSettings />
        </div>
    ) : null

    const HQ_GROUP_ID = '__hq__'
    const rosterQuery = rosterSearchQuery.trim().toLowerCase()
    const railMedics = isMobile && rosterQuery
        ? ownClinicMedics.filter(m => medicMatches(m, rosterQuery))
        : ownClinicMedics
    const rosterHits = useMemo(
        () => (isMobile || !rosterQuery ? [] : ownClinicMedics.filter(m => medicMatches(m, rosterQuery))),
        [isMobile, rosterQuery, ownClinicMedics],
    )
    const rosterResults = useMemo<SearchResultType[]>(
        () => rosterHits.map(m => ({
            type: 'roster-member' as const,
            id: `ros:${m.id}`,
            icon: Shield,
            text: getDisplayName(m),
            data: { memberId: m.id, subtitle: m.credential ?? undefined },
        })),
        [rosterHits],
    )
    const knownSubIds = new Set(subClusters.map(s => s.id))
    const groupOrder: { id: string; name: string }[] = [
        { id: HQ_GROUP_ID, name: 'HQ / Unassigned' },
        ...subClusters.map(s => ({ id: s.id, name: s.name })),
    ]
    const groupBuckets = new Map<string, ClinicMedic[]>(groupOrder.map(g => [g.id, []]))
    for (const m of railMedics) {
        const key = m.subClusterId && knownSubIds.has(m.subClusterId) ? m.subClusterId : HQ_GROUP_ID
        groupBuckets.get(key)!.push(m)
    }
    const grouped = subClusters.length > 0
    const visibleGroups = groupOrder
        .map(g => ({ ...g, medics: groupBuckets.get(g.id)! }))
        .filter(g => g.medics.length > 0)

    const allPersonnelSelected = personnelFilter.length === 0

    const renderMedicRow = (medic: ClinicMedic) => {
        const isSelected = personnelFilter.includes(medic.id)
        return (
            <PersonnelRow
                key={medic.id}
                bandDepth={grouped ? 0 : undefined}
                name={getDisplayName(medic)}
                sub={medic.credential}
                selected={isSelected}
                onClick={() => togglePersonnelFilter(medic.id)}
                trailing={isSelected ? <SelectedCheck /> : undefined}
            />
        )
    }

    const personnelFilterPanel = (
        <div className="flex flex-col min-h-0">
            <div className="shrink-0 px-4 py-3 border-t border-primary/10">
                <p className="text-[9pt] font-semibold text-secondary uppercase tracking-wider">Filter Personnel</p>
            </div>

            <PersonnelRow
                name="All Personnel"
                selected={allPersonnelSelected}
                onClick={clearPersonnelFilter}
                trailing={allPersonnelSelected ? <SelectedCheck /> : undefined}
            />

            {!grouped && <div>{railMedics.map(renderMedicRow)}</div>}

            {grouped && visibleGroups.map(group => {
                const ids = group.medics.map(m => m.id)
                const collapsed = collapsedGroups.has(group.id)
                const allSelected = ids.every(id => personnelFilter.includes(id))
                return (
                    <div key={group.id}>
                        <PersonnelGroupBand
                            label={group.name}
                            expanded={!collapsed}
                            onToggle={() => toggleGroupCollapse(group.id)}
                            onSelect={() => togglePersonnelGroup(ids)}
                            selected={allSelected}
                            trailing={allSelected ? <SelectedCheck /> : undefined}
                        />
                        {!collapsed && group.medics.map(renderMedicRow)}
                    </div>
                )
            })}
        </div>
    )

    const headerMenuItems: ContextMenuItem[] = [
        ...(isMobile || isSupervisorRole ? [{ key: 'settings', label: 'Settings', onAction: () => setShowSettings(true) }] : []),
        { key: 'data', label: 'Data', submenu: [
            { key: 'import', label: 'Import CSV', onAction: () => panelActions.current?.openImport() },
            { key: 'export', label: 'Export .ics', onAction: () => panelActions.current?.exportIcs() },
            { key: 'export-t2t', label: 'Export Troops-to-Task .csv', onAction: () => panelActions.current?.exportTroopsToTask() },
        ] },
    ]

    return (
        <BaseDrawer
            isVisible={isVisible}
            onClose={onClose}
            mobilePanel
            searchScope="calendar"
            header={{
                title: isMobile ? '' : 'Calendar',
                search: viewMode === 'troops' ? undefined : {
                    value: rosterSearchQuery,
                    onChange: setRosterSearchQuery,
                    placeholder: 'Search personnel',
                    dropdown: (
                        <SearchResults
                            results={rosterResults}
                            searchTerm={rosterSearchQuery}
                            onResultClick={(r) => {
                                const hit = rosterHits.find(m => m.id === r.data?.memberId)
                                if (!hit) return
                                setRosterSearchQuery('')
                                togglePersonnelFilter(hit.id)
                            }}
                        />
                    ),
                },
                rightContentFill: isMobile,
                rightContent: isMobile ? (
                    <div className="flex items-center w-full gap-2">
                        <div className="invisible" aria-hidden>
                            <HeaderPill>
                                <PillButton icon={Plus} onClick={() => {}} label="" />
                            </HeaderPill>
                        </div>
                        <button
                            onClick={() => setShowDatePopover(true)}
                            className="flex-1 text-center text-sm font-semibold text-primary active:opacity-70 transition-opacity"
                        >
                            {monthLabel}
                        </button>
                        <HeaderPill>
                            <HeaderMenuPill items={headerMenuItems} />
                        </HeaderPill>
                    </div>
                ) : (
                    <HeaderPill>
                        <PillButton icon={Plus} onClick={() => panelActions.current?.newEvent()} label="Add event" />
                        <HeaderMenuPill items={headerMenuItems} />
                        <PillButton icon={X} onClick={onClose} label="Close" />
                    </HeaderPill>
                ),
                hideDefaultClose: true,
                extraRow: isMobile && viewMode === 'month' ? (
                    <div
                        className="grid"
                        style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}
                    >
                        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => (
                            <div key={i} className="text-center text-[9pt] font-semibold text-tertiary py-1 uppercase">
                                {label}
                            </div>
                        ))}
                    </div>
                ) : undefined,
            }}
            scrollDisabled
        >
            <div className="relative h-full">
                <div className="flex absolute inset-0 overflow-hidden">
                    {!isMobile && viewMode !== 'troops' && (
                        <DesktopRail>
                            <div className="shrink-0">
                                <MiniCalendar
                                    selectedDate={selectedDate}
                                    onSelectDate={setSelectedDate}
                                    events={events}
                                />
                            </div>
                            <div className="flex-1 min-h-0 overflow-y-auto">
                                <SupervisorClinicFilterPanel />
                                <ClusterFilterPanel />
                                                                {personnelFilterPanel}
                            </div>
                        </DesktopRail>
                    )}

                    <div className="flex-1 min-w-0">
                        <CalendarPanel scrollNonce={scrollNonce} onOpenControls={() => setShowDatePopover(true)} actionsRef={panelActions} />
                    </div>

                </div>

                <DatePickerPane
                    isOpen={showDatePopover}
                    onClose={() => setShowDatePopover(false)}
                    value={selectedDate}
                    onChange={handleMobileDateSelect}
                    title="Jump to date"
                />

                <SyncNotice {...syncNotice} label="Syncing calendar…" />

                <PaneSurface
                    isOpen={showSettings}
                    onClose={() => setShowSettings(false)}
                    title="Calendar Settings"
                >
                    <div className="pb-4">
                        {isMobile && (
                            <>
                                <SupervisorClinicFilterPanel />
                                <ClusterFilterPanel />
                                {personnelFilterPanel}
                            </>
                        )}
                        {layoutSection}
                    </div>
                </PaneSurface>
            </div>
        </BaseDrawer>
    )
}
