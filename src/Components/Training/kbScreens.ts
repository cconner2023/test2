import { GAD7, PHQ2, MACE2, AUDITC } from '../../Data/SpecTesting'
import { getIctlTaskData } from '../../Data/ICTLContent'
import { getTcccModule } from '../../Data/TcccModules'
import { medList, type medListTypes } from '../../Data/MedData'
import { tc3MedList } from '../../Data/TC3MedData'
import { resolveStpTaskById } from '../../lib/stpTasks'
import type { ScreenerConfig } from '../../Types/AlgorithmTypes'
import type { subjectAreaArrayOptions } from '../../Types/CatTypes'

export type KbScreen =
    | { kind: 'stp' }
    | { kind: 'stp-task'; task: subjectAreaArrayOptions }
    | { kind: 'ictl' }
    | { kind: 'ictl-task'; taskId: string }
    | { kind: 'tccc' }
    | { kind: 'tccc-module'; moduleKey: string }
    | { kind: 'medications' }
    | { kind: 'medication'; medication: medListTypes }
    | { kind: 'screener'; screener: ScreenerConfig }
    | { kind: 'burn' }
    | { kind: 'heat-category' }
    | { kind: 'nine-line' }
    | { kind: 'nine-line-export' }

export type KbScreenKind = KbScreen['kind']

export const KB_SCREENERS: Record<string, ScreenerConfig> = {
    gad7: GAD7,
    phq2: PHQ2,
    mace2: MACE2,
    auditc: AUDITC,
}

const KB_SCREEN_PARENT: Partial<Record<KbScreenKind, KbScreenKind>> = {
    'stp-task': 'stp',
    'ictl-task': 'ictl',
    'tccc-module': 'tccc',
    medication: 'medications',
    'nine-line-export': 'nine-line',
}

export function kbScreenPath(screen: KbScreen): KbScreen[] {
    const parent = KB_SCREEN_PARENT[screen.kind]
    return parent ? [{ kind: parent } as KbScreen, screen] : [screen]
}

export function kbScreenKey(screen: KbScreen | null): string {
    if (!screen) return 'home'
    switch (screen.kind) {
        case 'stp-task': return `stp-task:${screen.task.icon}`
        case 'ictl-task': return `ictl-task:${screen.taskId}`
        case 'tccc-module': return `tccc-module:${screen.moduleKey}`
        case 'medication': return `medication:${screen.medication.icon}`
        case 'screener': return `screener:${screen.screener.id}`
        default: return screen.kind
    }
}

export interface KbDeepLinkInput {
    taskId?: string | null
    medication?: medListTypes | null
    screenerId?: string | null
    targetId?: string | null
    tc3Mode?: boolean
}

export interface KbDeepLink {
    screen: KbScreen | null
    calculator?: boolean
}

export function kbDeepLink(view: string | null | undefined, input: KbDeepLinkInput = {}): KbDeepLink {
    const { taskId, medication, screenerId, targetId, tc3Mode } = input

    switch (view) {
        case 'training':
            return { screen: { kind: 'stp' } }
        case 'training-detail': {
            const resolved = taskId ? resolveStpTaskById(taskId) : null
            return { screen: resolved ? { kind: 'stp-task', task: resolved } : { kind: 'stp' } }
        }
        case 'ictl':
            return { screen: { kind: 'ictl' } }
        case 'ictl-task':
        case 'ictl-detail':
            return {
                screen: targetId && getIctlTaskData(targetId)
                    ? { kind: 'ictl-task', taskId: targetId }
                    : { kind: 'ictl' },
            }
        case 'tccc':
            return { screen: { kind: 'tccc' } }
        case 'tccc-detail': {
            const mod = targetId ? getTcccModule(targetId) : null
            return {
                screen: mod && !mod.pending && targetId
                    ? { kind: 'tccc-module', moduleKey: targetId }
                    : { kind: 'tccc' },
            }
        }
        case 'medications':
            return { screen: { kind: 'medications' } }
        case 'medication-detail': {
            const med = medication
                ?? (targetId ? (tc3Mode ? tc3MedList : medList).find(m => m.icon === targetId) : null)
            return { screen: med ? { kind: 'medication', medication: med } : { kind: 'medications' } }
        }
        case 'screener': {
            const screener = screenerId ? KB_SCREENERS[screenerId] : null
            return { screen: screener ? { kind: 'screener', screener } : null }
        }
        case 'burn':
            return { screen: { kind: 'burn' } }
        case 'heat-category':
            return { screen: { kind: 'heat-category' } }
        case 'calculator':
            return { screen: null, calculator: screenerId === 'vital-signs' }
        case 'report-9line':
            return { screen: { kind: 'nine-line' } }
        case 'report-9line-review':
            return { screen: { kind: 'nine-line-export' } }
        default:
            return { screen: null }
    }
}

export function kbCategoryForScreen(screen: KbScreen | null): string | null {
    if (!screen) return null
    switch (screen.kind) {
        case 'stp':
        case 'stp-task': return 'stp'
        case 'ictl':
        case 'ictl-task': return 'ictl'
        case 'tccc':
        case 'tccc-module': return 'tccc'
        case 'medications':
        case 'medication': return 'medications'
        case 'burn': return 'burn'
        case 'heat-category': return 'heat-category'
        case 'nine-line':
        case 'nine-line-export': return '9-line'
        case 'screener': return screen.screener.id.toLowerCase()
        default: return null
    }
}

export function kbScreenForCategory(categoryId: string): KbScreen | 'calculator' | null {
    switch (categoryId) {
        case 'vital-signs': return 'calculator'
        case 'burn': return { kind: 'burn' }
        case 'heat-category': return { kind: 'heat-category' }
        case 'medications': return { kind: 'medications' }
        case 'stp': return { kind: 'stp' }
        case 'ictl': return { kind: 'ictl' }
        case 'tccc': return { kind: 'tccc' }
        case '9-line': return { kind: 'nine-line' }
        default:
            return KB_SCREENERS[categoryId]
                ? { kind: 'screener', screener: KB_SCREENERS[categoryId] }
                : null
    }
}
