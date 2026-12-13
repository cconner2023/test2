
import type { MessageContent, ReadinessSummaryContent } from './signal/messageContent'
import { getEchelonSummaries, putEchelonSummary } from './offlineDb'
import { invalidate } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('echelonRouting')

export function isReadinessSummary(
  content: MessageContent | undefined | null,
): content is ReadinessSummaryContent {
  return content?.type === 'readiness_summary'
}

export async function routeReadinessSummary(content: ReadinessSummaryContent): Promise<void> {
  const { data } = content
  if (!data?.source_clinic_id) return
  try {
    const [existing] = await getEchelonSummaries([data.source_clinic_id])
    if (existing && existing.computed_at >= data.computed_at) return
    await putEchelonSummary(data)
    invalidate('echelon')
  } catch (e) {
    logger.warn('routeReadinessSummary failed:', e instanceof Error ? e.message : e)
  }
}
