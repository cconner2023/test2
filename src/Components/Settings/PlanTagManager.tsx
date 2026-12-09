import { UserPlus, Pill, ScanLine, FlaskConical, CalendarCheck, ClipboardList, Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PlanOrderTags, PlanBlockKey } from '../../Data/User';
import { PLAN_ORDER_CATEGORIES } from '../../Data/User';
import { planTagDisplay } from '@/Utilities/medTag';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { CardGroupBand, PageSectionHeader } from '@/Components/primitives/Section';
import { RowMoreButton } from '@/Components/primitives/ListItemRow';
import { rowRect } from './contentPrimitives';

export const ALL_PLAN_TAG_KEYS: PlanBlockKey[] = [...PLAN_ORDER_CATEGORIES, 'instructions'];

export type PlanTagsByKey = Record<PlanBlockKey, string[]>;

export const filterPlanTags = (
    orderTags: PlanOrderTags, instructionTags: string[], filter: string,
): PlanTagsByKey => {
    const lc = filter.trim().toLowerCase();
    const out = {} as PlanTagsByKey;
    for (const key of ALL_PLAN_TAG_KEYS) {
        const all = key === 'instructions' ? instructionTags : (orderTags[key] ?? []);
        out[key] = lc ? all.filter(t => t.toLowerCase().includes(lc)) : all;
    }
    return out;
};

export const countPlanTags = (tagsByKey: PlanTagsByKey): number =>
    ALL_PLAN_TAG_KEYS.reduce((n, k) => n + tagsByKey[k].length, 0);

export const CATEGORY_META: Record<PlanBlockKey, { label: string; icon: LucideIcon; color: string; bg: string }> = {
    referral:     { label: 'Referral',      icon: UserPlus,      color: 'text-themeblue2',    bg: 'bg-themeblue2/15' },
    meds:         { label: 'Medications',   icon: Pill,          color: 'text-themepurple',   bg: 'bg-themepurple/15' },
    radiology:    { label: 'Radiology',     icon: ScanLine,      color: 'text-themeyellow',   bg: 'bg-themeyellow/15' },
    lab:          { label: 'Lab',           icon: FlaskConical,  color: 'text-themegreen',    bg: 'bg-themegreen/15' },
    followUp:     { label: 'Follow-Up',     icon: CalendarCheck, color: 'text-themered',      bg: 'bg-themered/15' },
    instructions: { label: 'Instructions',  icon: ClipboardList, color: 'text-tertiary',      bg: 'bg-tertiary/15' },
};

interface PlanTagManagerProps {
    tagsByKey: PlanTagsByKey;
    onAdd?: () => void;
    onTapTag: (key: PlanBlockKey, tag: string, rect: DOMRect) => void;
    onMoreTag: (key: PlanBlockKey, tag: string, rect: DOMRect) => void;
}

export const PlanTagManager = ({ tagsByKey, onAdd, onTapTag, onMoreTag }: PlanTagManagerProps) => {
    const visibleCategories = ALL_PLAN_TAG_KEYS.filter(k => tagsByKey[k].length > 0);
    if (visibleCategories.length === 0 && !onAdd) return null;

    return (
        <section>
            <PageSectionHeader>Plan Tags</PageSectionHeader>
            {visibleCategories.length === 0 ? (
                <EmptyState
                    title="No plan tags yet"
                    action={{ icon: Plus, label: 'New tag', onClick: () => onAdd?.() }}
                />
            ) : (
                <div className="rounded-xl bg-themewhite2 overflow-hidden">
                    {visibleCategories.map((key, idx) => (
                        <div key={key}>
                            <CardGroupBand first={idx === 0}>{CATEGORY_META[key].label}</CardGroupBand>
                            <div className="divide-y divide-primary/5">
                                {tagsByKey[key].map((tag, i) => (
                                    <div
                                        key={i}
                                        data-list-row
                                        className="w-full flex items-center gap-3 py-3 px-4 hover:bg-secondary/5 transition-all"
                                    >
                                        <button
                                            type="button"
                                            onClick={(e) => onTapTag(key, tag, rowRect(e.currentTarget))}
                                            className="flex items-center gap-2 flex-1 min-w-0 text-left active:scale-[0.99] transition-transform"
                                        >
                                            <span className="text-sm text-primary min-w-0 break-words">{planTagDisplay(key, tag)}</span>
                                        </button>
                                        <RowMoreButton onMore={(rect) => onMoreTag(key, tag, rect)} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
};
