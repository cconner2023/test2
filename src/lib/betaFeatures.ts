
import { useAuthStore } from '../stores/useAuthStore'

export const BETA_FEATURES = {
  whisperNet: true,
  algorithmNoteRouting: false,
  teamPresence: false,
  outboundContact: false,
} as const

export type BetaFeature = keyof typeof BETA_FEATURES

export function useBetaFlag(feature: BetaFeature): boolean {
  const isDevRole = useAuthStore((s) => s.isDevRole)
  return BETA_FEATURES[feature] ? isDevRole : true
}

export function useBetaBypass(feature: BetaFeature): boolean {
  const isDevRole = useAuthStore((s) => s.isDevRole)
  return BETA_FEATURES[feature] && isDevRole
}

export function isBetaFlagEnabled(feature: BetaFeature): boolean {
  return BETA_FEATURES[feature]
    ? useAuthStore.getState().isDevRole
    : true
}

export function isBetaBypassEnabled(feature: BetaFeature): boolean {
  return BETA_FEATURES[feature] && useAuthStore.getState().isDevRole
}
