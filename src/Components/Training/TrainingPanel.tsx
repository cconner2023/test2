import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Activity,
  Ban,
  BookOpen,
  CalendarPlus,
  ChevronLeft,
  ClipboardCheck,
  Download,
  GraduationCap,
  Plus,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { BottomIsland } from '@/Components/primitives/BottomIsland'
import { AddFab } from '@/Components/primitives/AddFab'
import { ContentWrapper } from '@/Components/primitives/ContentWrapper'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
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
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import {
  formatMedicName,
  HQ_SUB_CLUSTER_ID,
  type CertTitleRow,
  type FlatTask,
  type SoldierReadinessEntry,
  type TaskRecord,
} from '../Settings/Supervisor/supervisorHelpers'
import { TrainingExportOverlay } from '../Settings/Supervisor/TrainingExportOverlay'
import type { CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import { hasContent as nineLineHasContent } from '../Reports/NineLineKB'
import type { MedevacRequest } from '../../Types/MedevacTypes'
import type { medListTypes } from '../../Data/MedData'
import { getIctlTaskData } from '../../Data/ICTLContent'
import {
  LibraryCalculator,
  LibraryRail,
  LibraryScreenBody,
  libraryHeader,
  type LibraryPersonnel,
} from './LibraryView'
import { kbDeepLink, kbScreenKey, kbScreenPath, type KbScreen } from './kbScreens'
import { TrainingDrillBody, TrainingStopList } from './TrainingCenterBody'
import { TrainingPaneBody } from './TrainingPaneBody'
import { TrainingCanvasHud } from './TrainingCanvasHud'
import { TrainingRailHead } from './TrainingRailHead'
import { TrainingScopeTree } from './TrainingScopeTree'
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
import { TrainingIsoCanvas, type TrainingIsoCanvasHandle } from './iso/TrainingIsoCanvas'
import { SELF_LEVEL, type SceneBuilding, type SceneGroup, type SceneStem } from './iso/echelonScene'

const STOP_ICONS: Record<TrainingStop, ReactNode> = {
  lib: <GraduationCap className="w-5 h-5" />,
  trn: <ClipboardCheck className="w-5 h-5" />,
  alg: <Activity className="w-5 h-5" />,
  crt: <ShieldCheck className="w-5 h-5" />,
}

const SHEET_H_VAR = '--training-sheet-h'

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
  const [librarySearch, setLibrarySearch] = useState('')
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
  const [sheetHeight, setSheetHeight] = useState(0)
  const handleSheetHeight = useCallback((px: number) => {
    remeasureRestingBottoms()
    setSheetHeight(px)
  }, [])

  const isoRef = useRef<TrainingIsoCanvasHandle>(null)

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
    subject,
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
    setLibrarySearch('')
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
    setLibrarySearch('')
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
    setLibrarySearch('')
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

  const handleSelectStem = useCallback((stem: SceneStem) => {
    if (stem.child && stem.clinicId) {
      const row = (canvasModel.childRosters[stem.clinicId] ?? []).find(r => r.id === stem.refId)
      selectSubject({
        type: 'child-soldier',
        clinicId: stem.clinicId,
        soldier: {
          id: stem.refId,
          name: row?.name ?? stem.label,
          firstName: null,
          lastName: null,
          credential: null,
          avatarId: null,
        },
      })
      return
    }
    selectSubject({ type: 'soldier', soldierId: stem.refId })
  }, [canvasModel.childRosters, selectSubject])

  const handleSelectBuilding = useCallback((building: SceneBuilding) => {
    if (building.clinicId) {
      const child = scope.childClusters.find(c => c.clinicId === building.clinicId)
      if (child) selectSubject({ type: 'child-cluster', clinicId: child.clinicId, name: child.clinicName })
      return
    }
    if (!building.subClusterId) return
    if (subject.type === 'sub-cluster' && subject.subClusterId === building.subClusterId) {
      selectSubject({ type: 'cluster' })
      return
    }
    selectSubject({ type: 'sub-cluster', subClusterId: building.subClusterId, name: building.name })
  }, [scope.childClusters, selectSubject, subject])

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

  const statById = useMemo(() => {
    const m = new Map<string, SoldierReadinessEntry>()
    for (const s of scope.teamMetrics.soldierReadiness) m.set(s.soldierId, s)
    return m
  }, [scope.teamMetrics.soldierReadiness])

  const railHead = isSup && scope.isSupervisor ? (
    <div className="shrink-0">
      <TrainingRailHead
        weeks={stop === 'crt'
          ? undefined
          : stop === 'alg'
            ? scope.encounterWeeks
            : scope.isChildScope
              ? scope.childTraining?.activity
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

  const canAddCert = stop === 'crt' && !!soldierScope

  const actionItems = useMemo<ContextMenuItem[]>(() => {
    if (stop === 'lib' || scope.isChildScope) return []

    if (stop === 'crt') {
      return scope.scopeCerts.length > 0
        ? [{ key: 'export-certs', label: 'Export certifications', icon: Download, onAction: () => { void actions.handleExportCerts() } }]
        : []
    }

    const options: ContextMenuItem[] = []

    if (referenceTaskId) {
      options.push({ key: 'reference', label: 'Reference', icon: BookOpen, onAction: () => openReference(referenceTaskId) })
    }
    options.push({ key: 'export', label: 'Export completions', icon: Download, onAction: () => setExportOpen(true) })

    const soldier = soldierScope
    if (!soldier || center?.kind !== 'drill') return options
    const sel = center.selection

    if (sel.kind === 'algorithm') {
      options.push(
        { key: 'evaluate', label: 'Evaluate', icon: ClipboardCheck, onAction: () => actions.handleEvaluateAlgorithm(soldier, sel.algorithmId, sel.algorithmName) },
        { key: 'schedule', label: 'Schedule Training', icon: CalendarPlus, onAction: () => actions.handleScheduleAlgorithm(soldier, sel.algorithmId, sel.algorithmName) },
      )
      return options
    }
    if (isEvaluableTaskId(sel.task.taskId)) {
      options.push({
        key: 'evaluate',
        label: 'Evaluate',
        icon: ClipboardCheck,
        onAction: () => actions.handleEvaluateTask(soldier, sel.task.taskId, sel.task.title),
      })
    }
    options.push({ key: 'assign', label: 'Assign Task', icon: UserPlus, onAction: () => actions.handleAssign(soldier, sel.task.taskId, sel.task.title) })
    return options
  }, [stop, scope.isChildScope, scope.scopeCerts.length, soldierScope, center, actions, referenceTaskId, openReference])

  const openNavSheet = useCallback(() => {
    setPaneStack([])
    setPaneError(null)
    setCenterStack([])
    setListError(null)
    setSheetOpen(true)
  }, [])

  const selfName = [userRank, userLastName].filter(Boolean).join(' ').toUpperCase() || 'MY READINESS'
  const selfIdLine = [userCredential, userId ? userId.slice(0, 8).toUpperCase() : ''].filter(Boolean).join(' · ')

  const headerConfig = useMemo(() => {
    const pills = [
      actionItems.length > 0 ? <HeaderMenuPill key="more" items={actionItems} /> : null,
      isMobile && isSupervisorStop(stop)
        ? <PillButton key="nav" icon={Users} iconSize={18} onClick={openNavSheet} label="Personnel" />
        : null,
    ].filter(Boolean)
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
      rightContent: selfBlock || pills.length > 0 ? (
        <>
          {selfBlock}
          {pills.length > 0 ? <HeaderPill>{pills}</HeaderPill> : null}
        </>
      ) : undefined,
      hideDefaultClose: isMobile,
    }
  }, [stop, isMobile, openNavSheet, actionItems, selfName, selfIdLine])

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

  const handleSelectCertTitle = useCallback((row: CertTitleRow) => {
    setCenterStack(prev => [...prev, { kind: 'cert', title: row.title, certKey: row.key }])
  }, [])

  const islandFab = !isMobile && canAddCert ? (
    <div className="absolute right-4">
      <AddFab label="Add certification" onClick={actions.handleAddCert} />
    </div>
  ) : undefined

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
    ? (pane.kind === 'cert' ? (actions.openCert?.cert.title ?? paneTitleOf(pane)) : paneTitleOf(pane))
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
    setLibrarySearch('')
  }, [pane, closePane, centerStack.length])

  const closeSheet = useCallback(() => {
    setPaneStack([])
    setPaneError(null)
    setCenterStack([])
    setListError(null)
    setKbStack([])
    setLibrarySearch('')
    setSheetOpen(false)
  }, [])

  const sheetAddCert = isMobile && canAddCert && drill === 'center' && center?.kind === 'list' ? (
    <PillButton icon={Plus} iconSize={18} onClick={actions.handleAddCert} label="Add certification" />
  ) : undefined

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
          Training, Algorithms and Certs need the supervisor role. The library stays open.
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
      onSelectCertTitle={handleSelectCertTitle}
      onAddCert={actions.handleAddCert}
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
        searchQuery={railSearch}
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
      searchQuery={librarySearch}
      onSearchQueryChange={setLibrarySearch}
      isMobile={isMobile}
      personnel={personnel}
      onSelectPersonnel={openPersonnel}
      scrollable={scrollable}
      showSearch={scrollable}
    />
  )

  const canvasSheetInset = !drill || drillCapped ? Math.round(sheetHeight) : 0
  const isoInsets = isMobile
    ? { left: 60, right: 16, top: 16, bottom: 16 }
    : { left: 60, right: 72 + (drill ? drillWidth + 12 : 0), top: 24, bottom: 96 }

  const canvas = (
    <TrainingIsoCanvas
      ref={isoRef}
      scene={canvasModel.scene}
      level={level}
      explode={explode}
      insets={isoInsets}
      sheetInset={isMobile ? canvasSheetInset : 0}
      selectedBuildingId={canvasModel.selectedBuildingId}
      selectedStemId={canvasModel.selectedStemId}
      selectedGroupId={canvasModel.selectedGroupId}
      stemValue={canvasModel.stemValue}
      buildingValue={canvasModel.buildingValue}
      callout={canvasModel.callout}
      fitKey={`${level}:${explode}:${subjectKey(subject)}:${canvasModel.selectedGroupId ?? ''}:${canvasModel.selectedBuildingId ?? ''}:${canvasModel.selectedStemId ?? ''}:${stop}:${canvasSheetInset}:${isoInsets.right}`}
      onSelectStem={handleSelectStem}
      onSelectBuilding={handleSelectBuilding}
      onSelectGroup={handleSelectGroup}
      onSelectLevel={handleSelectLevel}
      onBackdrop={handleCanvasBackdrop}
    />
  )

  const hud = (
    <TrainingCanvasHud
      levels={canvasModel.scene.levels}
      explode={explode}
      liftVar={SHEET_H_VAR}
      onToggleExplode={handleToggleExplode}
      onZoomIn={() => isoRef.current?.zoomBy(1.5)}
      onZoomOut={() => isoRef.current?.zoomBy(1 / 1.5)}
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
      fab={islandFab}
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
        glassHeader={isMobile && stop === 'lib'}
        scrollDisabled={!(isMobile && stop === 'lib')}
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
              <div
                className="h-full relative"
                style={{ [SHEET_H_VAR]: `${sheetHeight}px` } as CSSProperties}
              >
                {guardedMain(
                  <>
                    {canvas}
                    {hud}
                  </>,
                )}
              </div>
            )
          ) : (
            <div className="flex h-full relative">
              <DesktopRail>
                {stop === 'lib' ? libraryRail(true) : (
                  <>
                    <RailSearchRow
                      value={railSearch}
                      onChange={setRailSearch}
                      placeholder="Search personnel"
                    />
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
            actions={drillActions ?? sheetAddCert}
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
