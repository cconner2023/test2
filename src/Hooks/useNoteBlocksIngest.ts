
import { useCallback } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { useUserProfile } from './useUserProfile'
import { useEditableClinicContent } from './useEditableClinicContent'
import { getClinicNoteContent, updateClinicNoteContent, type ClinicNoteContent } from '../lib/supervisorService'
import type { NoteBlocksBundle } from '../lib/objectBundle'
import type { TextExpander, PlanOrderSet, PlanOrderTags } from '../Data/User'
import { PLAN_ORDER_CATEGORIES } from '../Data/User'

export type IngestScope = 'personal' | 'clinic'

export interface IngestCounts {
  templates: number
  orderSets: number
  tags: number
}

export interface IngestResult {
  added: IngestCounts
  skipped: IngestCounts
}

const EMPTY_TAGS: PlanOrderTags = { referral: [], meds: [], radiology: [], lab: [], followUp: [] }

function mergeExpanders(existing: TextExpander[], incoming: TextExpander[]): { next: TextExpander[]; added: number; skipped: number } {
  const seen = new Set(existing.map(e => e.abbr.trim().toLowerCase()))
  const additions: TextExpander[] = []
  let skipped = 0
  for (const e of incoming) {
    const key = e.abbr.trim().toLowerCase()
    if (!key) { skipped++; continue }
    if (seen.has(key)) { skipped++; continue }
    seen.add(key)
    additions.push(e)
  }
  return { next: [...existing, ...additions], added: additions.length, skipped }
}

function mergeOrderSets(existing: PlanOrderSet[], incoming: PlanOrderSet[]): { next: PlanOrderSet[]; added: number; skipped: number } {
  const seen = new Set(existing.map(s => s.name.trim().toLowerCase()))
  const additions: PlanOrderSet[] = []
  let skipped = 0
  for (const s of incoming) {
    const key = s.name.trim().toLowerCase()
    if (!key) { skipped++; continue }
    if (seen.has(key)) { skipped++; continue }
    seen.add(key)
    additions.push({ ...s, id: crypto.randomUUID() })
  }
  return { next: [...existing, ...additions], added: additions.length, skipped }
}

function mergeStringList(existing: string[], incoming: string[]): { next: string[]; added: number; skipped: number } {
  const seen = new Set(existing.map(t => t.trim().toLowerCase()))
  const additions: string[] = []
  let skipped = 0
  for (const t of incoming) {
    const key = t.trim().toLowerCase()
    if (!key) { skipped++; continue }
    if (seen.has(key)) { skipped++; continue }
    seen.add(key)
    additions.push(t)
  }
  return { next: [...existing, ...additions], added: additions.length, skipped }
}

function mergeOrderTags(existing: PlanOrderTags, incoming: PlanOrderTags): { next: PlanOrderTags; added: number; skipped: number } {
  const next: PlanOrderTags = { ...EMPTY_TAGS }
  let added = 0
  let skipped = 0
  for (const cat of PLAN_ORDER_CATEGORIES) {
    const m = mergeStringList(existing[cat] ?? [], incoming[cat] ?? [])
    next[cat] = m.next
    added += m.added
    skipped += m.skipped
  }
  return { next, added, skipped }
}

function mergeClinicContent(c: Pick<ClinicNoteContent, 'textExpanders' | 'planOrderSets' | 'planOrderTags' | 'planInstructionTags'>, bundle: NoteBlocksBundle) {
  const exp = mergeExpanders(c.textExpanders ?? [], bundle.textExpanders ?? [])
  const sets = mergeOrderSets(c.planOrderSets ?? [], bundle.planOrderSets ?? [])
  const tags = mergeOrderTags(c.planOrderTags ?? EMPTY_TAGS, bundle.planOrderTags ?? EMPTY_TAGS)
  const instr = mergeStringList(c.planInstructionTags ?? [], bundle.planInstructionTags ?? [])
  const patch: Partial<ClinicNoteContent> = {}
  if (exp.added) patch.textExpanders = exp.next
  if (sets.added) patch.planOrderSets = sets.next
  if (tags.added) patch.planOrderTags = tags.next
  if (instr.added) patch.planInstructionTags = instr.next
  const result: IngestResult = {
    added: { templates: exp.added, orderSets: sets.added, tags: tags.added + instr.added },
    skipped: { templates: exp.skipped, orderSets: sets.skipped, tags: tags.skipped + instr.skipped },
  }
  return { patch, result }
}

