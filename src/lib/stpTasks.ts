import { stp68wTraining } from '../Data/TrainingTaskList'
import { getTaskData } from '../Data/TrainingData'
import { categoryOrder } from '../Data/TrainingConstants'
import type { subjectAreaArrayOptions } from '../Types/CatTypes'

export interface TaskRow {
    taskId: string
    title: string
    levelIdx: number
    levelName: string
    areaName: string
}

export interface StpTaskRow extends TaskRow {
    option: subjectAreaArrayOptions
}

/**
 * Flatten all skill levels into a single list grouped by category.
 * De-duplicates by task ID within a category (keeps lowest skill level).
 * Sorted by (1) category order, (2) skill level, (3) title alphabetically.
 */
export function buildStpTasksByCategory(): Map<string, StpTaskRow[]> {
    const seen = new Map<string, Set<string>>()
    const grouped = new Map<string, StpTaskRow[]>()

    for (const cat of categoryOrder) {
        grouped.set(cat, [])
        seen.set(cat, new Set())
    }

    stp68wTraining.forEach((level, levelIdx) => {
        level.subjectArea.forEach((area, areaIdx) => {
            if (!grouped.has(area.name)) {
                grouped.set(area.name, [])
                seen.set(area.name, new Set())
            }
            const seenSet = seen.get(area.name)!
            area.tasks.forEach((task, taskIdx) => {
                if (seenSet.has(task.id)) return
                seenSet.add(task.id)
                grouped.get(area.name)!.push({
                    taskId: task.id,
                    title: task.title,
                    levelIdx,
                    levelName: level.skillLevel,
                    areaName: area.name,
                    option: {
                        id: taskIdx,
                        icon: task.id,
                        text: task.title,
                        isParent: false,
                        parentId: areaIdx,
                    },
                })
            })
        })
    })

    for (const tasks of grouped.values()) {
        tasks.sort((a, b) => a.levelIdx - b.levelIdx || a.title.localeCompare(b.title))
    }

    return grouped
}

export function resolveStpTaskById(taskId: string): subjectAreaArrayOptions | null {
    if (!getTaskData(taskId)) return null
    for (const level of stp68wTraining) {
        for (let areaIdx = 0; areaIdx < level.subjectArea.length; areaIdx++) {
            const area = level.subjectArea[areaIdx]
            const taskIdx = area.tasks.findIndex(t => t.id === taskId)
            if (taskIdx !== -1) {
                const task = area.tasks[taskIdx]
                return {
                    id: taskIdx,
                    icon: task.id,
                    text: task.title,
                    isParent: false,
                    parentId: areaIdx,
                } as subjectAreaArrayOptions
            }
        }
    }
    return null
}
