import { useCallback, useState, type ReactNode } from 'react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { StpTaskPanel } from './StpTaskPanel'
import { getTaskData } from '../../Data/TrainingData'
import type { subjectAreaArrayOptions } from '../../Types/CatTypes'

interface TrainingTaskPaneProps {
    taskId: string | null
    onClose: () => void
}

export function TrainingTaskPane({ taskId, onClose }: TrainingTaskPaneProps) {
    const taskData = taskId ? getTaskData(taskId) : undefined
    const task: subjectAreaArrayOptions | null = taskId && taskData
        ? { id: 0, icon: taskId, text: taskData.title, isParent: false, parentId: 0 }
        : null

    const noop = useCallback(() => {}, [])
    const [headerActions, setHeaderActions] = useState<ReactNode>(null)

    return (
        <PaneSurface
            isOpen={!!task}
            onClose={onClose}
            title={taskData?.title ?? ''}
            actions={headerActions ?? undefined}
            width={440}
            maxHeight={90}
            desktopZIndex={70}
        >
            {task && (
                <StpTaskPanel
                    view="training-detail"
                    selectedTask={task}
                    onSelectTask={noop}
                    onHeaderActions={setHeaderActions}
                />
            )}
        </PaneSurface>
    )
}