export type IngestTarget = 'personal' | { clinicId: string }

export function useNoteBlocksIngest() {
  const { profile, updateProfile, syncProfileField } = useUserProfile()
  const homeClinicId = useAuthStore(s => s.clinicId)
  const isSupervisorRole = useAuthStore(s => s.isSupervisorRole)

  const clinicTextExpanders = useAuthStore(s => s.clinicTextExpanders)
  const clinicPlanOrderSets = useAuthStore(s => s.clinicPlanOrderSets)
  const clinicPlanOrderTags = useAuthStore(s => s.clinicPlanOrderTags)
  const clinicPlanInstructionTags = useAuthStore(s => s.clinicPlanInstructionTags)
  const { update: updateClinic } = useEditableClinicContent(homeClinicId)

  const canIngestToClinic = !!homeClinicId && !!isSupervisorRole

  const ingest = useCallback((bundle: NoteBlocksBundle, scope: IngestScope): IngestResult => {
    const zero: IngestResult = { added: { templates: 0, orderSets: 0, tags: 0 }, skipped: { templates: 0, orderSets: 0, tags: 0 } }

    if (scope === 'clinic') {
      if (!canIngestToClinic) return zero
      const { patch, result } = mergeClinicContent({
        textExpanders: clinicTextExpanders ?? [],
        planOrderSets: clinicPlanOrderSets ?? [],
        planOrderTags: clinicPlanOrderTags ?? null,
        planInstructionTags: clinicPlanInstructionTags ?? [],
      }, bundle)
      if (Object.keys(patch).length) updateClinic(patch)
      return result
    }

    const exp = mergeExpanders(profile.textExpanders ?? [], bundle.textExpanders ?? [])
    const droppedTags = PLAN_ORDER_CATEGORIES.reduce(
      (n, cat) => n + (bundle.planOrderTags?.[cat]?.length ?? 0),
      bundle.planInstructionTags?.length ?? 0,
    )
    const droppedSets = bundle.planOrderSets?.length ?? 0

    if (exp.added) {
      updateProfile({ textExpanders: exp.next })
      syncProfileField({ text_expanders: exp.next })
    }

    return {
      added: { templates: exp.added, orderSets: 0, tags: 0 },
      skipped: { templates: exp.skipped, orderSets: droppedSets, tags: droppedTags },
    }
  }, [
    canIngestToClinic, clinicTextExpanders, clinicPlanOrderSets, clinicPlanOrderTags, clinicPlanInstructionTags, updateClinic,
    profile.textExpanders, updateProfile, syncProfileField,
  ])

  const ingestToClinic = useCallback(async (bundle: NoteBlocksBundle, clinicId: string): Promise<IngestResult | null> => {
    if (!isSupervisorRole) return null
    if (clinicId === homeClinicId) return ingest(bundle, 'clinic')
    const res = await getClinicNoteContent(clinicId)
    if (!res.success) return null
    const { patch, result } = mergeClinicContent(res, bundle)
    if (Object.keys(patch).length) {
      const w = await updateClinicNoteContent(clinicId, patch)
      if (!w.success) return null
    }
    return result
  }, [isSupervisorRole, homeClinicId, ingest])

  return { ingest, ingestToClinic, canIngestToClinic }
}

export function summarizeIngest(r: IngestResult): string {
  const a = r.added.templates + r.added.orderSets + r.added.tags
  const s = r.skipped.templates + r.skipped.orderSets + r.skipped.tags
  if (a === 0 && s === 0) return 'Nothing to add'
  const addedPart = a === 0 ? 'Added nothing new' : `Added ${a}`
  return s > 0 ? `${addedPart} · skipped ${s} duplicate${s === 1 ? '' : 's'}` : addedPart
}
