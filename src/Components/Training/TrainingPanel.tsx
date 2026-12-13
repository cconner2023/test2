import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Activity, Ban, BookOpen, CalendarPlus, ChevronLeft, ClipboardCheck, Download, GraduationCap, Users, Shield } from 'lucide-react';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { ContentWrapper } from '@/Components/primitives/ContentWrapper'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { Sheet } from '@/Components/primitives/Sheet'
import { MAP_SHEET_VH, MAP_SHEET_BODY_PX } from '@/Components/primitives/mapSheet'
import { type SliderStop } from '@/Components/primitives/SliderRail'
import { SkeletonRows, SkeletonSections } from '@/Components/primitives/Skeleton'
import { useEscBackout } from '../../Hooks/useEscBackout'
import { remeasureRestingBottoms } from '../../Hooks/useRestingBottom'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useMedevacStore } from '../../stores/useMedevacStore'
import { KB_TC3_MODE } from '../../lib/featureFlags'
import { isEvaluableTaskId } from '../../Utilities/algorithmCompetency'
import { listAllAlgorithms } from '../../Utilities/algorithmStp'
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import {
  formatMedicName,
  HQ_SUB_CLUSTER_ID,
  isTrainingExempt,
  type FlatTask,
  type SoldierReadinessEntry,
  type TaskRecord,
} from '../Settings/Supervisor/supervisorHelpers'
import { TrainingExportOverlay } from '../Settings/Supervisor/TrainingExportOverlay'
import type { CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import { hasContent as nineLineHasContent } from '../Reports/NineLineKB'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { MedevacRequest } from '../../Types/MedevacTypes'
import type { medListTypes } from '../../Data/MedData'
import { getIctlTaskData } from '../../Data/ICTLContent'
import {
  LibraryCalculator,
  LibraryRail,
  LibraryScreenBody,
  libraryHeader,
  useLibrarySearch,
  type LibraryPersonnel,
} from './LibraryView'
import { kbDeepLink, kbScreenKey, kbScreenPath, type KbScreen } from './kbScreens'
import { TrainingDrillBody, TrainingStopList } from './TrainingCenterBody'
import { TrainingPaneBody } from './TrainingPaneBody'
import { TrainingCanvasHud } from './TrainingCanvasHud'
import { TrainingHeaderRing } from './TrainingHeaderRing'
import { TrainingRailHead } from './TrainingRailHead'
import { TrainingScopeTree } from './TrainingScopeTree'
import { SearchResults } from '../SearchResults'
import type { SearchResultType } from '../../Types/CatTypes'
import { SupervisorClinicFilterPanel } from '../SupervisorClinicSwitcher'
import { useScopedSupervisingClinic } from '../../Hooks/useScopedSupervisingClinic'
import { TrainingSelfPlane } from './TrainingSelfPlane'
import { TrainingSelfCorner } from './TrainingSelfCorner'
import { useAuthStore } from '../../stores/useAuthStore'
import { TrainingRowMenu, type RowMenuState } from './TrainingRowMenu'
import { useSupervisorScope } from './useSupervisorScope'
import { useSupervisorActions } from './useSupervisorActions'
import { useTrainingCanvas } from './useTrainingCanvas'
import {
  isSupervisorStop,
  orgParentCrumb,
  paneSoldierOf,
  paneSubtitleOf,
  paneTitleOf,
  screenTitle,
  TRAINING_STOPS,
  TRAINING_STOP_TITLES,
  type CenterScreen,
  type CrumbSpec,
  type CrumbTarget,
  type PaneScreen,
  type SupervisorStop,
  type TrainingStop,
} from './trainingScreens'
import { subjectKey, subjectLevel, type TreeSelection } from './trainingSubject'
import { TrainingIsoCanvas } from './iso/TrainingIsoCanvas'
import { RING_TILT } from './iso/isoCamera'
import { SELF_LEVEL, type SceneGroup } from './iso/echelonScene'

type TrainingActionMode = 'evaluate' | 'schedule'
type TrainingActionTarget = { kind: 'algorithm' | 'task'; id: string; name: string }

const STOP_ICONS: Record<TrainingStop, ReactNode> = {
  lib: <GraduationCap className="w-5 h-5" />,
  trn: <ClipboardCheck className="w-5 h-5" />,
  alg: <Activity className="w-5 h-5" />,
}

const DRILL_RESERVE = 432

export interface TrainingPanelProps {
  isVisible: boolean
  onClose: () => void
  initialView?: string | null
  initialTaskId?: string | null
  initialMedication?: medListTypes | null
  initialScreenerId?: string | null
  initialMedevacReq?: MedevacRequest | null
}

export function TrainingPanel({
  isVisible,
  onClose,
  initialView,
  initialTaskId,
  initialMedication,
  initialScreenerId,
  initialMedevacReq,
}: TrainingPanelProps) {
  useScopedSupervisingClinic()
  const isMobile = useIsMobile()
  const userRank = useAuthStore(s => s.profile?.rank) ?? ''
  const userLastName = useAuthStore(s => s.profile?.lastName) ?? ''
  const userCredential = useAuthStore(s => s.profile?.credential) ?? ''
  const userId = useAuthStore(s => s.user?.id) ?? ''
  const tc3Mode = KB_TC3_MODE

  const [stop, setStop] = useState<TrainingStop>('lib')
  const [subject, setSubject] = useState<TreeSelection>({ type: 'cluster' })
  const [centerStack, setCenterStack] = useState<CenterScreen[]>([])
  const [paneStack, setPaneStack] = useState<PaneScreen[]>([])
  const [kbStack, setKbStack] = useState<KbScreen[]>([])
  const [librarySearchQuery, setLibrarySearchQuery] = useState('')
  const [paneError, setPaneError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [recordHeaderActions, setRecordHeaderActions] = useState<ReactNode>(null)
  const [kbHeaderActions, setKbHeaderActions] = useState<ReactNode>(null)
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null)
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<TaskRecord | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [railSearch, setRailSearch] = useState('')
  const [explode, setExplode] = useState(false)
  const [level, setLevel] = useState(SELF_LEVEL)
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const handleSheetHeight = useCallback(() => {
    remeasureRestingBottoms()
  }, [])

  const kbScreen = kbStack.length > 0 ? kbStack[kbStack.length - 1] : null
  const center = centerStack[centerStack.length - 1] ?? null
  const pane = paneStack[paneStack.length - 1] ?? null
  const isSup = isSupervisorStop(stop)

  const medevacReq = useMedevacStore(s => s.req)
  const resetMedevacReq = useMedevacStore(s => s.resetReq)
  const setMedevacReq = useMedevacStore(s => s.setReq)

  const scope = useSupervisorScope(subject)
  const { subClusters } = useSubClusters()
  useClusterDirectoryVersion()

  const canvasModel = useTrainingCanvas({ scope, subClusters, subject, stop, pane })

  const closePane = useCallback(() => { setPaneStack([]); setPaneError(null) }, [])
  const openPane = useCallback((screen: PaneScreen) => { setPaneStack([screen]); setPaneError(null) }, [])
  const pushPane = useCallback((screen: PaneScreen) => { setPaneStack(prev => [...prev, screen]); setPaneError(null) }, [])
  const popPane = useCallback(() => { setPaneStack(prev => prev.slice(0, -1)); setPaneError(null) }, [])

  const handleClose = useCallback(() => {
    if (stop === 'lib') resetMedevacReq()
    setSubject({ type: 'cluster' })
    setLevel(SELF_LEVEL)
    setExplode(false)
    setCenterStack([])
    setPaneStack([])
    setSheetOpen(false)
    onClose()
  }, [stop, resetMedevacReq, onClose])

  const actions = useSupervisorActions({
    scope,
    pane,
    paneStack,
    openPane,
    pushPane,
    popPane,
    closePane,
    setPaneError,
    setListError,
    onHandOff: handleClose,
  })

  const pointSubject = useCallback((selection: TreeSelection) => {
    setSubject(selection)
    setCenterStack([])
    setPaneStack([])
  }, [])

  const focusSubject = useCallback((selection: TreeSelection) => {
    setSubject(selection)
    setLevel(subjectLevel(selection))
    setExplode(false)
  }, [])

  const selectSubject = useCallback((selection: TreeSelection) => {
    focusSubject(selection)
    setCenterStack(isSupervisorStop(stop) ? [{ kind: 'list', stop }] : [])
    setPaneStack([])
  }, [focusSubject, stop])

  const handleSelectStop = useCallback((id: string) => {
    const next = id as TrainingStop
    setStop(next)
    setPaneStack([])
    setKbStack([])
    if (!isSupervisorStop(next)) {
      setCenterStack([])
      setExplode(false)
      setSheetOpen(false)
      return
    }
    setCenterStack([{ kind: 'list', stop: next }])
    setSheetOpen(true)
  }, [])

  const goSupervisorStop = useCallback((next: SupervisorStop, stack: CenterScreen[]) => {
    setLibrarySearchQuery('')
    setKbStack([])
    setPaneStack([])
    setCenterStack(stack[0]?.kind === 'list' ? stack : [{ kind: 'list', stop: next }, ...stack])
    setStop(next)
    setSheetOpen(true)
  }, [])

  const handleSelectLane = useCallback((next: SupervisorStop) => {
    if (!scope.isSupervisor) return
    const self = scope.currentUserId && scope.medics.some(m => m.id === scope.currentUserId)
      ? { type: 'soldier' as const, soldierId: scope.currentUserId }
      : { type: 'cluster' as const }
    focusSubject(self)
    goSupervisorStop(next, [])
  }, [scope.isSupervisor, scope.currentUserId, scope.medics, focusSubject, goSupervisorStop])

  const openUnitCoverage = useCallback(() => {
    focusSubject({ type: 'cluster' })
    goSupervisorStop('trn', [])
  }, [focusSubject, goSupervisorStop])

  const openTaskCoverage = useCallback((taskId: string) => {
    let task: FlatTask | null = null
    for (const tasks of scope.testableTaskMap.values()) {
      const hit = tasks.find(t => t.taskId === taskId)
      if (hit) { task = hit; break }
    }
    goSupervisorStop('trn', task
      ? [{ kind: 'area', areaName: task.areaName }, { kind: 'drill', selection: { kind: 'ictl', task } }]
      : [])
  }, [scope.testableTaskMap, goSupervisorStop])

  const openPersonnel = useCallback((soldierId: string) => {
    focusSubject({ type: 'soldier', soldierId })
    goSupervisorStop('trn', [])
  }, [focusSubject, goSupervisorStop])

  const openKbScreen = useCallback((next: KbScreen) => { setKbStack(kbScreenPath(next)) }, [])

  const openCalculator = useCallback(() => {
    setKbStack([])
    setLibrarySearchQuery('')
    setCalculatorOpen(true)
  }, [])

  const openReference = useCallback((taskId: string) => {
    setPaneStack([])
    setCenterStack([])
    setKbStack(kbScreenPath({ kind: 'ictl-task', taskId }))
    setStop('lib')
    setSheetOpen(false)
  }, [])

  const popCenter = useCallback(() => {
    setCenterStack(prev => prev.slice(0, -1))
    setListError(null)
  }, [])

  const paneBack = useCallback(() => {
    if (paneStack.length > 1) popPane()
    else closePane()
  }, [paneStack.length, popPane, closePane])

  const libraryBack = useCallback(() => {
    setLibrarySearchQuery('')
    if (kbScreen?.kind === 'nine-line') resetMedevacReq()
    setKbStack(prev => prev.slice(0, -1))
  }, [kbScreen, resetMedevacReq])

  const handleBack = useCallback(() => {
    if (pane) { paneBack(); return }
    if (centerStack.length > 0) { popCenter(); return }
    if (kbStack.length > 0) { libraryBack(); return }
  }, [pane, paneBack, centerStack.length, popCenter, kbStack.length, libraryBack])

  const applyDeepLink = useCallback(() => {
    const link = kbDeepLink(initialView, {
      taskId: initialTaskId,
      medication: initialMedication,
      screenerId: initialScreenerId,
      tc3Mode,
    })
    if (link.calculator) {
      setStop('lib')
      setKbStack([])
      setCalculatorOpen(true)
      return true
    }
    if (!link.screen) return false
    if (link.screen.kind === 'nine-line' && initialMedevacReq) setMedevacReq(initialMedevacReq)
    setStop('lib')
    setKbStack(kbScreenPath(link.screen))
    return true
  }, [initialView, initialTaskId, initialMedication, initialScreenerId, tc3Mode, initialMedevacReq, setMedevacReq])

  useEffect(() => {
    if (!isVisible) return
    if (!applyDeepLink()) {
      setStop('lib')
      setCenterStack([])
      setKbStack([])
      setSheetOpen(false)
    }
  }, [isVisible])

  const kbOpenSeq = useNavigationStore(s => s.kbOpenSeq)
  const kbTargetId = useNavigationStore(s => s.kbInitialTargetId)
  const clearKbTargetId = useNavigationStore(s => s.clearKbInitialTargetId)
  const lastInitialViewRef = useRef<{ visible: boolean; view: string | null | undefined; seq: number }>({ visible: false, view: undefined, seq: 0 })

  useEffect(() => {
    const prev = lastInitialViewRef.current
    lastInitialViewRef.current = { visible: isVisible, view: initialView, seq: kbOpenSeq }
    if (!isVisible) return
    if (prev.visible && prev.view === initialView && prev.seq === kbOpenSeq) return
    applyDeepLink()
  }, [isVisible, initialView, kbOpenSeq])

  useEffect(() => {
    if (!isVisible || !kbTargetId) return
    const link = kbDeepLink(initialView, { targetId: kbTargetId, tc3Mode })
    if (link.screen) { setStop('lib'); setKbStack(kbScreenPath(link.screen)) }
    clearKbTargetId()
  }, [isVisible, kbTargetId, initialView, tc3Mode, clearKbTargetId])

  const supervisorMemberId = useNavigationStore(s => s.trainingMemberId)
  const clearSupervisorMember = useNavigationStore(s => s.clearTrainingMember)
  useEffect(() => {
    if (!isVisible || !supervisorMemberId || !scope.isSupervisor) return
    if (!scope.medics.some(m => m.id === supervisorMemberId)) return
    setStop('trn')
    selectSubject({ type: 'soldier', soldierId: supervisorMemberId })
    setPaneError(null)
    setSheetOpen(true)
    clearSupervisorMember()
  }, [isVisible, supervisorMemberId, scope.isSupervisor, scope.medics, selectSubject, clearSupervisorMember])

  useEffect(() => {
    if (!scope.loading && !scope.isSupervisor && stop !== 'lib') setStop('lib')
  }, [scope.loading, scope.isSupervisor, stop])

  useEffect(() => { setRailSearch('') }, [stop])

  const handleSelectRing = useCallback((key: string) => {
    if (key === 'self') { selectSubject({ type: 'cluster' }); return }
    if (key.startsWith('sec:')) {
      const subClusterId = key.slice(4)
      if (subject.type === 'sub-cluster' && subject.subClusterId === subClusterId) {
        selectSubject({ type: 'cluster' })
        return
      }
      const name = canvasModel.dials.flatMap(d => d.segs).find(s => s.key === key)?.name ?? ''
      selectSubject({ type: 'sub-cluster', subClusterId, name })
      return
    }
    if (key.startsWith('sol:')) { selectSubject({ type: 'soldier', soldierId: key.slice(4) }); return }
    if (!key.startsWith('child:')) return
    const [, clinicId, userId] = key.split(':')
    const child = scope.childClusters.find(c => c.clinicId === clinicId)
    if (!userId) {
      if (child) selectSubject({ type: 'child-cluster', clinicId: child.clinicId, name: child.clinicName })
      return
    }
    const row = (canvasModel.childRosters[clinicId] ?? []).find(r => r.id === userId)
    const tick = canvasModel.dials
      .flatMap(d => d.segs)
      .flatMap(s => s.ticks)
      .find(t => t.key === key)
    selectSubject({
      type: 'child-soldier',
      clinicId,
      soldier: {
        id: userId,
        name: row?.name ?? tick?.label ?? 'Published soldier',
        firstName: null,
        lastName: null,
        credential: null,
        avatarId: null,
      },
    })
  }, [canvasModel.childRosters, canvasModel.dials, scope.childClusters, selectSubject, subject])

  const handleSelectGroup = useCallback((group: SceneGroup) => {
    if (!group.clinicId) { selectSubject({ type: 'cluster' }); return }
    const child = scope.childClusters.find(c => c.clinicId === group.clinicId)
    if (!child) return
    selectSubject({ type: 'child-cluster', clinicId: child.clinicId, name: child.clinicName })
  }, [scope.childClusters, selectSubject])

  const handleToggleExplode = useCallback(() => {
    const next = !explode
    setExplode(next)
    if (next) pointSubject({ type: 'cluster' })
  }, [explode, pointSubject])

  const handleSelectLevel = useCallback((next: number) => {
    setLevel(next)
    pointSubject({ type: 'cluster' })
  }, [pointSubject])

  const handleCanvasBackdrop = useCallback(() => {
    pointSubject({ type: 'cluster' })
  }, [pointSubject])

  const centerTitle = center && center.kind !== 'list' ? screenTitle(center) : scope.subjectLabel

  const childLabel = useMemo(() => {
    if (subject.type === 'child-cluster') return clusterLabel(subject.clinicId, subject.name)
    if (subject.type === 'child-soldier') {
      const child = scope.childClusters.find(c => c.clinicId === subject.clinicId)
      return child ? clusterLabel(child.clinicId, child.clinicName) : null
    }
    return null
  }, [subject, scope.childClusters])

  const parentSubCluster = useMemo(() => {
    if (subject.type !== 'soldier') return null
    const medic = scope.medics.find(m => m.id === subject.soldierId)
    const id = medic?.subClusterId
    const named = id ? subClusters.find(sc => sc.id === id) : undefined
    return named ?? { id: HQ_SUB_CLUSTER_ID, name: 'HQ' }
  }, [subject, scope.medics, subClusters])

  const orgCrumb = useMemo(
    () => orgParentCrumb({
      stop,
      subject,
      rootLabel: scope.clinicName ?? 'My Cluster',
      childLabel,
      parentSubCluster,
    }),
    [stop, subject, scope.clinicName, childLabel, parentSubCluster],
  )

  const crumb = useMemo<CrumbSpec | null>(() => {
    const soldier = pane ? paneSoldierOf(pane) : null
    if (soldier) {
      const onSubject = subject.type === 'child-soldier' && subject.soldier.id === soldier.id
      return {
        key: `pane:${soldier.id}`,
        label: formatMedicName(soldier),
        target: {
          kind: 'subject',
          selection: onSubject ? subject : { type: 'soldier', soldierId: soldier.id },
        },
      }
    }
    if (!pane && center && center.kind !== 'list') {
      return {
        key: `subject:${subjectKey(subject)}`,
        label: scope.subjectLabel,
        target: { kind: 'subject', selection: subject },
      }
    }
    return orgCrumb
  }, [orgCrumb, pane, center, subject, scope.subjectLabel])

  const goCrumb = useCallback((target: CrumbTarget) => {
    setPaneStack([])
    setPaneError(null)
    selectSubject(target.selection)
  }, [selectSubject])

  const paneCrumbRow = !crumb ? undefined : (
    <button
      key={crumb.key}
      type="button"
      className="block max-w-full truncate text-left text-[8.5pt] font-mono tracking-wide text-tertiary hover:text-primary active:scale-95 transition-all"
      onClick={() => goCrumb(crumb.target)}
    >
      {crumb.label}
    </button>
  )

  const personnel = useMemo<LibraryPersonnel[]>(() => {
    if (!scope.isSupervisor) return []
    const names = new Map(subClusters.map(c => [c.id, c.name]))
    return scope.medics.map(m => ({
      id: m.id,
      label: formatMedicName(m),
      subtitle: [m.credential, m.subClusterId ? names.get(m.subClusterId) : 'HQ'].filter(Boolean).join(' · '),
    }))
  }, [scope.isSupervisor, scope.medics, subClusters])

  const personnelHits = useMemo(() => {
    const q = railSearch.trim().toLowerCase()
    if (isMobile || !q) return []
    return personnel.filter(p => p.label.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q))
  }, [personnel, railSearch, isMobile])

  const personnelResults = useMemo<SearchResultType[]>(
    () => personnelHits.map(p => ({
      type: 'roster-member' as const,
      id: `ros:${p.id}`,
      icon: Shield,
      text: p.label,
      data: { memberId: p.id, subtitle: p.subtitle || undefined },
    })),
    [personnelHits],
  )

  const statById = useMemo(() => {
    const m = new Map<string, SoldierReadinessEntry>()
    for (const s of scope.teamMetrics.soldierReadiness) m.set(s.soldierId, s)
    return m
  }, [scope.teamMetrics.soldierReadiness])

  const railHead = isSup && scope.isSupervisor ? (
    <div className="shrink-0">
      <TrainingRailHead
        weeks={scope.isChildScope
          ? (stop === 'alg' ? undefined : scope.childTraining?.activity)
          : stop === 'alg'
            ? scope.encounterWeeks
            : scope.activity}
        series={stop === 'alg' ? ['ran'] : undefined}
        onSelectWeek={stop === 'trn' && !scope.isChildScope ? actions.handleSelectWeek : undefined}
        selectedWeek={actions.openWeek}
      />
    </div>
  ) : null

  const coverageTaskId = useMemo(() => {
    if (!scope.isSupervisor || kbScreen?.kind !== 'ictl-task') return null
    for (const tasks of scope.testableTaskMap.values()) {
      if (tasks.some(t => t.taskId === kbScreen.taskId)) return kbScreen.taskId
    }
    return null
  }, [scope.isSupervisor, scope.testableTaskMap, kbScreen])

  const coveragePill = !scope.isSupervisor ? undefined
    : coverageTaskId ? (
      <PillButton icon={ClipboardCheck} iconSize={18} label="Unit coverage" onClick={() => openTaskCoverage(coverageTaskId)} />
    ) : kbScreen?.kind === 'ictl' ? (
      <PillButton icon={ClipboardCheck} iconSize={18} label="Unit coverage" onClick={openUnitCoverage} />
    ) : undefined

  const referenceTaskId = center?.kind === 'drill' && center.selection.kind === 'ictl'
    && getIctlTaskData(center.selection.task.taskId)
    ? center.selection.task.taskId
    : null

  const soldierScope = subject.type === 'soldier' && !scope.isChildScope ? scope.scopeMedics[0] : null

  const menuSoldiers = useMemo(
    () => [...scope.scopeMedics].sort((a, b) => formatMedicName(a).localeCompare(formatMedicName(b))),
    [scope.scopeMedics],
  )

  const menuTasks = useMemo<FlatTask[]>(() => {
    const out: FlatTask[] = []
    for (const tasks of scope.testableTaskMap.values()) out.push(...tasks)
    return out.sort((a, b) => a.title.localeCompare(b.title))
  }, [scope.testableTaskMap])

  const menuAlgorithms = useMemo(() => listAllAlgorithms(), [])

  const actionItems = useMemo<ContextMenuItem[]>(() => {
    if (stop === 'lib' || scope.isChildScope) return []

    const options: ContextMenuItem[] = []

    if (referenceTaskId) {
      options.push({ key: 'reference', label: 'Reference', icon: BookOpen, onAction: () => openReference(referenceTaskId) })
    }
    options.push({ key: 'export', label: 'Export completions', icon: Download, onAction: () => setExportOpen(true) })

    if (!scope.isSupervisor) return options

    const sel = center?.kind === 'drill' ? center.selection : null
    const onAlgorithm = sel?.kind === 'algorithm' ? sel : null
    const onTask = sel?.kind === 'ictl' ? sel.task : null
    const algorithmMode = !!onAlgorithm || (!onTask && stop === 'alg')
    const hasTarget = !!onAlgorithm || !!onTask

    const match = (text: string, filter: string) => {
      const q = filter.trim().toLowerCase()
      return q === '' || text.toLowerCase().includes(q)
    }

    const drilledTarget = (): TrainingActionTarget | null => {
      if (onAlgorithm) return { kind: 'algorithm', id: onAlgorithm.algorithmId, name: onAlgorithm.algorithmName }
      if (onTask) return { kind: 'task', id: onTask.taskId, name: onTask.title }
      return null
    }

    const run = (soldier: ClinicMedic, mode: TrainingActionMode, target: TrainingActionTarget) => {
      if (target.kind === 'algorithm') {
        if (mode === 'evaluate') actions.handleEvaluateAlgorithm(soldier, target.id, target.name)
        else actions.handleScheduleAlgorithm(soldier, target.id, target.name)
        return
      }
      if (mode === 'evaluate') actions.handleEvaluateTask(soldier, target.id, target.name)
      else actions.handleAssign(soldier, target.id, target.name)
    }

    const targetLevel = (soldier: ClinicMedic, mode: TrainingActionMode): SearchLevelSpec => algorithmMode
      ? {
          title: mode === 'evaluate' ? 'Evaluate algorithm' : 'Schedule algorithm',
          placeholder: 'Search algorithms',
          emptyText: 'No algorithm matches',
          rows: f => menuAlgorithms
            .filter(a => match(`${a.name} ${a.id} ${a.category}`, f))
            .map(a => ({ id: a.id, label: a.name, sub: a.category })),
          onPick: row => run(soldier, mode, { kind: 'algorithm', id: row.id, name: row.label }),
        }
      : {
          title: mode === 'evaluate' ? 'Evaluate task' : 'Schedule task',
          placeholder: 'Search tasks',
          emptyText: 'No task matches',
          rows: f => menuTasks
            .filter(t => mode === 'schedule' || isEvaluableTaskId(t.taskId))
            .filter(t => match(`${t.title} ${t.taskId} ${t.areaName}`, f))
            .map(t => ({ id: t.taskId, label: t.title, sub: t.taskId })),
          onPick: row => run(soldier, mode, { kind: 'task', id: row.id, name: row.label }),
        }

    const soldierLevel = (mode: TrainingActionMode): SearchLevelSpec => ({
      title: mode === 'evaluate' ? 'Evaluate soldier' : 'Schedule training',
      placeholder: 'Search personnel',
      rowVariant: 'personnel',
      emptyText: algorithmMode ? 'No soldier matches' : 'No rated soldier matches',
      rows: f => menuSoldiers
        .filter(m => algorithmMode || !isTrainingExempt(m))
        .filter(m => match(`${formatMedicName(m)} ${m.credential ?? ''}`, f))
        .map(m => ({
          id: m.id,
          label: formatMedicName(m),
          sub: m.credential ?? undefined,
          ...(hasTarget ? {} : { drill: targetLevel(m, mode) }),
        })),
      onPick: hasTarget
        ? row => {
            const soldier = menuSoldiers.find(m => m.id === row.id)
            const target = drilledTarget()
            if (soldier && target) run(soldier, mode, target)
          }
        : undefined,
    })

    const addAction = (mode: TrainingActionMode) => {
      const label = mode === 'evaluate' ? 'Evaluate Soldier' : 'Schedule Training'
      const icon = mode === 'evaluate' ? ClipboardCheck : CalendarPlus
      if (mode === 'evaluate' && onTask && !isEvaluableTaskId(onTask.taskId)) return
      if (!algorithmMode && soldierScope && isTrainingExempt(soldierScope)) return
      const target = drilledTarget()
      if (soldierScope && target) {
        options.push({ key: mode, label, icon, onAction: () => run(soldierScope, mode, target) })
        return
      }
      options.push({
        key: mode,
        label,
        icon,
        search: soldierScope ? targetLevel(soldierScope, mode) : soldierLevel(mode),
      })
    }

    addAction('evaluate')
    addAction('schedule')
    return options
  }, [
    stop, scope.isChildScope, scope.isSupervisor, soldierScope, center, actions,
    referenceTaskId, openReference, menuSoldiers, menuTasks, menuAlgorithms,
  ])

  const openNavSheet = useCallback(() => {
    setPaneStack([])
    setPaneError(null)
    setCenterStack([])
    setListError(null)
    setSheetOpen(true)
  }, [])

  const selfName = [userRank, userLastName].filter(Boolean).join(' ').toUpperCase() || 'MY READINESS'
  const selfIdLine = [userCredential, userId ? userId.slice(0, 8).toUpperCase() : ''].filter(Boolean).join(' · ')

  const librarySearch = useLibrarySearch({
    screen: kbScreen,
    query: librarySearchQuery,
    onQueryChange: setLibrarySearchQuery,
    onOpenScreen: openKbScreen,
    onOpenCalculator: openCalculator,
    personnel,
    onSelectPersonnel: openPersonnel,
  })

  const headerConfig = useMemo(() => {
    const menuItems: ContextMenuItem[] = isMobile && isSupervisorStop(stop)
      ? [...actionItems, { key: 'nav', label: 'Personnel', icon: Users, onAction: openNavSheet }]
      : actionItems
    const pills = menuItems.length > 0 ? [<HeaderMenuPill key="more" items={menuItems} />] : []
    const selfBlock = isMobile && stop === 'lib' ? (
      <div key="self" className="min-w-0 text-right pr-1">
        <div className="truncate text-[11pt] font-bold tracking-[0.06em] text-primary font-mono leading-tight">{selfName}</div>
        {selfIdLine && (
          <div className="truncate text-[8pt] font-medium tracking-[0.16em] text-tertiary font-mono leading-tight">{selfIdLine}</div>
        )}
      </div>
    ) : null
    return {
      title: TRAINING_STOP_TITLES[stop],
      search: stop === 'lib'
        ? librarySearch
        : {
            value: railSearch,
            onChange: setRailSearch,
            placeholder: 'Search personnel',
            dropdown: (
              <SearchResults
                results={personnelResults}
                searchTerm={railSearch}
                onResultClick={(r) => {
                  const id = r.data?.memberId
                  if (!id) return
                  setRailSearch('')
                  openPersonnel(id)
                }}
              />
            ),
          },
      rightContent: selfBlock || pills.length > 0 ? (
        <>
          {selfBlock}
          {pills.length > 0 ? <HeaderPill>{pills}</HeaderPill> : null}
        </>
      ) : undefined,
      hideDefaultClose: isMobile,
    }
  }, [stop, isMobile, openNavSheet, actionItems, selfName, selfIdLine, librarySearch, railSearch, personnelResults, openPersonnel])

  const handleOpenWeekRowMenu = useCallback((record: TaskRecord, rect: DOMRect) => {
    setListError(null)
    setRowMenu({ record, rect, open: actions.handleOpenWeekRecord })
  }, [actions.handleOpenWeekRecord])

  const handleOpenDrillRowMenu = useCallback((record: TaskRecord, rect: DOMRect) => {
    setListError(null)
    setRowMenu({ record, rect, open: actions.handleOpenRecord })
  }, [actions.handleOpenRecord])

  const handleSelectCategory = useCallback((areaName: string) => {
    setCenterStack(prev => [...prev, { kind: 'area', areaName }])
  }, [])

  const handleSelectDrill = useCallback((selection: CoverageSelection) => {
    setCenterStack(prev => [...prev, { kind: 'drill', selection }])
    setListError(null)
  }, [])

  const handleSelectAlgoCategory = useCallback((category: string) => {
    setCenterStack(prev => [...prev, { kind: 'algo-category', category }])
  }, [])

  const exportCompletions = useMemo(
    () => scope.tests.filter(t => scope.scopeIds.has(t.userId)),
    [scope.tests, scope.scopeIds],
  )

  const exportTaskIds = useMemo(() => {
    const areaScreen = centerStack.find(s => s.kind === 'area')
    if (!areaScreen || areaScreen.kind !== 'area') return undefined
    return new Set((scope.testableTaskMap.get(areaScreen.areaName) ?? []).map(t => t.taskId))
  }, [centerStack, scope.testableTaskMap])

  const stops: SliderStop[] = useMemo(
    () => (scope.isSupervisor ? TRAINING_STOPS : TRAINING_STOPS.filter(s => s.id === 'lib')).map(s => ({
      id: s.id,
      title: s.title,
      icon: STOP_ICONS[s.id],
    })),
    [scope.isSupervisor],
  )

  const libChrome = libraryHeader(kbScreen, {
    tc3Mode,
    onBack: libraryBack,
    onReview: () => openKbScreen({ kind: 'nine-line-export' }),
    canReview: nineLineHasContent(medevacReq),
  })

  const drill: 'pane' | 'center' | 'kb' | null =
    pane ? 'pane' : center ? 'center' : kbScreen ? 'kb' : null

  const drillTitle = pane
    ? paneTitleOf(pane)
    : drill === 'center' ? centerTitle
      : libChrome?.title ?? ''

  const drillEyebrow = drill === 'kb' ? undefined : paneCrumbRow
  const drillSubtitle = pane ? paneSubtitleOf(pane) : undefined
  const drillActions = pane
    ? (pane.kind === 'week' ? null : recordHeaderActions)
    : drill === 'kb' ? (libChrome?.actions ?? kbHeaderActions)
      : undefined
  const drillRightContent = drill === 'kb' && (libChrome?.rightContent || coveragePill)
    ? <HeaderPill>{libChrome?.rightContent}{coveragePill}</HeaderPill>
    : undefined
  const drillWidth = drill === 'kb' ? 440 : drill === 'center' ? 420 : 380
  const drillMaxHeight = pane?.kind === 'week' ? 60 : 92
  const drillCapped = drill === 'center'
  const drillSheetHeight = drillCapped ? MAP_SHEET_VH : pane?.kind === 'week' ? 60 : 85

  const closeDrill = useCallback(() => {
    if (pane) { closePane(); return }
    if (centerStack.length > 0) { setCenterStack([]); setListError(null); return }
    setKbStack([])
    setLibrarySearchQuery('')
  }, [pane, closePane, centerStack.length])

  const closeSheet = useCallback(() => {
    setPaneStack([])
    setPaneError(null)
    setCenterStack([])
    setListError(null)
    setKbStack([])
    setLibrarySearchQuery('')
    setSheetOpen(false)
  }, [])

  const canBack = pane
    ? true
    : drill === 'center' ? centerStack.length > 1
      : drill === 'kb' ? kbStack.length > 1
        : false

  const locked = (
    <div className="h-full flex items-center justify-center px-4">
      <div className="text-center">
        <Ban size={28} className="mx-auto mb-3 text-tertiary" />
        <h3 className="text-base font-semibold text-primary mb-1">Supervisor stops are locked</h3>
        <p className="text-sm text-tertiary">
          Training and Algorithms need the supervisor role. The library stays open.
        </p>
      </div>
    </div>
  )

  const guardedMain = (body: ReactNode) => {
    if (scope.loading) {
      return (
        <div className="absolute inset-0 overflow-y-auto overscroll-y-contain px-5 py-5">
          <SkeletonSections sections={[3, 3]} variant="text" />
        </div>
      )
    }
    if (!scope.isSupervisor) return <div className="absolute inset-0">{locked}</div>
    return body
  }

  const guardedRail = (body: ReactNode) => {
    if (scope.loading) return <SkeletonRows count={6} variant="text" divided={false} />
    if (!scope.isSupervisor) return null
    return body
  }

  const guardedPane = (body: ReactNode) => {
    if (scope.loading) return <SkeletonSections sections={[3, 3]} variant="text" />
    if (!scope.isSupervisor) return locked
    return body
  }

  const stopList = isSupervisorStop(stop) ? (
    <TrainingStopList
      stop={stop}
      subject={subject}
      scope={scope}
      onSelectCategory={handleSelectCategory}
      onSelectAlgoCategory={handleSelectAlgoCategory}
    />
  ) : null

  const drillBody = pane ? (
    <TrainingPaneBody
      pane={pane}
      subject={subject}
      scope={scope}
      actions={actions}
      paneError={paneError}
      listError={listError}
      onOpenWeekRowMenu={handleOpenWeekRowMenu}
      onHeaderActions={setRecordHeaderActions}
    />
  ) : drill === 'center' && center?.kind === 'list' && isSup ? (
    guardedPane(stopList)
  ) : drill === 'center' && center && isSup ? (
    <TrainingDrillBody
      centerStack={centerStack}
      center={center}
      subject={subject}
      scope={scope}
      actions={actions}
      listError={listError}
      onSelectDrill={handleSelectDrill}
      onOpenDrillRowMenu={handleOpenDrillRowMenu}
    />
  ) : drill === 'kb' && kbScreen ? (
    <LibraryScreenBody
      key={kbScreenKey(kbScreen)}
      screen={kbScreen}
      onOpenScreen={openKbScreen}
      onBack={libraryBack}
      tc3Mode={tc3Mode}
      onHeaderActions={setKbHeaderActions}
    />
  ) : null

  const scopeTree = (
    <>
      <SupervisorClinicFilterPanel />
      <TrainingScopeTree
        medics={scope.medics}
        clinicName={scope.clinicName}
        statById={statById}
        selection={subject}
        onSelect={selectSubject}
        childClusters={scope.childClusters}
      />
    </>
  )

  const selfPlane = (
    <TrainingSelfPlane
      insets={{ left: 96, right: 96, top: 44, bottom: 40 }}
      onSelectLane={scope.isSupervisor ? handleSelectLane : undefined}
    />
  )

  const selfCorner = (
    <TrainingSelfCorner onSelectLane={scope.isSupervisor ? handleSelectLane : undefined} />
  )

  const libraryRail = (scrollable: boolean) => (
    <LibraryRail
      screen={kbScreen}
      onOpenScreen={openKbScreen}
      onOpenCalculator={openCalculator}
      scrollable={scrollable}
    />
  )

  const isoInsets = { left: 60, right: DRILL_RESERVE, top: 24, bottom: 96 }
  const headerDial = canvasModel.dials.find(d => d.level === level && (!canvasModel.selectedGroupId || d.key === canvasModel.selectedGroupId))
    ?? canvasModel.dials.find(d => d.level === level)
    ?? canvasModel.dials[0]
    ?? null

  const canvas = (
    <TrainingIsoCanvas
      scene={canvasModel.scene}
      level={level}
      explode={explode}
      insets={isoInsets}
      selectedGroupId={canvasModel.selectedGroupId}
      dials={canvasModel.dials}
      selectedRingKey={canvasModel.selectedRingKey}
      callout={canvasModel.callout}
      locked
      tilt={RING_TILT}
      fitKey={`${level}:${explode}:${canvasModel.fitKey}:${stop}`}
      onSelectRing={handleSelectRing}
      onSelectGroup={handleSelectGroup}
      onSelectLevel={handleSelectLevel}
      onBackdrop={handleCanvasBackdrop}
    />
  )

  const hud = (
    <TrainingCanvasHud
      levels={canvasModel.scene.levels}
      explode={explode}
      onToggleExplode={handleToggleExplode}
    />
  )

  const island = stops.length > 1 ? (
    <BottomIsland
      glass
      z="z-20"
      ariaLabel="Training stops"
      activeId={stop}
      onSelect={handleSelectStop}
      stops={stops}
    />
  ) : null

  useEscBackout(!isMobile && !!drill, canBack ? handleBack : closeDrill)

  return (
    <>
      <BaseDrawer
        desktopPosition="left"
        isVisible={isVisible}
        onClose={handleClose}
        mobilePanel
        searchScope="training"
        header={headerConfig}
        glassHeader={isMobile}
        scrollDisabled={!isMobile}
        scrollResetKey={stop}
      >
        <ContentWrapper>
          {isMobile ? (
            stop === 'lib' ? (
              <div className="pb-28">
                {selfCorner}
                {libraryRail(false)}
              </div>
            ) : (
              <div className="relative min-h-full">
                {guardedMain(
                  <div className="pl-3 pb-4">
                    <TrainingHeaderRing
                      dial={headerDial}
                      selectedRingKey={canvasModel.selectedRingKey}
                      onSelectRing={handleSelectRing}
                    />
                  </div>,
                )}
              </div>
            )
          ) : (
            <div className="flex h-full relative">
              <DesktopRail>
                {stop === 'lib' ? libraryRail(true) : (
                  <>
                    {railHead}
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4">
                      {guardedRail(<div className="pt-3">{scopeTree}</div>)}
                    </div>
                  </>
                )}
              </DesktopRail>

              <div className="relative flex-1 min-w-0">
                {stop === 'lib' ? selfPlane : guardedMain(
                  <>
                    {canvas}
                    {hud}
                  </>,
                )}
                {island}

                <PaneSurface
                  isOpen={!!drill}
                  onClose={closeDrill}
                  title={drillTitle}
                  eyebrow={drillEyebrow}
                  subtitle={drillSubtitle}
                  onBack={canBack ? handleBack : undefined}
                  rightContent={drillRightContent}
                  actions={drillActions ?? undefined}
                  width={drillWidth}
                  maxHeight={drillMaxHeight}
                  closeOnEsc={false}
                >
                  {drillBody}
                </PaneSurface>

                <LibraryCalculator isOpen={calculatorOpen} onClose={() => setCalculatorOpen(false)} />
              </div>
            </div>
          )}
        </ContentWrapper>

        {isMobile && island}

        {isMobile && (
          <Sheet
            isOpen={isVisible && ((isSup && sheetOpen) || !!drill)}
            onClose={closeSheet}
            title={drill ? drillTitle : scope.subjectLabel}
            titleNode={drill && drill !== 'kb' ? (
              <div className="min-w-0">
                {paneCrumbRow}
                <div className="truncate text-[13pt] font-semibold text-primary">{drillTitle}</div>
                {drillSubtitle && <div className="truncate text-[9pt] text-tertiary font-mono">{drillSubtitle}</div>}
              </div>
            ) : undefined}
            maxHeight={drill ? drillSheetHeight : MAP_SHEET_VH}
            maxBodyHeight={drillCapped ? MAP_SHEET_BODY_PX : undefined}
            onHeightChange={handleSheetHeight}
            backdrop={drill === 'kb' ? 'block' : 'none'}
            draggable={!drill || drillCapped}
            zIndex={1200}
            leftContent={drill && canBack ? (
              <HeaderPill>
                <PillButton icon={ChevronLeft} iconSize={18} onClick={handleBack} label="Back" />
              </HeaderPill>
            ) : undefined}
            rightContent={drill === 'kb' ? drillRightContent : undefined}
            actions={drillActions}
          >
            {drill ? drillBody : (
              <>
                {railHead}
                <div className="pt-3">{guardedRail(scopeTree)}</div>
              </>
            )}
          </Sheet>
        )}

        {isMobile && <LibraryCalculator isOpen={calculatorOpen} onClose={() => setCalculatorOpen(false)} />}
      </BaseDrawer>

      <TrainingRowMenu
        menu={rowMenu}
        confirmRecord={confirmDeleteRow}
        onCloseMenu={() => setRowMenu(null)}
        onReEvaluate={actions.handleReEvaluateRecord}
        onRequestDelete={setConfirmDeleteRow}
        onConfirmDelete={record => { setConfirmDeleteRow(null); void actions.deleteRecord(record, false) }}
        onCancelDelete={() => setConfirmDeleteRow(null)}
      />

      <TrainingExportOverlay
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        scopeLabel={centerStack.length > 1 ? `${scope.subjectLabel} · ${centerTitle}` : scope.subjectLabel}
        filenameStem={scope.exportStem}
        completions={exportCompletions}
        resolveName={scope.resolveName}
        taskIds={exportTaskIds}
      />
    </>
  )
}
