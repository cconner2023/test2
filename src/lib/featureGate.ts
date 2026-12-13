import { useAuthStore } from '../stores/useAuthStore'


type Stage = 'dev' | 'pilot' | 'released'

const FEATURE_STAGE_MAP = {
  propertyAccountability: 'released',
  trackingBoard: 'released',
  knowledgeBase: 'released',
} satisfies Record<string, Stage>

export type GatedFeature = keyof typeof FEATURE_STAGE_MAP

export const FEATURE_STAGE: Record<GatedFeature, Stage> = FEATURE_STAGE_MAP

export const PILOT_CLUSTERS: Partial<Record<GatedFeature, readonly string[]>> = {
  propertyAccountability: ['ce06896f-0ff8-410e-b7a8-9ad44f97b20f'],
}

const SANDBOX_PROJECT_REF = 'motkbwhbnlqhlaqboclj'

function onDevBackend(): boolean {
  return String(import.meta.env.VITE_SUPABASE_URL ?? '').includes(SANDBOX_PROJECT_REF)
}

export function canSeeFeature(
  feature: GatedFeature,
  opts: { isDevRole: boolean; clinicId: string | null },
): boolean {
  if (onDevBackend()) return true
  const stage = FEATURE_STAGE[feature]
  if (stage === 'released') return true
  if (opts.isDevRole) return true
  if (stage === 'pilot') {
    return !!opts.clinicId && (PILOT_CLUSTERS[feature] ?? []).includes(opts.clinicId)
  }
  return false
}

export function useFeatureGate(feature: GatedFeature): boolean {
  const isDevRole = useAuthStore((s) => s.isDevRole)
  const clinicId = useAuthStore((s) => s.clinicId)
  return canSeeFeature(feature, { isDevRole, clinicId })
}
