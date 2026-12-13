import { catData } from '../Data/CatData'
import type { subCatDataTypes } from '../Types/CatTypes'
import { Algorithm } from '../Data/Algorithms'
import type { AlgorithmOptions } from '../Types/AlgorithmTypes'
import { getAlgorithmStpTaskNumbers } from './algorithmStp'
import { getTaskData, isTaskTestable, type TaskTrainingData, type PerformanceStep } from '../Data/TrainingData'
import { ictlTaskAsTrainingData } from './ictlEvaluation'

export type AlgoSynthDim = 'redflags' | 'ddx' | 'run'
export const ALGO_SYNTH_DIMS: readonly AlgoSynthDim[] = ['run']

const ALGO_KEY_PREFIX = 'algo:'

const DIM_LABEL: Record<AlgoSynthDim, string> = {
  redflags: 'Red flags',
  ddx: 'Differentials',
  run: 'Algorithm run',
}
export function algoDimLabel(dim: AlgoSynthDim): string {
  return DIM_LABEL[dim]
}

export function algoDimKey(algorithmId: string, dim: AlgoSynthDim): string {
  return `${ALGO_KEY_PREFIX}${algorithmId}:${dim}`
}

export function isAlgoDimKey(key: string): boolean {
  return key.startsWith(ALGO_KEY_PREFIX)
}

export function parseAlgoDimKey(key: string): { algorithmId: string; dim: AlgoSynthDim } | null {
  if (!isAlgoDimKey(key)) return null
  const rest = key.slice(ALGO_KEY_PREFIX.length)
  const lastColon = rest.lastIndexOf(':')
  if (lastColon < 0) return null
  const algorithmId = rest.slice(0, lastColon)
  const dim = rest.slice(lastColon + 1) as AlgoSynthDim
  if (!algorithmId || !ALGO_SYNTH_DIMS.includes(dim)) return null
  return { algorithmId, dim }
}

const RUN_RUBRIC: readonly string[] = [
  'Gathers the correct branch data at each decision point',
  'Follows the doctrinal path to the correct disposition',
  'Recognizes and escalates red-flag findings appropriately',
]

function findAlgorithm(algorithmId: string): subCatDataTypes | undefined {
  for (const category of catData) {
    const found = category.contents.find((c) => c.icon === algorithmId)
    if (found) return found
  }
  return undefined
}

function findAlgorithmTree(algorithmId: string): AlgorithmOptions[] | undefined {
  return Algorithm.find((a) => a.id === algorithmId)?.options
}

function buildRunWalkSteps(algorithmId: string): PerformanceStep[] {
  const cards = findAlgorithmTree(algorithmId)
  if (!cards || cards.length === 0) return []

  const steps: PerformanceStep[] = []
  const push = (text: string, extra?: Partial<PerformanceStep>) => {
    const clean = text.trim()
    if (!clean) return
    steps.push({ number: String(steps.length + 1), text: clean, ...extra })
  }

  for (const card of cards) {
    const items = (card.questionOptions ?? [])
      .map((q) => (q.text ?? '').trim())
      .filter(Boolean)

    if (card.type === 'rf') {
      if (items.length > 0) items.forEach((it) => push(`Recognizes red flag — ${it}`))
      else push(`Recognizes red flags — ${card.text}`)
    } else if (card.type === 'action') {
      if (items.length > 0) items.forEach((it) => push(`Performs — ${it}`))
      else push(`Performs — ${card.text}`)
    } else {
      push(card.text, items.length > 0 ? { note: `Assesses: ${items.join('; ')}` } : undefined)
    }
  }
  return steps
}

function dimTexts(algo: subCatDataTypes, dim: 'redflags' | 'ddx'): string[] {
  const list = dim === 'redflags' ? algo.redFlags : algo.DDX
  return (list ?? []).map((x) => (x.text ?? '').trim()).filter(Boolean)
}

export function synthesizeAlgoTaskData(algorithmId: string, dim: AlgoSynthDim): TaskTrainingData | undefined {
  const algo = findAlgorithm(algorithmId)
  if (!algo) return undefined

  let performanceSteps: PerformanceStep[]
  if (dim === 'run') {
    const walk = buildRunWalkSteps(algorithmId)
    performanceSteps = walk.length > 0
      ? walk
      : RUN_RUBRIC.map((t, i) => ({ number: String(i + 1), text: t }))
  } else {
    const texts = dimTexts(algo, dim)
    if (texts.length === 0) return undefined
    const stem = dim === 'redflags' ? 'Recognizes red flag — ' : 'Considers differential — '
    performanceSteps = texts.map((t, i) => ({ number: String(i + 1), text: `${stem}${t}` }))
  }
  const name = (algo.text ?? algorithmId).trim() || algorithmId
  return {
    taskNumber: algoDimKey(algorithmId, dim),
    title: `${name} — ${DIM_LABEL[dim]}`,
    conditions: `Evaluating the ${DIM_LABEL[dim].toLowerCase()} competency for algorithm ${algorithmId}.`,
    standards: dim === 'run'
      ? 'Medic executes the decision tree to the correct disposition without supervisor prompting.'
      : `Medic correctly identifies each ${dim === 'redflags' ? 'red flag' : 'differential'} for this presentation.`,
    performanceSteps,
    gradedSteps: performanceSteps.map((s) => s.number),
  }
}

export function getEvaluableTaskData(trainingItemId: string): TaskTrainingData | undefined {
  const parsed = parseAlgoDimKey(trainingItemId)
  if (parsed) return synthesizeAlgoTaskData(parsed.algorithmId, parsed.dim)
  return ictlTaskAsTrainingData(trainingItemId) ?? getTaskData(trainingItemId)
}

export function isEvaluableTaskId(trainingItemId: string): boolean {
  return (getEvaluableTaskData(trainingItemId)?.gradedSteps?.length ?? 0) > 0
}

export interface AlgorithmEvalUnit {
  trainingItemId: string
  title: string
  kind: 'stp' | AlgoSynthDim
}

export function listAlgorithmEvalUnits(algorithmId: string): AlgorithmEvalUnit[] {
  const units: AlgorithmEvalUnit[] = []
  for (const dim of ALGO_SYNTH_DIMS) {
    const data = synthesizeAlgoTaskData(algorithmId, dim)
    if (data) units.push({ trainingItemId: data.taskNumber, title: data.title, kind: dim })
  }
  for (const taskNumber of getAlgorithmStpTaskNumbers(algorithmId)) {
    if (!isTaskTestable(taskNumber)) continue
    const title = getTaskData(taskNumber)?.title ?? taskNumber
    units.push({ trainingItemId: taskNumber, title, kind: 'stp' })
  }
  return units
}
