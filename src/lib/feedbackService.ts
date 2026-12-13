import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { useAuthStore } from '../stores/useAuthStore'
import { fireNotification } from './notifyDispatcher'
import { fromSupabase, succeed, fail, type ServiceResult } from './result'
import { getErrorMessage } from '../Utilities/errorUtils'
import { deltaRead, revalidateDeltaCache, localStorageBase, type DeltaCacheConfig } from './deltaCache'
import { uploadEncryptedFeedbackImage, deleteFeedbackImages, type FeedbackAttachment } from './feedbackAttachmentService'

const logger = createLogger('FeedbackService')

export interface FeedbackSubmission {
  rating: number | null
  comments?: string | null
  most_useful_feature?: string | null
  desired_feature?: string | null
  needs_improvement?: string | null
  imageBlobs?: Blob[]
}

export interface FeedbackRow {
  id: string
  user_id: string | null
  display_name: string | null
  rating: number | null
  comments: string | null
  most_useful_feature: string | null
  desired_feature: string | null
  needs_improvement: string | null
  attachments: FeedbackAttachment[] | null
  created_at: string
}


interface FeedbackDeltaRow extends FeedbackRow {
  updated_at: string
  archived_at: string | null
}

const FEEDBACK_TTL_MS = 5 * 60 * 1000
const FEEDBACK_KEY = 'feedback:all'
const feedbackBase = localStorageBase<FeedbackRow>('adtmc_feedback_cache_v1', FEEDBACK_TTL_MS)

const feedbackListCfg: DeltaCacheConfig<FeedbackRow, FeedbackDeltaRow> = {
  key: FEEDBACK_KEY,
  loadBase: feedbackBase.loadBase,
  saveBase: feedbackBase.saveBase,
  fetchDelta: async (since) => {
    let q = supabase.from('feedback').select('*').order('updated_at')
    q = since ? q.gt('updated_at', since) : q.is('archived_at', null)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as unknown as FeedbackDeltaRow[]
  },
  toRow: ({ updated_at: _u, archived_at: _a, ...row }) => row as FeedbackRow,
  memTtlMs: 30 * 1000,
}

export async function submitFeedback(
  data: FeedbackSubmission
): Promise<ServiceResult> {
  try {
    let user_id: string | null = null
    let display_name: string | null = null

    const user = useAuthStore.getState().user
    if (user) {
      user_id = user.id
      const profileResult = fromSupabase<{ display_name: string | null }>(
        await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .single()
      )
      display_name = profileResult.ok ? profileResult.data.display_name : null
    }

    let attachments: FeedbackAttachment[] | null = null
    if (user_id && data.imageBlobs?.length) {
      const uploaded: FeedbackAttachment[] = []
      for (const blob of data.imageBlobs) {
        const res = await uploadEncryptedFeedbackImage(user_id, blob)
        if (!res.ok) return fail(res.error)
        uploaded.push(res.data)
      }
      attachments = uploaded
    }

    const { error: insertError } = await supabase.from('feedback').insert({
      user_id,
      display_name,
      rating: data.rating || null,
      comments: data.comments?.trim() || null,
      most_useful_feature: data.most_useful_feature?.trim() || null,
      desired_feature: data.desired_feature?.trim() || null,
      needs_improvement: data.needs_improvement?.trim() || null,
      attachments,
    })

    if (insertError) return fail(insertError.message)

    fireNotification({ type: 'new_feedback' })

    return succeed()
  } catch (error) {
    logger.error('Failed to submit feedback:', error)
    return fail(getErrorMessage(error, 'Failed to submit feedback'))
  }
}

export async function deleteFeedback(
  id: string,
  attachments?: FeedbackAttachment[] | null,
): Promise<ServiceResult> {
  try {
    if (attachments?.length) {
      await deleteFeedbackImages(attachments.map((a) => a.path))
    }
    const { error } = await supabase
      .from('feedback')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
    if (error) return fail(error.message)
    void revalidateDeltaCache(feedbackListCfg)
    return succeed()
  } catch (error) {
    return fail(getErrorMessage(error, 'Failed to delete feedback'))
  }
}

export async function getFeedbackList(): Promise<FeedbackRow[]> {
  try {
    const rows = await deltaRead(feedbackListCfg)
    return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))
  } catch (error) {
    logger.error('Failed to get feedback:', error)
    return []
  }
}
