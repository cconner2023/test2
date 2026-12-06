import { useState, useCallback, useMemo, useEffect, useRef, type ReactNode } from 'react'
import { ChevronRight, RotateCcw, Pill, BookOpen, GraduationCap, Check, User, type LucideIcon } from 'lucide-react'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { SearchDropdownCard, SearchDropdownGroup } from '@/Components/primitives/SearchDropdown'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { ListGroupLabel } from '@/Components/primitives/Section'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { ROW_META, useRowDensity } from '@/Components/primitives/rowDensity'
import { Chip, ChipBar } from '@/Components/primitives/Chip'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { StpTaskPanel } from './StpTaskPanel'
import {
    kbCategoryForScreen,
    kbScreenForCategory,
    kbScreenKey,
    type KbScreen,
} from './kbScreens'
import { buildKbIndex, dedupeKbEntries, KB_GATED_IDS, type KbIndexEntry, type KbIndexKind } from '../../lib/kbIndex'
import { MedicationContent } from '../MedicationContent'
import { QuestionRow, WordListContent } from '../ScreenerDrawer'
import { VitalSignsCalculator, type VitalSignsCalculatorHandle } from '../VitalSignsCalculator'
import { BurnCalculator } from '../BurnCalculator'
import { HeatCategoryCalculator } from '../HeatCategoryCalculator'
import { NineLineKB, NineLineExport } from '../Reports/NineLineKB'
import { DatePickerCalendar } from '@/Components/primitives/FormInputs'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs'
import { kbCategories, kbGroupLabels, kbGroupOrder, type KBCategory } from '../../Data/KnowledgeBaseCategories'
import { getScreenerMaxScore, isQuestionScored } from '../../Data/SpecTesting'
import { getIctlTaskData } from '../../Data/ICTLContent'
import { IctlPanel } from '../Settings/IctlPanel'
import { TcccModulePanel } from '../Settings/TcccModulePanel'
import { getTcccModule } from '../../Data/TcccModules'
import type { subjectAreaArrayOptions } from '../../Types/CatTypes'
import type { medListTypes } from '../../Data/MedData'
import type { ScreenerConfig, ScreenerWordList } from '../../Types/AlgorithmTypes'
import { useMedevacStore } from '../../stores/useMedevacStore'
import type { MedevacMode } from '../../Types/MedevacTypes'
import { toDateKey } from '../../Utilities/dates'

const MEDEVAC_MODE_TABS: { key: MedevacMode; label: string }[] = [
    { key: 'wartime', label: 'Wartime' },
    { key: 'peacetime', label: 'Peacetime' },
]

export interface LibraryPersonnel {
    id: string
    label: string
    subtitle: string
}

export interface LibraryPaneChrome {
    title: string
    showBack?: boolean
    onBack?: () => void
    rightContent?: ReactNode
    actions?: ReactNode
}

export function libraryHeader(
    screen: KbScreen | null,
    opts: {
        tc3Mode: boolean
        onBack: () => void
        onReview?: () => void
        canReview?: boolean
    },
): LibraryPaneChrome | undefined {
    const { tc3Mode, onBack, onReview, canReview } = opts
    if (!screen) return undefined
    const back = { showBack: true, onBack }
    switch (screen.kind) {
        case 'stp':
            return { title: 'STP 8-68W13-SM-TG', ...back }
        case 'stp-task':
            return { title: screen.task.text || 'Task', ...back }
        case 'ictl':
            return { title: '68W SL1 ICTL', ...back }
        case 'ictl-task':
            return { title: getIctlTaskData(screen.taskId)?.title || 'Task', ...back }
        case 'tccc':
            return { title: 'TCCC', ...back }
        case 'tccc-module':
            return { title: getTcccModule(screen.moduleKey)?.name || 'TCCC Module', ...back }
        case 'medications':
            return { title: tc3Mode ? 'TC3 Medications' : 'Medications', ...back }
        case 'medication':
            return { title: screen.medication.text || 'Medication', ...back }
        case 'screener':
            return { title: screen.screener.title || 'Screener', ...back }
        case 'burn':
            return { title: 'Burn Assessment', ...back }
        case 'heat-category':
            return { title: 'Heat Category', ...back }
        case 'nine-line':
            return {
                title: '9-Line MEDEVAC',
                ...back,
                actions: canReview && onReview
                    ? <PillButton icon={ChevronRight} iconSize={18} onClick={onReview} label="Review" />
                    : undefined,
            }
        case 'nine-line-export':
            return { title: 'Export', ...back }
    }
}

