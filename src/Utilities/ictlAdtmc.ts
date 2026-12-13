
import { listAllAlgorithms } from './algorithmStp'
import { createLogger } from './Logger'

const logger = createLogger('ictlAdtmc')

export const ICTL_ADTMC_CATEGORIES: Readonly<Record<string, readonly string[]>> = {
  '081-68W-0240': ['EAR, NOSE, THROAT', 'EYE'],
  '081-68W-0249': ['MUSCULOSKELETAL'],
  '081-68W-0239': ['GASTROINTESTINAL'],
  '081-68W-0245': ['CARDIORESPIRATORY'],
  '081-68W-1059': ['NEUROPSYCHIATRIC'],
  '081-68W-0165': ['GYNECOLOGICAL'],
  '081-68W-0125': ['DERMATOLOGICAL'],
  '081-000-0003': ['ENVIRONMENTAL'],
}

export interface IctlAdtmcAlgorithm {
  id: string
  name: string
  category: string
  taskNumbers: string[]
}

export function hasAdtmcCriteria(taskNumber: string): boolean {
  return taskNumber in ICTL_ADTMC_CATEGORIES
}

export function ictlAdtmcAlgorithms(taskNumber: string): IctlAdtmcAlgorithm[] {
  const categories = ICTL_ADTMC_CATEGORIES[taskNumber]
  if (!categories) return []
  const wanted = new Set(categories)
  return listAllAlgorithms()
    .filter((a) => wanted.has(a.category))
    .map((a) => ({ id: a.id, name: a.name, category: a.category, taskNumbers: a.taskNumbers }))
}

export function ictlAdtmcCategories(taskNumber: string): string[] {
  return [...(ICTL_ADTMC_CATEGORIES[taskNumber] ?? [])]
}

function assertIctlAdtmcMap(): void {
  const known = new Set(listAllAlgorithms().map((a) => a.category))
  const missing = Object.entries(ICTL_ADTMC_CATEGORIES)
    .flatMap(([task, cats]) => cats.filter((c) => !known.has(c)).map((c) => `${task} -> "${c}"`))
  if (missing.length > 0) {
    logger.error('ICTL_ADTMC_CATEGORIES names categories not in catData:', missing.join(', '))
  }
}

assertIctlAdtmcMap()

