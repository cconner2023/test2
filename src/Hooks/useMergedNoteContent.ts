import { useMemo } from 'react';
import type { TextExpander, PlanOrderTags, PlanOrderSet, PlanOrderCategory } from '../Data/User';
import type { ClinicNoteContent } from '../lib/supervisorService';
import { useUserProfile } from './useUserProfile';
import { useAuthStore } from '../stores/useAuthStore';
import { useTemplateSubscription } from './useTemplateSubscription';
import { useLoanClinicContent } from './useLoanClinicContent';

const CATEGORIES: PlanOrderCategory[] = ['meds', 'lab', 'radiology', 'referral', 'followUp'];

/** Provenance fields attached to merged blocks so pickers can label collisions.
 *  Optional, so a Merged* value is still assignable wherever the base type is expected. */
export interface SourceTag {
    /** Clinic this block came from; null when it's the user's personal block. */
    sourceClinicName?: string | null;
    /** True when another subscribed source also defines this identity (abbr / name). */
    sourceCollides?: boolean;
}
export type MergedTextExpander = TextExpander & SourceTag;
export type MergedPlanOrderSet = PlanOrderSet & SourceTag;

/** Lowercased, trimmed identity — matches the ingest dedup keys (useNoteBlocksIngest). */
const norm = (s: string) => s.trim().toLowerCase();

/**
 * Merge personal note content with the user's SUBSCRIBED clinics (home + any loan
 * clinics they opted into — see useTemplateSubscription). Precedence is
 * personal → home → loans.
 *
 * KEEP-BOTH on collision: when two subscribed sources define the same abbr / order-set
 * name with DIFFERENT content, both are kept (precedence-ordered) and tagged
 * sourceCollides so a picker can disambiguate them by clinic. Byte-identical
 * duplicates across sources are collapsed to one. Tags collapse case-insensitively
 * (a tag is a literal insert string, so provenance is meaningless there).
 */
export function useMergedNoteContent() {
    const { profile } = useUserProfile();

    // Home-clinic content lives in the auth store; only merged when home is subscribed.
    const homeClinicId = useAuthStore(s => s.clinicId);
    const homeClinicName = useAuthStore(s => s.profile.clinicName) ?? profile?.clinicName ?? null;
    const clinicTextExpanders = useAuthStore(s => s.clinicTextExpanders);
    const clinicPlanOrderTags = useAuthStore(s => s.clinicPlanOrderTags);
    const clinicPlanInstructionTags = useAuthStore(s => s.clinicPlanInstructionTags);
    const clinicPlanOrderSets = useAuthStore(s => s.clinicPlanOrderSets);

    const { subscribedClinicIds } = useTemplateSubscription();
    const homeSubscribed = !!homeClinicId && subscribedClinicIds.includes(homeClinicId);
    const subscribedLoanIds = useMemo(
        () => subscribedClinicIds.filter(id => id !== homeClinicId),
        [subscribedClinicIds, homeClinicId],
    );
    const loanContents = useLoanClinicContent(subscribedLoanIds);

    // Ordered sources: personal first (highest precedence), then home, then loans.
    const sources = useMemo<{ name: string | null; content: Partial<ClinicNoteContent> }[]>(() => {
        const list: { name: string | null; content: Partial<ClinicNoteContent> }[] = [
            {
                name: null,
                content: {
                    textExpanders: profile?.textExpanders ?? [],
                },
            },
        ];
        if (homeSubscribed) {
            list.push({
                name: homeClinicName,
                content: {
                    textExpanders: clinicTextExpanders ?? [],
                    planOrderSets: clinicPlanOrderSets ?? [],
                    planOrderTags: clinicPlanOrderTags ?? null,
                    planInstructionTags: clinicPlanInstructionTags ?? [],
                },
            });
        }
        for (const c of loanContents) {
            list.push({ name: c.clinicName ?? null, content: c });
        }
        return list;
    }, [
        profile?.textExpanders,
        homeSubscribed, homeClinicName,
        clinicTextExpanders, clinicPlanOrderSets, clinicPlanOrderTags, clinicPlanInstructionTags,
        loanContents,
    ]);

    const expanders = useMemo<MergedTextExpander[]>(
        () => mergeSourced(
            sources, s => s.content.textExpanders ?? [],
            e => norm(e.abbr),
            e => `${e.expansion}\u0000${JSON.stringify(e.template ?? null)}`,
        ),
        [sources],
    );
    const orderSets = useMemo<MergedPlanOrderSet[]>(
        () => mergeSourced(
            sources, s => s.content.planOrderSets ?? [],
            s => norm(s.name),
            s => JSON.stringify(s.presets ?? {}),
        ),
        [sources],
    );

    const orderTags = useMemo<PlanOrderTags>(() => {
        const merged = {} as PlanOrderTags;
        for (const cat of CATEGORIES) {
            merged[cat] = mergeTagList(sources.flatMap(s => s.content.planOrderTags?.[cat] ?? []));
        }
        return merged;
    }, [sources]);

    const instructionTags = useMemo<string[]>(
        () => mergeTagList(sources.flatMap(s => s.content.planInstructionTags ?? [])),
        [sources],
    );

    return { expanders, orderSets, orderTags, instructionTags };
}

/**
 * Merge items across precedence-ordered sources: drop byte-identical duplicates,
 * keep different-content collisions on the same key, tag each with its source and
 * whether the key collides.
 */
function mergeSourced<T extends object>(
    sources: { name: string | null; content: Partial<ClinicNoteContent> }[],
    pick: (s: { name: string | null; content: Partial<ClinicNoteContent> }) => T[],
    key: (t: T) => string,
    fingerprint: (t: T) => string,
): Array<T & SourceTag> {
    const kept: { item: T; name: string | null; k: string }[] = [];
    const exact = new Set<string>();
    for (const src of sources) {
        for (const item of pick(src)) {
            const k = key(item);
            if (!k) continue;
            const fp = `${k}\u0000${fingerprint(item)}`;
            if (exact.has(fp)) continue; // truly identical across sources → collapse
            exact.add(fp);
            kept.push({ item, name: src.name, k });
        }
    }
    const count = new Map<string, number>();
    for (const e of kept) count.set(e.k, (count.get(e.k) ?? 0) + 1);
    return kept.map(e => ({ ...e.item, sourceClinicName: e.name, sourceCollides: (count.get(e.k) ?? 0) > 1 }));
}

/** Case-insensitive collapse preserving first-seen original casing. */
function mergeTagList(all: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of all) {
        const k = norm(t);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        out.push(t);
    }
    return out;
}
