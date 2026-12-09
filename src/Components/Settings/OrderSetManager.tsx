import type { PlanOrderSet, PlanBlockKey } from '../../Data/User';
import { PLAN_ORDER_CATEGORIES } from '../../Data/User';
import { planTagDisplay } from '@/Utilities/medTag';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { PageSectionHeader } from '@/Components/primitives/Section';
import { RowMoreButton } from '@/Components/primitives/ListItemRow';
import { rowRect } from './contentPrimitives';
import { Plus } from 'lucide-react';

const ALL_PLAN_BLOCK_KEYS: PlanBlockKey[] = [...PLAN_ORDER_CATEGORIES, 'instructions'];

export const orderSetTags = (os: PlanOrderSet): string[] =>
    ALL_PLAN_BLOCK_KEYS.flatMap(k => (os.presets[k] ?? []).map(t => planTagDisplay(k, t)));

export const filterOrderSets = (orderSets: PlanOrderSet[], filter: string): PlanOrderSet[] => {
    const lc = filter.trim().toLowerCase();
    if (!lc) return orderSets;
    return orderSets.filter(os =>
        os.name.toLowerCase().includes(lc) ||
        orderSetTags(os).some(t => t.toLowerCase().includes(lc))
    );
};

interface OrderSetManagerProps {
    orderSets: PlanOrderSet[];
    onAdd?: () => void;
    onTapRow: (os: PlanOrderSet, rect: DOMRect) => void;
    onMore: (os: PlanOrderSet, rect: DOMRect) => void;
}

export const OrderSetManager = ({ orderSets, onAdd, onTapRow, onMore }: OrderSetManagerProps) => {
    if (orderSets.length === 0 && !onAdd) return null;

    return (
        <section>
            <PageSectionHeader>Order Sets</PageSectionHeader>
            {orderSets.length === 0 ? (
                <EmptyState
                    title="No order sets yet"
                    action={{ icon: Plus, label: 'New order set', onClick: () => onAdd?.() }}
                />
            ) : (
                <div className="rounded-xl bg-themewhite2 overflow-hidden">
                    <div className="divide-y divide-primary/5">
                        {orderSets.map(os => {
                            const tags = orderSetTags(os);
                            return (
                                <div
                                    key={os.id}
                                    data-list-row
                                    className="w-full flex items-center gap-3 py-3 px-4 hover:bg-secondary/5 transition-all"
                                >
                                    <button
                                        type="button"
                                        onClick={(e) => onTapRow(os, rowRect(e.currentTarget))}
                                        className="flex items-start gap-2 flex-1 min-w-0 text-left active:scale-[0.99] transition-transform"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-primary truncate">{os.name}</p>
                                            {tags.length > 0 && (
                                                <p className="text-[9pt] text-tertiary mt-0.5 break-words">{tags.join(', ')}</p>
                                            )}
                                        </div>
                                    </button>
                                    <RowMoreButton onMore={(rect) => onMore(os, rect)} />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </section>
    );
};
