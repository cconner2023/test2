import { useEffect, useCallback, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Lock, CalendarDays, ClipboardList, RotateCcw } from 'lucide-react'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { INSET } from '@/Components/primitives/rowDensity'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { useCalendarWrite } from '../../Hooks/useCalendarWrite'
import { useCalendarStore } from '../../stores/useCalendarStore'
import { getTaskData } from '../../Data/TrainingData'
import type { TaskTrainingData } from '../../Data/TrainingData'
import type { subjectAreaArrayOptions } from '../../Types/CatTypes'
import { buildStpTasksByCategory, type StpTaskRow } from '../../lib/stpTasks'
import { useTrainingCompletions, type TrainingCompletionUI } from '../../Hooks/useTrainingCompletions'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import { AudioAidPlayer } from '../AudioAidPlayer'
import { ImageAidGallery } from '../ImageAidGallery'
import { useAuthStore } from '../../stores/useAuthStore'
import { skillLevelLabels } from '../../Data/TrainingConstants'
import { PerformanceStepItem } from '../TrainingStepComponents'
import { SectionHeader } from '@/Components/primitives/Section'

function AssignmentsSection({
    assignments,
    onSelectTask,
    resolveName,
}: {
    assignments: TrainingCompletionUI[]
    onSelectTask: (t: subjectAreaArrayOptions) => void
    resolveName: (id: string | null) => string
}) {
    if (assignments.length === 0) return null

    const formatDueDate = (iso: string) => {
        const d = new Date(iso + 'T00:00:00')
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    }

    const now = new Date()

    return (
        <div className="pt-4 pb-1">
            <div className={INSET}>
                <SectionHeader trailing={<span className="text-[9pt] text-tertiary">{assignments.length}</span>}>
                    Assignments
                </SectionHeader>
            </div>
            <div>
                {assignments.map((a, idx) => {
                    const taskData = getTaskData(a.trainingItemId)
                    const title = taskData?.title ?? a.trainingItemId
                    const isOverdue = a.dueDate && new Date(a.dueDate) < now

                    return (
                        <button
                            key={a.id}
                            onClick={() => {
                                if (!taskData) return
                                onSelectTask({
                                    id: 0,
                                    icon: a.trainingItemId,
                                    text: title,
                                    isParent: false,
                                    parentId: 0,
                                })
                            }}
                            className={`flex items-center gap-3 w-full ${INSET} py-3.5 text-left active:scale-95 transition-all
                                hover:bg-themeblue2/5 cursor-pointer
                                ${idx > 0 ? 'border-t border-tertiary/8' : ''}`}
                        >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isOverdue ? 'bg-themeredred/10' : 'bg-themeblue3/10'
                            }`}>
                                <ClipboardList size={14} className={isOverdue ? 'text-themeredred' : 'text-themeblue2'} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-primary truncate">{title}</p>
                                <div className="flex items-center gap-2 mt-0.5">
                                    <span className="text-[9pt] text-tertiary">
                                        {resolveName(a.supervisorId)}
                                    </span>
                                    {a.dueDate && (
                                        <>
                                            <span className="text-tertiary">·</span>
                                            <span className={`text-[9pt] font-medium ${
                                                isOverdue ? 'text-themeredred' : 'text-tertiary'
                                            }`}>
                                                {isOverdue ? 'Overdue' : 'Due'} {formatDueDate(a.dueDate)}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                            <div className={`shrink-0 w-2 h-2 rounded-full ${
                                isOverdue ? 'bg-themeredred' : 'bg-themeblue2'
                            }`} />
                        </button>
                    )
                })}
            </div>
        </div>
    )
}

function TaskRow({
    task,
    onClick,
    isTaskCompleted,
    isTaskViewed,
    assignment,
}: {
    task: StpTaskRow
    onClick: () => void
    isTaskCompleted: (id: string) => boolean
    isTaskViewed: (id: string) => boolean
    assignment?: ReturnType<ReturnType<typeof useTrainingCompletions>['getAssignment']>
}) {
    const hasData = !!getTaskData(task.taskId)
    const completed = isTaskCompleted(task.taskId)
    const viewed = isTaskViewed(task.taskId)
    const badge = skillLevelLabels[task.levelName] ?? task.levelName

    const isAssigned = assignment && !assignment.completedAt
    const isOverdue = isAssigned && assignment.dueDate && new Date(assignment.dueDate) < new Date()

    const formatDueDate = (iso: string) => {
        const d = new Date(iso + 'T00:00:00')
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    }

    const Row = hasData ? 'button' : 'div'

    return (
        <Row
            onClick={hasData ? onClick : undefined}
            className={`flex items-center gap-3 w-full ${INSET} py-3.5 text-left transition-all
                ${hasData
                    ? 'active:scale-95 hover:bg-themeblue2/5 cursor-pointer'
                    : ''
                }`}
        >
            <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium truncate ${hasData ? 'text-primary' : 'text-tertiary'}`}>
                    {task.title}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-[9pt] text-tertiary font-mono">
                        {task.taskId}
                    </p>
                    {isAssigned && assignment.dueDate && (
                        <span className={`text-[9pt] font-medium ${isOverdue ? 'text-themeredred' : 'text-themeblue2'}`}>
                            {isOverdue ? 'Overdue' : 'Due'}: {formatDueDate(assignment.dueDate)}
                        </span>
                    )}
                </div>
                {!hasData && (
                    <p className="text-[9pt] text-tertiary flex items-center gap-1 mt-0.5">
                        <Lock size={9} /> Coming soon
                    </p>
                )}
            </div>
            <div className="shrink-0 ml-2 flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded text-[9pt] font-semibold bg-tertiary/10 text-tertiary">
                    {badge}
                </span>
                {completed ? (
                    <Check size={16} className="text-themegreen" />
                ) : isAssigned ? (
                    <div className={`w-2 h-2 rounded-full ${isOverdue ? 'bg-themeredred' : 'bg-themeblue2'}`} />
                ) : viewed ? (
                    <div className="w-2 h-2 rounded-full bg-themeyellow" />
                ) : hasData ? (
                    <ChevronRight size={16} className="text-tertiary shrink-0" />
                ) : null}
            </div>
        </Row>
    )
}

function TrainingList({
    onSelectTask,
}: {
    onSelectTask: (task: subjectAreaArrayOptions) => void
}) {
    const { isTaskCompleted, isTaskViewed, getAssignment, getPendingAssignments } = useTrainingCompletions()
    const { medics } = useClinicMedics()

    const handleTaskClick = useCallback((task: StpTaskRow) => {
        onSelectTask(task.option)
    }, [onSelectTask])

    const pendingAssignments = useMemo(() => getPendingAssignments(), [getPendingAssignments])

    const resolveName = useCallback((id: string | null): string => {
        if (!id) return 'Unknown'
        const medic = medics.find(m => m.id === id)
        if (!medic) return 'Supervisor'
        return `${medic.rank ? medic.rank + ' ' : ''}${medic.lastName ?? 'Unknown'}`
    }, [medics])

    const allByCategory = useMemo(() => buildStpTasksByCategory(), [])

    return (
        <>
        {pendingAssignments.length > 0 && (
            <AssignmentsSection
                assignments={pendingAssignments}
                onSelectTask={onSelectTask}
                resolveName={resolveName}
            />
        )}
        <div className="py-4 space-y-5">
            <p className={`${INSET} text-[10pt] text-tertiary`}>
                Select a task to begin studying.
            </p>

            {Array.from(allByCategory).map(([categoryName, tasks]) => (
                    <div key={categoryName}>
                        <div className={INSET}>
                            <SectionHeader trailing={<span className="text-[9pt] text-tertiary">{tasks.length}</span>}>
                                {categoryName}
                            </SectionHeader>
                        </div>
                        <div>
                            {tasks.map((task, idx) => (
                                <div key={task.taskId} className={idx > 0 ? 'border-t border-tertiary/8' : ''}>
                                    <TaskRow
                                        task={task}
                                        onClick={() => handleTaskClick(task)}
                                        isTaskCompleted={isTaskCompleted}
                                        isTaskViewed={isTaskViewed}
                                        assignment={getAssignment(task.taskId)}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
        </div>
        </>
    )
}

function formatReadDate(iso: string): string {
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    })
}

function TaskDetail({
    taskData,
    taskNumber,
    onHeaderActions,
}: {
    taskData: TaskTrainingData
    taskNumber: string
    onHeaderActions?: (node: ReactNode | null) => void
}) {
    const { markTaskViewed, markTaskCompleted, getLastRead, getAssignment } = useTrainingCompletions()
    const isDevRole = useAuthStore(s => s.isDevRole)
    const [confirmRelog, setConfirmRelog] = useState(false)
    const lastRead = getLastRead(taskNumber)
    const completed = !!lastRead
    const assignment = getAssignment(taskNumber)
    const isAssigned = assignment && !assignment.completedAt
    const isOverdue = isAssigned && assignment.dueDate && new Date(assignment.dueDate) < new Date()

    const { vaultUpdate } = useCalendarWrite()
    const calendarEvents = useCalendarStore(s => s.events)
    const updateCalendarEvent = useCalendarStore(s => s.updateEvent)

    const formatDueDate = (iso: string) => {
        const d = new Date(iso + 'T00:00:00')
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    }

    const updateCalendarOnCompletion = useCallback(() => {
        if (!isAssigned || !assignment.calendarOriginId) return
        const calEvent = calendarEvents.find(e => e.originId === assignment.calendarOriginId)
        if (!calEvent) return

        const updatedEvent = { ...calEvent, status: 'completed' as const, updated_at: new Date().toISOString() }
        updateCalendarEvent(calEvent.id, { status: 'completed', updated_at: updatedEvent.updated_at })
        vaultUpdate(updatedEvent)
    }, [isAssigned, assignment, calendarEvents, updateCalendarEvent, vaultUpdate])

    useEffect(() => {
        markTaskViewed(taskNumber)
    }, [taskNumber, markTaskViewed])

    const handleLog = useCallback(() => {
        markTaskCompleted(taskNumber)
        updateCalendarOnCompletion()
        setConfirmRelog(false)
    }, [taskNumber, markTaskCompleted, updateCalendarOnCompletion])

    const handleFab = useCallback(() => {
        if (completed) setConfirmRelog(true)
        else handleLog()
    }, [completed, handleLog])

    const headerActions = useMemo(() => (
        <PillButton
            icon={completed ? RotateCcw : Check}
            iconSize={18}
            accent="success"
            onClick={handleFab}
            label={completed ? 'Log another read' : 'Log completion'}
        />
    ), [completed, handleFab])

    useEffect(() => {
        onHeaderActions?.(headerActions)
        return () => onHeaderActions?.(null)
    }, [headerActions, onHeaderActions])

    return (
        <div className={`${INSET} pt-3 pb-12 md:py-5`}>
            <div className="mb-4">
                <p className="text-[9pt] text-tertiary font-mono">{taskData.taskNumber}</p>
                <h3 className="text-lg font-semibold text-primary">{taskData.title}</h3>
                {lastRead && (
                    <span className="inline-flex items-center gap-1 text-[9pt] text-themegreen mt-1">
                        <Check size={12} /> Last read {formatReadDate(lastRead.completedAt ?? lastRead.updatedAt)}
                    </span>
                )}
            </div>

            {isAssigned && assignment.dueDate && (
                <ErrorDisplay
                    type={isOverdue ? 'error' : 'info'}
                    icon={CalendarDays}
                    className="mb-4"
                    message={
                        <div className="flex items-center gap-2">
                            <span className="shrink-0">
                                {isOverdue ? 'Overdue' : 'Due'}: {formatDueDate(assignment.dueDate)}
                            </span>
                            {assignment.supervisorNotes && (
                                <span className="text-[10pt] font-normal text-tertiary ml-auto truncate max-w-[50%]">
                                    {assignment.supervisorNotes}
                                </span>
                            )}
                        </div>
                    }
                />
            )}

            <div className="mb-5">
                <SectionHeader>Conditions</SectionHeader>
                <p className="text-sm text-primary leading-relaxed">{taskData.conditions}</p>
            </div>

            <div className="mb-5">
                <SectionHeader>Standards</SectionHeader>
                <p className="text-sm text-primary leading-relaxed">{taskData.standards}</p>
            </div>

            {taskData.audioAids && taskData.audioAids.length > 0 && (
                <AudioAidPlayer audioAids={taskData.audioAids} />
            )}

            {isDevRole && taskData.imageAids && taskData.imageAids.length > 0 && (
                <ImageAidGallery imageAids={taskData.imageAids} />
            )}

            <div className="mb-5">
                <SectionHeader>Performance Steps</SectionHeader>
                <div className="divide-y divide-tertiary/8">
                    {taskData.performanceSteps.map((step, i) => (
                        <PerformanceStepItem key={i} step={step} />
                    ))}
                </div>
            </div>

            <ConfirmDialog
                visible={confirmRelog}
                title="Log another read?"
                subtitle={`This records a new read of ${taskData.taskNumber} today. The earlier one stays on file — only a supervisor can remove a record.`}
                confirmLabel="Log read"
                variant="primary"
                onConfirm={handleLog}
                onCancel={() => setConfirmRelog(false)}
            />
        </div>
    )
}

export type StpTaskScreen = 'training' | 'training-detail'

interface StpTaskPanelProps {
    view: StpTaskScreen
    selectedTask: subjectAreaArrayOptions | null
    onSelectTask: (task: subjectAreaArrayOptions) => void
    onHeaderActions?: (node: ReactNode | null) => void
}

export function StpTaskPanel({
    view,
    selectedTask,
    onSelectTask,
    onHeaderActions,
}: StpTaskPanelProps) {
    if (view === 'training-detail' && selectedTask) {
        const taskData = getTaskData(selectedTask.icon)
        if (taskData) {
            return <TaskDetail taskData={taskData} taskNumber={selectedTask.icon} onHeaderActions={onHeaderActions} />
        }
    }

    return <TrainingList onSelectTask={onSelectTask} />
}
