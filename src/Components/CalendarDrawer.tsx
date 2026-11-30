import { useState, useCallback, useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { X, Plus, ChevronLeft, ChevronRight } from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { CalendarPanel, type CalendarPanelActions } from './Calendar/CalendarPanel'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { MiniCalendar } from './Calendar/MiniCalendar'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { PersonnelRow, PersonnelGroupBand } from '@/Components/primitives/PersonnelRow'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useIsMobile } from '../Hooks/useIsMobile'
import { useAuth } from '../Hooks/useAuth'
import { useClinicMedics } from '../Hooks/useClinicMedics'
import { useClinicGroupedMedics } from '../Hooks/useClinicGroupedMedics'
import { UserAvatar } from './Settings/UserAvatar'
import { getDisplayName } from '../Utilities/nameUtils'
import { CategoryColorSettings } from './Calendar/CategoryColorSettings'
import { SupervisorClinicFilterPanel, ClusterFilterPanel } from './SupervisorClinicSwitcher'
import { useSubClusters } from '../Hooks/useSubClusters'
import { toDateKey } from '../Utilities/dates'

interface CalendarDrawerProps {
    isVisible: boolean
    onClose: () => void
}

export function CalendarDrawer({ isVisible, onClose }: CalendarDrawerProps) {
    const isMobile = useIsMobile()
    const { isSupervisorRole } = useAuth()

    const {
        events, personnelFilter, togglePersonnelFilter, togglePersonnelGroup, clearPersonnelFilter,
        monthLabel, viewMode, rosterSearchQuery, setRosterSearchQuery,
        selectedDate, setSelectedDate,
        hideWeekends,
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
        hideWeekends: s.hideWeekends,
    })))

    const [scrollNonce, setScrollNonce] = useState(1)
    const initialDate = useNavigationStore(s => s.calendarDrawerInitialDate)
    const clearInitialDate = useNavigationStore(s => s.clearCalendarDrawerInitialDate)

    // Snap to the staged initial date (or today) and trigger scroll whenever the drawer opens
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
    const [controlsDisplayMonth, setControlsDisplayMonth] = useState(() => {
        const [y, m] = selectedDate.split('-').map(Number)
        return new Date(y, m - 1, 1)
    })

    const controlsMonthLabel = controlsDisplayMonth.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
    })

    const controlsPrevMonth = useCallback(() => {
        setControlsDisplayMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))
    }, [])

    const controlsNextMonth = useCallback(() => {
        setControlsDisplayMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))
    }, [])

    const controlsMonthNav = (
        <div className="flex items-center gap-3 flex-1 justify-center">
            <button
                onClick={controlsPrevMonth}
                className="w-8 h-8 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95"
            >
                <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-primary min-w-[120px] text-center">
                {controlsMonthLabel}
            </span>
            <button
                onClick={controlsNextMonth}
                className="w-8 h-8 flex items-center justify-center rounded-full text-tertiary hover:text-primary transition-colors active:scale-95"
            >
                <ChevronRight className="w-4 h-4" />
            </button>
        </div>
    )

    const { medics } = useClinicMedics()
    const { ownClinicMedics } = useClinicGroupedMedics(medics)
    const { subClusters } = useSubClusters()
    // Collapsed sub-cluster groups in the grouped personnel tree (local UI state).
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

    // Per-view layout prefs (Weekends / Day layout / Troops cells)
    // now live on the calendar's view-config popover (island "view options" button).
    // The settings drawer keeps only clinic-level config (supervisor).
    const layoutSection = isSupervisorRole ? (
        <div className="px-5 py-4">
            <CategoryColorSettings />
        </div>
    ) : null

    // Personnel filter sidebar panel — literally the supervisor rail's rows now,
    // via PersonnelRow / PersonnelGroupBand rather than by resemblance. The
    // full clinic roster is grouped by sub-cluster (HQ/unassigned bucket for null
    // or stale ids); only groups with assigned people render. Tapping a group
    // header filters every member at once (this absorbs the old SubClusterFilter
    // panel — it's the same sub-unit scoping, one level up). Members toggle
    // individually; the chevron collapses a group.
    const HQ_GROUP_ID = '__hq__'
    const searchedMedics = ownClinicMedics.filter(medic => {
        const q = rosterSearchQuery.trim().toLowerCase()
        if (!q) return true
        return getDisplayName(medic).toLowerCase().includes(q)
            || (medic.credential?.toLowerCase().includes(q) ?? false)
    })
    const knownSubIds = new Set(subClusters.map(s => s.id))
    const groupOrder: { id: string; name: string }[] = [
        { id: HQ_GROUP_ID, name: 'HQ / Unassigned' },
        ...subClusters.map(s => ({ id: s.id, name: s.name })),
    ]
    const groupBuckets = new Map<string, typeof searchedMedics>(groupOrder.map(g => [g.id, []]))
    for (const m of searchedMedics) {
        const key = m.subClusterId && knownSubIds.has(m.subClusterId) ? m.subClusterId : HQ_GROUP_ID
        groupBuckets.get(key)!.push(m)
    }
    // Only group when the clinic actually defines sub-clusters; otherwise a flat list.
    const grouped = subClusters.length > 0
    const visibleGroups = groupOrder
        .map(g => ({ ...g, medics: groupBuckets.get(g.id)! }))
        .filter(g => g.medics.length > 0)

    const renderMedicRow = (medic: typeof searchedMedics[number]) => {
        const isSelected = personnelFilter.includes(medic.id)
        return (
            <PersonnelRow
                key={medic.id}
                avatar={<UserAvatar avatarId={medic.avatarId} avatarBlob={medic.avatarBlob} userId={medic.id} firstName={medic.firstName} lastName={medic.lastName} className="w-8 h-8" />}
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

            {/* All Personnel — clears filter to show all events */}
            <button
                className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
                    personnelFilter.length === 0
                        ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                        : 'hover:bg-secondary/5'
                }`}
                onClick={clearPersonnelFilter}
            >
                <span className="text-[10pt] font-medium text-primary truncate flex-1">All Personnel</span>
            </button>

            {/* Flat list when there are no sub-clusters to group by */}
            {!grouped && <div>{searchedMedics.map(renderMedicRow)}</div>}

            {/* Grouped (by sub-cluster) tree — group header filters the whole group */}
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
            header={{
                title: isMobile ? '' : 'Calendar',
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
                        style={{ gridTemplateColumns: `repeat(${hideWeekends ? 5 : 7}, minmax(0, 1fr))` }}
                    >
                        {(hideWeekends ? ['M', 'T', 'W', 'T', 'F'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map((label, i) => (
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
                    {/* Contextual sidebar — desktop only, hidden for troops-to-task (has its own personnel column).
                        Always open: event details float in a card over the schedule, not a right pane. */}
                    {!isMobile && viewMode !== 'troops' && (
                        <DesktopRail>
                            {/* Settings gear holds clinic config (supervisor only);
                                per-view layout prefs moved to the island "view options" button. */}
                            <RailSearchRow
                                value={rosterSearchQuery}
                                onChange={setRosterSearchQuery}
                                placeholder="Search personnel"
                            />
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

                    {/* Schedule — right pane (or full width on mobile) */}
                    <div className="flex-1 min-w-0">
                        <CalendarPanel onBack={onClose} scrollNonce={scrollNonce} onOpenControls={() => setShowDatePopover(true)} actionsRef={panelActions} />
                    </div>

                </div>

                <PaneSurface
                    isOpen={showDatePopover}
                    onClose={() => setShowDatePopover(false)}
                    title=""
                    ariaLabel="Pick a date"
                    width={340}
                >
                    <div className="flex items-center justify-between px-3 py-2">
                        {controlsMonthNav}
                    </div>
                    <div className="px-1 pb-2">
                        <MiniCalendar
                            selectedDate={selectedDate}
                            onSelectDate={handleMobileDateSelect}
                            events={events}
                            hideHeader
                            displayMonth={controlsDisplayMonth}
                            onDisplayMonthChange={setControlsDisplayMonth}
                        />
                    </div>
                </PaneSurface>

                {/* Calendar settings — PaneSurface: fit Sheet on mobile (layout +
                    filters), lifted card over the schedule on desktop (layout only;
                    the filters live in the rail there). */}
                <PaneSurface
                    isOpen={showSettings}
                    onClose={() => setShowSettings(false)}
                    title="Calendar Settings"
                >
                    {/* Fixed pad only — the Sheet owns var(--sab); repeating it double-counts. */}
                    <div className="pb-4">
                        {layoutSection}
                        {isMobile && (
                            <>
                                <SupervisorClinicFilterPanel />
                                <ClusterFilterPanel />
                                                                {personnelFilterPanel}
                            </>
                        )}
                    </div>
                </PaneSurface>
            </div>
        </BaseDrawer>
    )
}