export function LibraryRail({
    screen,
    onOpenScreen,
    onOpenCalculator,
    searchQuery,
    onSearchQueryChange,
    isMobile,
    personnel,
    onSelectPersonnel,
    scrollable = true,
    showSearch = true,
}: {
    screen: KbScreen | null
    onOpenScreen: (screen: KbScreen) => void
    onOpenCalculator: () => void
    searchQuery: string
    onSearchQueryChange: (value: string) => void
    isMobile: boolean
    personnel?: LibraryPersonnel[]
    onSelectPersonnel?: (id: string) => void
    scrollable?: boolean
    showSearch?: boolean
}): ReactNode {
    const screenKey = kbScreenKey(screen)
    const searchScope: KBSearchScope | null =
        (SEARCH_SCOPES as readonly string[]).includes(screenKey) ? screenKey as KBSearchScope : null
    const scopeForSearch: KBSearchScope = searchScope ?? 'home'
    const [searchOpen, setSearchOpen] = useState(false)
    const searchRowRef = useRef<HTMLDivElement>(null)
    const searchInputRef = useRef<HTMLInputElement>(null)

    const cancelSearch = useCallback(() => {
        onSearchQueryChange('')
        setSearchOpen(false)
        searchInputRef.current?.blur()
    }, [onSearchQueryChange])

    useEffect(() => { onSearchQueryChange(''); setSearchOpen(false) }, [screenKey])

    useEffect(() => {
        if (!searchOpen || isMobile) return
        const onDown = (e: PointerEvent) => {
            if (!searchRowRef.current?.contains(e.target as Node)) setSearchOpen(false)
        }
        document.addEventListener('pointerdown', onDown)
        return () => document.removeEventListener('pointerdown', onDown)
    }, [searchOpen, isMobile])

    const handleCategoryClick = useCallback((category: KBCategory) => {
        if (category.comingSoon) return
        const next = kbScreenForCategory(category.id)
        if (!next) return
        if (next === 'calculator') { onOpenCalculator(); return }
        onOpenScreen(next)
    }, [onOpenScreen, onOpenCalculator])

    const handleSelectTask = useCallback((task: subjectAreaArrayOptions) => {
        onOpenScreen({ kind: 'stp-task', task })
    }, [onOpenScreen])

    const handleSelectIctlTask = useCallback((taskId: string) => {
        onOpenScreen({ kind: 'ictl-task', taskId })
    }, [onOpenScreen])

    const handleSelectTcccModule = useCallback((moduleKey: string) => {
        onOpenScreen({ kind: 'tccc-module', moduleKey })
    }, [onOpenScreen])

    const handleMedicationSelect = useCallback((medication: medListTypes) => {
        onOpenScreen({ kind: 'medication', medication })
    }, [onOpenScreen])

    const searchRow = showSearch ? (
        <RailSearchRow
                rowRef={searchRowRef}
                inputRef={searchInputRef}
                value={searchQuery}
                onChange={(v) => { onSearchQueryChange(v); setSearchOpen(true) }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setSearchOpen(false); searchInputRef.current?.blur() } }}
                placeholder={SEARCH_PLACEHOLDER[scopeForSearch]}
                onCancel={searchOpen || searchQuery ? cancelSearch : undefined}
                dropdown={searchOpen && searchQuery.trim() ? (
                    <KBSearchDropdown
                        scope={scopeForSearch}
                        query={searchQuery}
                        onCategoryClick={handleCategoryClick}
                        onSelectTask={handleSelectTask}
                        onSelectIctlTask={handleSelectIctlTask}
                        onSelectTcccModule={handleSelectTcccModule}
                        onMedicationSelect={handleMedicationSelect}
                        personnel={personnel}
                        onSelectPersonnel={onSelectPersonnel}
                    />
                ) : null}
        />
    ) : null

    const home = (
        <KBHome
            onCategoryClick={handleCategoryClick}
            activeId={kbCategoryForScreen(screen)}
        />
    )

    if (!scrollable) return <>{searchRow}{home}</>

    return (
        <>
            {searchRow}
            <div className="flex-1 min-h-0 overflow-y-auto">{home}</div>
        </>
    )
}

