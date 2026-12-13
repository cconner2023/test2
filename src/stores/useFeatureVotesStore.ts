
import { create } from 'zustand'
import {
  fetchActiveCycle,
  fetchCandidates,
  fetchUserVote,
  fetchTally,
  fetchSuggestions,
  submitVote as serviceSubmitVote,
  submitSuggestion as serviceSubmitSuggestion,
  type FeatureVoteCycle,
  type FeatureVoteCandidate,
  type FeatureVote,
  type FeatureVoteSuggestion,
  type VoteTally,
} from '../lib/featureVotingService'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('FeatureVotesStore')

const DISMISS_PROMPT_KEY_PREFIX = 'featureVote.promptDismissed'
const OTHER_VOTE_KEY_PREFIX = 'featureVote.otherVote'

const HYDRATE_TTL_MS = 60_000
let hydrateInflight: Promise<void> | null = null
let lastHydrate: { userId: string; at: number } | null = null

export const OTHER_CANDIDATE_ID = '__other__'

interface FeatureVotesState {
  activeCycle: FeatureVoteCycle | null
  candidates: FeatureVoteCandidate[]
  userVote: FeatureVote | null
  tally: VoteTally
  mySuggestions: FeatureVoteSuggestion[]
  allSuggestions: FeatureVoteSuggestion[]
  loading: boolean
  error: string | null
  promptDismissedThisCycle: boolean
}

interface FeatureVotesActions {
  hydrate: (userId: string) => Promise<void>
  refreshTally: () => Promise<void>
  refreshMySuggestions: (userId: string) => Promise<void>
  refreshAllSuggestions: () => Promise<void>
  submitVote: (candidateId: string, userId: string) => Promise<{ success: boolean; error?: string }>
  submitSuggestion: (params: { userId: string; title: string; description?: string }) => Promise<{ success: boolean; error?: string }>
  dismissPromptForCycle: (cycleId: string) => void
  loadPromptDismissedForCycle: (cycleId: string) => void
  markFeedbackEngagement: (userId: string) => void
  reset: () => void
}

const initialState: FeatureVotesState = {
  activeCycle: null,
  candidates: [],
  userVote: null,
  tally: {},
  mySuggestions: [],
  allSuggestions: [],
  loading: false,
  error: null,
  promptDismissedThisCycle: false,
}

