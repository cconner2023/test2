import { kbCategories, kbGroupLabels, type KBCategory, type KBGroup } from '../Data/KnowledgeBaseCategories'
import { getTaskData } from '../Data/TrainingData'
import { getIctlTaskData } from '../Data/ICTLContent'
import { ictl68wSL1 } from '../Data/ICTL'
import { tcccModules } from '../Data/TcccModules'
import { medList, type medListTypes } from '../Data/MedData'
import { tc3MedList } from '../Data/TC3MedData'
import { BURN_CALCULATOR_ENABLED, KB_TC3_MODE } from './featureFlags'
import { buildStpTasksByCategory } from './stpTasks'
import type { subjectAreaArrayOptions } from '../Types/CatTypes'

export type KbIndexKind = 'category' | 'stp' | 'ictl' | 'tccc' | 'medication'

export interface KbIndexEntry {
    key: string
    kind: KbIndexKind
    view: string | null
    targetId: string | null
    label: string
    subtitle: string
    group?: KBGroup
    area?: string
    category?: KBCategory
    task?: subjectAreaArrayOptions
    medication?: medListTypes
}

export const KB_CATEGORY_VIEW: Record<string, string> = {
    medications: 'medications',
    stp: 'training',
    ictl: 'ictl',
    tccc: 'tccc',
    '9-line': 'report-9line',
}

export const KB_GATED_IDS: Record<string, boolean> = {
    burn: BURN_CALCULATOR_ENABLED,
}

export function buildKbIndex(): KbIndexEntry[] {
    const entries: KbIndexEntry[] = []

    for (const cat of kbCategories) {
        if (cat.comingSoon || KB_GATED_IDS[cat.id] === false) continue
        entries.push({
            key: `cat:${cat.id}`,
            kind: 'category',
            view: KB_CATEGORY_VIEW[cat.id] ?? null,
            targetId: null,
            label: cat.label,
            subtitle: `${kbGroupLabels[cat.group]} · ${cat.description}`,
            group: cat.group,
            category: cat,
        })
    }

    for (const [area, tasks] of buildStpTasksByCategory()) {
        for (const t of tasks) {
            if (!getTaskData(t.taskId)) continue
            entries.push({
                key: `stp:${area}:${t.taskId}`,
                kind: 'stp',
                view: 'training-detail',
                targetId: t.taskId,
                label: t.title,
                subtitle: `${t.taskId} · ${area}`,
                area,
                task: t.option,
            })
        }
    }

    for (const level of ictl68wSL1) {
        for (const area of level.subjectArea) {
            for (const task of area.tasks) {
                if (!getIctlTaskData(task.id)) continue
                entries.push({
                    key: `ictl:${area.name}:${task.id}`,
                    kind: 'ictl',
                    view: 'ictl-detail',
                    targetId: task.id,
                    label: task.title,
                    subtitle: task.id,
                    area: area.name,
                })
            }
        }
    }

    for (const m of tcccModules) {
        if (m.pending) continue
        entries.push({
            key: `tccc:${m.key}`,
            kind: 'tccc',
            view: 'tccc-detail',
            targetId: m.key,
            label: m.name,
            subtitle: m.module ?? 'TCCC',
        })
    }

    for (const med of (KB_TC3_MODE ? tc3MedList : medList)) {
        entries.push({
            key: `med:${med.icon}`,
            kind: 'medication',
            view: 'medication-detail',
            targetId: med.icon,
            label: med.icon,
            subtitle: med.text,
            medication: med,
        })
    }

    return entries
}

export function dedupeKbEntries(entries: KbIndexEntry[]): KbIndexEntry[] {
    const seen = new Set<string>()
    const out: KbIndexEntry[] = []
    for (const e of entries) {
        const id = `${e.view ?? ''}:${e.targetId ?? ''}`
        if (seen.has(id)) continue
        seen.add(id)
        out.push(e)
    }
    return out
}

export function matchKbEntry(entry: KbIndexEntry, loweredQuery: string): boolean {
    return entry.label.toLowerCase().includes(loweredQuery)
        || entry.subtitle.toLowerCase().includes(loweredQuery)
}