export function LibraryScreenBody({
    screen,
    onOpenScreen,
    onBack,
    tc3Mode,
    onHeaderActions,
}: {
    screen: KbScreen
    onOpenScreen: (screen: KbScreen) => void
    onBack: () => void
    tc3Mode: boolean
    onHeaderActions?: (node: ReactNode | null) => void
}): ReactNode {
    const medevacReq = useMedevacStore(s => s.req)
    const setMedevacReq = useMedevacStore(s => s.setReq)
    const resetMedevacReq = useMedevacStore(s => s.resetReq)

    const handleSelectTask = useCallback((task: subjectAreaArrayOptions) => {
        onOpenScreen({ kind: 'stp-task', task })
    }, [onOpenScreen])

    const handleSelectIctlTask = useCallback((taskId: string) => {
        onOpenScreen({ kind: 'ictl-task', taskId })
    }, [onOpenScreen])

    const handleSelectTcccModule = useCallback((moduleKey: string) => {
        onOpenScreen({ kind: 'tccc-module', moduleKey })
    }, [onOpenScreen])

    const handleMedicationSelect = useCallback((medication: medListTypes) => {
        onOpenScreen({ kind: 'medication', medication })
    }, [onOpenScreen])

    if (screen.kind === 'stp' || screen.kind === 'stp-task') {
        return (
            <StpTaskPanel
                view={screen.kind === 'stp-task' ? 'training-detail' : 'training'}
                selectedTask={screen.kind === 'stp-task' ? screen.task : null}
                onSelectTask={handleSelectTask}
                onHeaderActions={onHeaderActions}
            />
        )
    }
    if (screen.kind === 'ictl' || screen.kind === 'ictl-task') {
        return (
            <IctlPanel
                view={screen.kind === 'ictl-task' ? 'ictl-detail' : 'ictl'}
                selectedTaskId={screen.kind === 'ictl-task' ? screen.taskId : null}
                onSelectTask={handleSelectIctlTask}
                onOpenTccc={handleSelectTcccModule}
            />
        )
    }
    if (screen.kind === 'tccc' || screen.kind === 'tccc-module') {
        return (
            <TcccModulePanel
                view={screen.kind === 'tccc-module' ? 'tccc-detail' : 'tccc'}
                selectedModuleKey={screen.kind === 'tccc-module' ? screen.moduleKey : null}
                onSelectModule={handleSelectTcccModule}
            />
        )
    }
    if (screen.kind === 'medications' || screen.kind === 'medication') {
        return (
            <MedicationContent
                selectedMedication={screen.kind === 'medication' ? screen.medication : null}
                onMedicationSelect={handleMedicationSelect}
                tc3Mode={tc3Mode}
            />
        )
    }
    if (screen.kind === 'screener') return <StandaloneScreener screenerConfig={screen.screener} />
    if (screen.kind === 'burn') return <BurnCalculator />
    if (screen.kind === 'heat-category') return <HeatCategoryCalculator />
    if (screen.kind === 'nine-line') {
        return (
            <>
                <div className="px-3 pt-1 border-b border-tertiary/10">
                    <UnderlineTabs
                        ariaLabel="MEDEVAC mode"
                        value={medevacReq.mode}
                        onChange={(mode) => setMedevacReq({ ...medevacReq, mode })}
                        tabs={MEDEVAC_MODE_TABS}
                    />
                </div>
                <NineLineKB req={medevacReq} onChange={setMedevacReq} />
            </>
        )
    }
    return (
        <NineLineExport
            req={medevacReq}
            onClear={() => { resetMedevacReq(); onBack() }}
        />
    )
}