export const useFeatureVotesStore = create<FeatureVotesState & FeatureVotesActions>()((set, get) => ({
  ...initialState,

  hydrate: async (userId) => {
    if (hydrateInflight) return hydrateInflight
    if (lastHydrate && lastHydrate.userId === userId && Date.now() - lastHydrate.at < HYDRATE_TTL_MS) {
      return
    }
    hydrateInflight = (async () => {
    set({ loading: true, error: null })
    try {
      const cycleResult = await fetchActiveCycle()
      if (!cycleResult.ok) {
        set({ loading: false, error: cycleResult.error })
        return
      }
      lastHydrate = { userId, at: Date.now() }
      const cycle = cycleResult.data
      if (!cycle) {
        set({ activeCycle: null, candidates: [], userVote: null, tally: {}, mySuggestions: [], loading: false })
        return
      }

      const [candRes, voteRes, mySuggRes] = await Promise.all([
        fetchCandidates(cycle.id),
        fetchUserVote(cycle.id, userId),
        fetchSuggestions({ userId }),
      ])

      const candidates = candRes.ok ? candRes.data : []
      let userVote = voteRes.ok ? voteRes.data : null
      const mySuggestions = mySuggRes.ok ? mySuggRes.data : []

      if (!userVote) {
        try {
          const stored = localStorage.getItem(`${OTHER_VOTE_KEY_PREFIX}.${cycle.id}`)
          if (stored === '1') {
            const now = new Date().toISOString()
            userVote = {
              id: `__other_local_${cycle.id}`,
              cycleId: cycle.id,
              candidateId: OTHER_CANDIDATE_ID,
              userId,
              createdAt: now,
              updatedAt: now,
            }
          }
        } catch { }
      }

      let tally: VoteTally = {}
      if (userVote) {
        const tallyRes = await fetchTally(cycle.id)
        if (tallyRes.ok) tally = tallyRes.data
      }

      set({
        activeCycle: cycle,
        candidates,
        userVote,
        tally,
        mySuggestions,
        loading: false,
      })

      get().loadPromptDismissedForCycle(cycle.id)
    } catch (e) {
      logger.warn('hydrate failed', e)
      lastHydrate = null
      set({ loading: false, error: e instanceof Error ? e.message : String(e) })
    }
    })()
    try {
      await hydrateInflight
    } finally {
      hydrateInflight = null
    }
  },

  refreshTally: async () => {
    const cycle = get().activeCycle
    if (!cycle) return
    const result = await fetchTally(cycle.id)
    if (result.ok) set({ tally: result.data })
  },

  refreshMySuggestions: async (userId) => {
    const result = await fetchSuggestions({ userId })
    if (result.ok) set({ mySuggestions: result.data })
  },

  refreshAllSuggestions: async () => {
    const result = await fetchSuggestions()
    if (result.ok) set({ allSuggestions: result.data })
  },

  submitVote: async (candidateId, userId) => {
    const cycle = get().activeCycle
    if (!cycle) return { success: false, error: 'No active voting cycle' }

    const result = await serviceSubmitVote({ cycleId: cycle.id, candidateId, userId })
    if (!result.success) return { success: false, error: result.error }

    set({ userVote: result.vote })
    await get().refreshTally()
    return { success: true }
  },

  submitSuggestion: async ({ userId, title, description }) => {
    const cycle = get().activeCycle
    const result = await serviceSubmitSuggestion({
      userId,
      title,
      description,
      cycleId: cycle?.id ?? null,
    })
    if (!result.success) return { success: false, error: result.error }

    set((s) => ({ mySuggestions: [result.suggestion, ...s.mySuggestions] }))
    return { success: true }
  },

  dismissPromptForCycle: (cycleId) => {
    try {
      sessionStorage.setItem(`${DISMISS_PROMPT_KEY_PREFIX}.${cycleId}`, '1')
    } catch { }
    set({ promptDismissedThisCycle: true })
  },

  loadPromptDismissedForCycle: (cycleId) => {
    try {
      const dismissed = sessionStorage.getItem(`${DISMISS_PROMPT_KEY_PREFIX}.${cycleId}`) === '1'
      set({ promptDismissedThisCycle: dismissed })
    } catch {
      set({ promptDismissedThisCycle: false })
    }
  },

  markFeedbackEngagement: (userId) => {
    const cycle = get().activeCycle
    if (!cycle) return
    const now = new Date().toISOString()
    const syntheticVote: FeatureVote = {
      id: `__other_local_${cycle.id}`,
      cycleId: cycle.id,
      candidateId: OTHER_CANDIDATE_ID,
      userId,
      createdAt: now,
      updatedAt: now,
    }
    try {
      localStorage.setItem(`${OTHER_VOTE_KEY_PREFIX}.${cycle.id}`, '1')
      sessionStorage.setItem(`${DISMISS_PROMPT_KEY_PREFIX}.${cycle.id}`, '1')
    } catch { }
    set({ userVote: syntheticVote, promptDismissedThisCycle: true })
    void get().refreshTally()
  },

  reset: () => {
    lastHydrate = null
    hydrateInflight = null
    set(initialState)
  },
}))

const hasEngagedWithActiveCycle = (s: FeatureVotesState) => {
  if (!s.activeCycle) return false
  if (s.userVote) return true
  return s.mySuggestions.some((sg) => sg.cycleId === s.activeCycle!.id)
}

export const selectHasUnvotedActiveCycle = (s: FeatureVotesState) =>
  !!s.activeCycle && !hasEngagedWithActiveCycle(s)

export const selectShouldShowPrompt = (s: FeatureVotesState) =>
  !!s.activeCycle && !hasEngagedWithActiveCycle(s) && !s.promptDismissedThisCycle