export function LibraryCalculator({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const [vitals, setVitals] = useState<Record<string, string>>({})
    const vsRef = useRef<VitalSignsCalculatorHandle>(null)

    return (
        <PaneStack
            isOpen={isOpen}
            onClose={onClose}
            initial={{ key: 'conversions' }}
            width={390}
            screens={{
                conversions: {
                    title: 'Conversions',
                    headerActions: (
                        <PillButton icon={RotateCcw} label="Clear" onClick={() => vsRef.current?.reset()} />
                    ),
                    render: (_p, nav) => (
                        <VitalSignsCalculator
                            ref={vsRef}
                            value={vitals}
                            onChange={setVitals}
                            onRequestLmpPicker={() => nav.push('lmp')}
                            conversionOnly
                        />
                    ),
                },
                lmp: {
                    title: 'LMP',
                    render: (_p, nav) => (
                        <div className="py-1">
                            <DatePickerCalendar
                                value={vitals.lmp || ''}
                                onChange={(v) => setVitals(prev => ({ ...prev, lmp: v }))}
                                onClose={() => nav.pop()}
                                maxDate={toDateKey(new Date())}
                            />
                        </div>
                    ),
                },
            }}
        />
    )
}
const SEARCH_SCOPES = ['home', 'stp', 'ictl', 'tccc', 'medications'] as const
type KBSearchScope = typeof SEARCH_SCOPES[number]

const SEARCH_PLACEHOLDER: Record<KBSearchScope, string> = {
    home: 'Search knowledge base',
    stp: 'Search STP tasks',
    ictl: 'Search ICTL tasks',
    tccc: 'Search TCCC modules',
    medications: 'Search medications',
}

type KBSearchEntry = {
    key: string
    label: string
    subtitle: string
    icon: LucideIcon
    tint: string
    select: () => void
}
type KBSearchGroupData = { title: string; items: KBSearchEntry[] }

const KB_GROUP_TINT: Record<string, string> = {
    screening: 'bg-themegreen/15 text-themegreen',
    calculators: 'bg-themeblue2/15 text-themeblue2',
}
const TASK_TINT = 'bg-themeblue3/10 text-themeblue1'
const PERSON_TINT = 'bg-themeyellow/15 text-secondary'
const MED_TINT = 'bg-themeyellowlow/30 text-secondary'

const KB_RESULT_ROW = 'w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-themewhite2 active:bg-themewhite2 transition-colors'
const KB_RESULT_GROUP_LIMIT = 25

function KBSearchDropdown({
    scope,
    query,
    onCategoryClick,
    onSelectTask,
    onSelectIctlTask,
    onSelectTcccModule,
    onMedicationSelect,
    personnel,
    onSelectPersonnel,
}: {
    scope: KBSearchScope
    query: string
    onCategoryClick: (cat: KBCategory) => void
    onSelectTask: (task: subjectAreaArrayOptions) => void
    onSelectIctlTask: (taskId: string) => void
    onSelectTcccModule: (moduleKey: string) => void
    onMedicationSelect: (medication: medListTypes) => void
    personnel?: LibraryPersonnel[]
    onSelectPersonnel?: (id: string) => void
}) {
    const index = useMemo<KBSearchGroupData[]>(() => {
        const entries = buildKbIndex()
        const row = (e: KbIndexEntry): KBSearchEntry => {
            switch (e.kind) {
                case 'category':
                    return {
                        key: e.key, label: e.label, subtitle: e.subtitle,
                        icon: e.category!.icon,
                        tint: KB_GROUP_TINT[e.group!] ?? 'bg-themeblue3/15 text-themeblue1',
                        select: () => onCategoryClick(e.category!),
                    }
                case 'stp':
                    return {
                        key: e.key, label: e.label, subtitle: e.subtitle,
                        icon: GraduationCap, tint: TASK_TINT,
                        select: () => onSelectTask(e.task!),
                    }
                case 'ictl':
                    return {
                        key: e.key, label: e.label, subtitle: e.subtitle,
                        icon: BookOpen, tint: TASK_TINT,
                        select: () => onSelectIctlTask(e.targetId!),
                    }
                case 'tccc':
                    return {
                        key: e.key, label: e.label, subtitle: e.subtitle,
                        icon: BookOpen, tint: TASK_TINT,
                        select: () => onSelectTcccModule(e.targetId!),
                    }
                case 'medication':
                    return {
                        key: e.key, label: e.label, subtitle: e.subtitle,
                        icon: Pill, tint: MED_TINT,
                        select: () => onMedicationSelect(e.medication!),
                    }
            }
        }
        const ofKind = (kind: KbIndexKind) => entries.filter(e => e.kind === kind)
        const byArea = (kind: KbIndexKind): KBSearchGroupData[] => {
            const grouped = new Map<string, KBSearchEntry[]>()
            for (const e of ofKind(kind)) {
                const area = e.area ?? ''
                if (!grouped.has(area)) grouped.set(area, [])
                grouped.get(area)!.push(row(e))
            }
            return Array.from(grouped, ([title, items]) => ({ title, items }))
        }

        switch (scope) {
            case 'stp':
                return byArea('stp')
            case 'ictl':
                return byArea('ictl')
            case 'tccc':
                return [{ title: 'TCCC Modules', items: ofKind('tccc').map(row) }]
            case 'medications':
                return [{ title: 'Medications', items: ofKind('medication').map(row) }]
            case 'home':
                return [
                    { title: 'Knowledge Base', items: ofKind('category').map(row) },
                    { title: 'Medications', items: ofKind('medication').map(row) },
                    { title: 'STP Tasks', items: dedupeKbEntries(ofKind('stp')).map(row) },
                ]
        }
    }, [scope, onCategoryClick, onSelectTask, onSelectIctlTask, onSelectTcccModule, onMedicationSelect])

    const groups = useMemo(() => {
        const q = query.trim().toLowerCase()
        const match = (e: KBSearchEntry) => e.label.toLowerCase().includes(q) || e.subtitle.toLowerCase().includes(q)
        return index
            .map(g => ({ title: g.title, items: g.items.filter(match) }))
            .filter(g => g.items.length > 0)
    }, [query, index])

    const allGroups = useMemo<KBSearchGroupData[]>(() => {
        if (!personnel?.length || !onSelectPersonnel) return groups
        const q = query.trim().toLowerCase()
        const items = personnel
            .filter(p => p.label.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q))
            .map<KBSearchEntry>(p => ({
                key: `person:${p.id}`,
                label: p.label,
                subtitle: p.subtitle,
                icon: User,
                tint: PERSON_TINT,
                select: () => onSelectPersonnel(p.id),
            }))
        return items.length > 0 ? [...groups, { title: 'Personnel', items }] : groups
    }, [groups, personnel, onSelectPersonnel, query])

    return (
        <SearchDropdownCard ariaLabel="Knowledge base search results">
            {allGroups.length === 0 ? (
                <div className="px-4 py-6 text-center">
                    <p className="text-[10pt] text-primary">No results for "{query.trim()}"</p>
                    <p className="text-[9pt] text-tertiary mt-1">Try different keywords</p>
                </div>
            ) : allGroups.map(g => (
                <SearchDropdownGroup
                    key={g.title}
                    title={g.title}
                    trailing={<span className="text-[9pt] text-tertiary">{g.items.length}</span>}
                >
                    {g.items.slice(0, KB_RESULT_GROUP_LIMIT).map(e => {
                        const Icon = e.icon
                        return (
                            <button key={e.key} type="button" onClick={e.select} className={KB_RESULT_ROW}>
                                <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${e.tint}`}>
                                    <Icon size={18} />
                                </span>
                                <span className="flex-1 min-w-0">
                                    <span className="block text-[11pt] text-primary truncate">{e.label}</span>
                                    <span className="block text-[9pt] text-tertiary truncate mt-0.5">{e.subtitle}</span>
                                </span>
                            </button>
                        )
                    })}
                </SearchDropdownGroup>
            ))}
        </SearchDropdownCard>
    )
}

function KBHome({
    onCategoryClick,
    activeId = null,
}: {
    onCategoryClick: (cat: KBCategory) => void
    activeId?: string | null
}) {
    const density = useRowDensity()

    const visibleCategories = useMemo(() =>
        kbCategories.filter(cat => {
            const flag = KB_GATED_IDS[cat.id]
            return flag === undefined ? true : flag
        }),
    [])

    const grouped = useMemo(() => {
        const map = new Map<string, KBCategory[]>()
        for (const group of kbGroupOrder) {
            map.set(group, visibleCategories.filter(c => c.group === group))
        }
        return map
    }, [visibleCategories])

    const rowClass = (active: boolean, disabled = false) =>
        `w-full ${density.pad} text-left border-l-2 transition-colors ${
            disabled
                ? 'opacity-40 cursor-not-allowed border-l-transparent'
                : active
                    ? 'border-l-themeblue3 bg-themeblue3/8 cursor-pointer'
                    : 'border-l-transparent hover:bg-secondary/5 cursor-pointer'
        }`

    const rowBody = (
        Icon: LucideIcon,
        title: string,
        meta: string,
        opts: { disabled?: boolean } = {},
    ) => (
        <ListItemRow
            as="div"
            left={<Icon size={density.iconSize} className={`shrink-0 ${opts.disabled ? 'text-tertiary' : 'text-primary'}`} />}
            center={(
                <>
                    <p className={`${density.label} font-medium truncate ${opts.disabled ? 'text-tertiary' : 'text-primary'}`}>
                        {title}
                    </p>
                    <p className={`${ROW_META} truncate`}>{meta}</p>
                </>
            )}
            right={!opts.disabled ? (
                <ChevronRight size={16} className="text-tertiary shrink-0 transition-opacity" />
            ) : undefined}
        />
    )

    const renderCatButton = (cat: KBCategory) => (
        <button
            key={cat.id}
            disabled={cat.comingSoon}
            onClick={() => onCategoryClick(cat)}
            className={rowClass(activeId === cat.id, cat.comingSoon)}
        >
            {rowBody(cat.icon, cat.label, cat.description, { disabled: cat.comingSoon })}
        </button>
    )

    return (
        <div className="pb-6">
            {kbGroupOrder.map(group => {
                const items = grouped.get(group)
                if (!items?.length) return null
                return (
                    <div key={group}>
                        <ListGroupLabel>{kbGroupLabels[group]}</ListGroupLabel>
                        {items.map(cat => renderCatButton(cat))}
                    </div>
                )
            })}
        </div>
    )
}

function StandaloneScreener({ screenerConfig }: { screenerConfig: ScreenerConfig }) {
    const ext = screenerConfig.conditionalExtension
    const extendedScreener = ext?.screener

    const [baseResponses, setBaseResponses] = useState<(number | null)[]>(
        () => screenerConfig.questions.map(() => null)
    )
    const [extResponses, setExtResponses] = useState<(number | null)[]>(
        () => extendedScreener && ext ? extendedScreener.questions.slice(ext.carryOverQuestions).map(() => null) : []
    )
    const [followUpIdx, setFollowUpIdx] = useState<number | null>(null)

    const [selectedListIdx] = useState(() => {
        if (!screenerConfig.wordLists?.length) return 0
        return Math.floor(Math.random() * screenerConfig.wordLists.length)
    })
    const selectedList: ScreenerWordList | undefined = screenerConfig.wordLists?.[selectedListIdx]

    const baseScore = useMemo(
        () => baseResponses.reduce<number>((sum, v, i) => {
            const q = screenerConfig.questions[i]
            if (!q || !isQuestionScored(q)) return sum
            return sum + (v ?? 0)
        }, 0),
        [baseResponses, screenerConfig.questions],
    )

    const showExtension = ext && baseScore >= ext.threshold
    const extScore = useMemo(() => {
        if (!showExtension) return 0
        return baseScore + extResponses.reduce<number>((sum, v) => sum + (v ?? 0), 0)
    }, [showExtension, baseScore, extResponses])

    const currentScreener = showExtension && extendedScreener ? extendedScreener : screenerConfig
    const currentScore = showExtension ? extScore : baseScore
    const maxScore = getScreenerMaxScore(currentScreener)

    const gate = screenerConfig.gate
    const gateOpen = useMemo(() => {
        if (!gate) return true
        const required = baseResponses[gate.requiredIndex] === 1
        const anyOf = gate.anyOfIndices.some(i => baseResponses[i] === 1)
        return required && anyOf
    }, [gate, baseResponses])

    const gateEvaluated = !gate || baseResponses[gate.requiredIndex] !== null

    const interpretation = useMemo(
        () => currentScreener.interpretations.find(
            interp => currentScore >= interp.minScore && currentScore <= interp.maxScore,
        )?.label ?? '',
        [currentScreener.interpretations, currentScore],
    )

    const baseComplete = baseResponses.every((v, i) => {
        const q = screenerConfig.questions[i]
        if (!q) return true
        if (q.type === 'check' || q.type === 'info') return true
        if (gate && !gateOpen && i >= gate.gatedFromIndex) return true
        return v !== null
    })
    const extComplete = !showExtension || extResponses.every(v => v !== null)
    const followUpComplete = !screenerConfig.followUp || followUpIdx !== null
    const allComplete = baseComplete && extComplete && followUpComplete

    const handleBaseResponse = useCallback((qIdx: number, value: number) => {
        setBaseResponses(prev => {
            const next = [...prev]
            next[qIdx] = value
            return next
        })
    }, [])

    const handleCheckToggle = useCallback((qIdx: number, optIdx: number) => {
        setBaseResponses(prev => {
            const next = [...prev]
            const current = next[qIdx] ?? 0
            next[qIdx] = current ^ (1 << optIdx)
            return next
        })
    }, [])

    const handleExtResponse = useCallback((qIdx: number, value: number) => {
        setExtResponses(prev => {
            const next = [...prev]
            next[qIdx] = value
            return next
        })
    }, [])

    const handleRetake = useCallback(() => {
        setBaseResponses(screenerConfig.questions.map(() => null))
        if (extendedScreener && ext) {
            setExtResponses(extendedScreener.questions.slice(ext.carryOverQuestions).map(() => null))
        }
        setFollowUpIdx(null)
    }, [screenerConfig, extendedScreener, ext])

    return (
        <div className="px-4 pb-6">
            <p className="text-[10pt] text-secondary py-3 border-b border-tertiary/10">
                {screenerConfig.instruction}
            </p>

            <div className="mt-3">
                {screenerConfig.questions.map((q, qIdx) => {
                    if (gate && !gateOpen && qIdx >= gate.gatedFromIndex) return null

                    return (
                        <div key={qIdx}>
                            {q.sectionHeader && (
                                <div className="flex items-center gap-2 mt-4 mb-2 px-1">
                                    <div className="h-px flex-1 bg-tertiary/15" />
                                    <span className="text-[9pt] font-semibold text-secondary uppercase tracking-wider">
                                        {q.sectionHeader}
                                    </span>
                                    <div className="h-px flex-1 bg-tertiary/15" />
                                </div>
                            )}

                            {q.type === 'info' && (
                                <div className="px-1 py-2">
                                    <p className="text-[9pt] text-secondary leading-relaxed">
                                        {q.text}
                                    </p>
                                    {q.dynamicContent && selectedList && (
                                        <WordListContent type={q.dynamicContent} wordList={selectedList} />
                                    )}
                                </div>
                            )}

                            {q.type === 'check' && (
                                <div className="py-2 px-1">
                                    <p className="text-[10pt] text-primary mb-1.5">{q.text}</p>
                                    <ChipBar layout="wrap">
                                        {q.options?.map((opt, optIdx) => {
                                            const isSelected = ((baseResponses[qIdx] ?? 0) & (1 << optIdx)) !== 0
                                            return (
                                                <Chip
                                                    key={optIdx}
                                                    active={isSelected}
                                                    onClick={() => handleCheckToggle(qIdx, optIdx)}
                                                >
                                                    {isSelected && <Check size={10} className="inline mr-1" />}
                                                    {opt}
                                                </Chip>
                                            )
                                        })}
                                    </ChipBar>
                                </div>
                            )}

                            {q.type !== 'info' && q.type !== 'check' && (
                                <QuestionRow
                                    index={qIdx + 1}
                                    text={q.text}
                                    scaleOptions={q.scaleOptions ?? screenerConfig.scaleOptions}
                                    value={baseResponses[qIdx]}
                                    onChange={(v) => handleBaseResponse(qIdx, v)}
                                />
                            )}

                            {gate && qIdx === gate.gatedFromIndex - 1 && gateEvaluated && (
                                <ErrorDisplay
                                    type={gateOpen ? 'success' : 'warning'}
                                    icon={null}
                                    centered
                                    className="mx-1 my-3 text-center"
                                    message={gateOpen ? gate.positiveMessage : gate.negativeMessage}
                                />
                            )}
                        </div>
                    )
                })}
            </div>

            {showExtension && extendedScreener && ext && (
                <div className="mt-4 animate-cardAppearIn">
                    <div className="flex items-center gap-2 mb-2 px-1">
                        <div className="h-px flex-1 bg-themeyellow/30" />
                        <span className="text-[9pt] font-semibold text-secondary uppercase tracking-wider">
                            Extended to {extendedScreener.title}
                        </span>
                        <div className="h-px flex-1 bg-themeyellow/30" />
                    </div>
                    <div className="space-y-1">
                        {extendedScreener.questions.slice(ext.carryOverQuestions).map((q, qIdx) => (
                            <QuestionRow
                                key={`ext-${qIdx}`}
                                index={ext.carryOverQuestions + qIdx + 1}
                                text={q.text}
                                scaleOptions={q.scaleOptions ?? extendedScreener.scaleOptions}
                                value={extResponses[qIdx]}
                                onChange={(v) => handleExtResponse(qIdx, v)}
                            />
                        ))}
                    </div>
                </div>
            )}

            {screenerConfig.followUp && (
                <div className="py-2 px-1 mt-2 border-t border-tertiary/10">
                    <p className="text-[10pt] text-primary mb-1.5">
                        {screenerConfig.followUp.text}
                    </p>
                    <div className="flex gap-1">
                        {screenerConfig.followUp.options.map((opt, idx) => (
                            <button
                                key={idx}
                                onClick={() => setFollowUpIdx(idx)}
                                className={`flex-1 py-1.5 rounded text-[9pt] leading-tight text-center transition-all ${
                                    followUpIdx === idx
                                        ? 'bg-themeblue2/15 text-themeblue2 font-semibold ring-1 ring-themeblue2/30'
                                        : 'bg-themewhite2 text-tertiary hover:bg-themewhite'
                                }`}
                            >
                                {opt}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {allComplete && (
                <div className="mt-5 animate-cardAppearIn">
                    {(() => {
                        const aboveThreshold = currentScreener.invertThreshold
                            ? currentScore <= currentScreener.threshold
                            : currentScore >= currentScreener.threshold
                        return (
                            <div className={`rounded-xl p-4 border ${
                                aboveThreshold
                                    ? 'bg-themeyellow/10 border-themeyellow/25'
                                    : 'bg-themegreen/10 border-themegreen/20'
                            }`}>
                                <div className="flex items-center justify-between mb-2">
                                    <p className="text-[9pt] font-semibold text-primary uppercase tracking-wider">Result</p>
                                    <span className={`text-[10pt] px-2 py-0.5 rounded-full font-medium ${
                                        aboveThreshold
                                            ? 'bg-themeyellow/20 text-secondary'
                                            : 'bg-themegreen/15 text-themegreen'
                                    }`}>
                                        {interpretation}
                                    </span>
                                </div>
                                <p className="text-2xl font-bold text-primary">
                                    {currentScore}<span className="text-sm font-normal text-tertiary">/{maxScore}</span>
                                </p>
                                <button
                                    onClick={handleRetake}
                                    className="mt-3 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-medium bg-themewhite2 text-tertiary hover:bg-themewhite active:scale-95 transition-all"
                                >
                                    <RotateCcw size={14} />
                                    Retake
                                </button>
                            </div>
                        )
                    })()}
                </div>
            )}
        </div>
    )
}
