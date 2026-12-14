import { useState, useEffect, useRef } from 'react';
import { Check, Trash2, ChevronRight } from 'lucide-react';
import { useMergedNoteContent } from '../../Hooks/useMergedNoteContent';
import { parsePlanState } from '../Plan';
import { PLAN_ORDER_LABELS } from '../../Data/User';
import type { ProviderNoteTemplate, PlanOrderSet } from '../../Data/User';
import type { PlanState } from '../../Types/PlanTypes';
import type { PEState, PEItemState } from '../../Types/PETypes';
import { usePEPaneScreens, PECenter, makeTemplatePEState } from './ProviderPESections';
import { usePlanPaneScreens } from './ProviderPlanSections';
import { TextSectionEditor } from './ProviderPaneSections';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack';
import type { StackNav, StackScreen } from '@/Components/stackNav';
import { TextInput } from '@/Components/primitives/FormInputs';
import { FooterPill } from '@/Components/primitives/FooterPill'
import { INSET } from '@/Components/primitives/rowDensity'

function mergeLegacyText(
    abbrs: string[] | undefined,
    legacyAbbr: string | undefined,
    text: string | undefined,
): string {
    const parts: string[] = [];
    if (abbrs?.length) parts.push(...abbrs);
    else if (legacyAbbr) parts.push(legacyAbbr);
    if (text) parts.push(text);
    return parts.join(' ');
}

function resolveLegacyPlanText(t: ProviderNoteTemplate, orderSets: PlanOrderSet[]): string {
    const abbrText = mergeLegacyText(t.planExpanderAbbrs, t.planExpanderAbbr, t.planText);
    if (abbrText.trim()) return abbrText;
    if (!t.planOrderSetId) return '';
    const os = orderSets.find(s => s.id === t.planOrderSetId);
    if (!os) return '';
    const labels: Record<string, string> = { ...PLAN_ORDER_LABELS, instructions: 'Instructions' };
    const keys = ['meds', 'lab', 'radiology', 'referral', 'instructions', 'followUp'] as const;
    return keys
        .filter(k => os.presets[k]?.length)
        .map(k => `${labels[k]}: ${os.presets[k]!.join('; ')}`)
        .join('\n');
}

export type EditState =
    | { mode: 'new' }
    | { mode: 'edit'; template: ProviderNoteTemplate };

interface Props {
    state: EditState | null;
    onClose: () => void;
    onSave: (entry: ProviderNoteTemplate, isNew: boolean) => void;
    onDelete?: (id: string) => void;
    zIndex?: number;
    cardHost?: CardMorphHost;
}

export function useProviderTemplateEditorScreens({
    state, onSave, onDelete,
}: {
    state: EditState | null;
    onSave: Props['onSave'];
    onDelete?: Props['onDelete'];
}): { screens: Record<string, StackScreen>; isOpen: boolean } {
    const { orderTags, instructionTags, orderSets } = useMergedNoteContent();
    const isOpen = !!state;
    const isEdit = state?.mode === 'edit';

    const [name, setName] = useState('');
    const [hpiText, setHpiText] = useState('');
    const [peBlockKeys, setPeBlockKeys] = useState<string[]>([]);
    const [peState, setPeState] = useState<PEState | null>(null);
    const [assessText, setAssessText] = useState('');
    const [planText, setPlanText] = useState('');
    const [planState, setPlanState] = useState<PlanState | null>(null);
    const idRef = useRef<string>('');

    useEffect(() => {
        if (!state) return;
        if (state.mode === 'edit') {
            const t = state.template;
            idRef.current = t.id;
            setName(t.name);
            setHpiText(mergeLegacyText(t.hpiExpanderAbbrs, t.hpiExpanderAbbr, t.hpiText));
            const peKeys = t.peBlockKeys ?? [];
            setPeBlockKeys(peKeys);
            setPeState(peKeys.length ? makeTemplatePEState(peKeys, t.peItems ?? {}) : null);
            setAssessText(mergeLegacyText(t.assessmentExpanderAbbrs, t.assessmentExpanderAbbr, t.assessmentText));
            const resolvedPlan = resolveLegacyPlanText(t, orderSets);
            setPlanText(resolvedPlan);
            setPlanState(resolvedPlan ? parsePlanState(resolvedPlan, orderTags, instructionTags) : null);
        } else {
            idRef.current = crypto.randomUUID();
            setName('');
            setHpiText('');
            setPeBlockKeys([]);
            setPeState(null);
            setAssessText('');
            setPlanText('');
            setPlanState(null);
        }
    }, [state, orderSets, orderTags, instructionTags]);

    const trimmedName = name.trim();
    const canSave = !!trimmedName;

    const handleSave = () => {
        if (!canSave) return;
        const configuredPeItems: Record<string, PEItemState> = {};
        if (peState) {
            for (const [key, item] of Object.entries(peState.items)) {
                if (item.status !== 'not-examined') configuredPeItems[key] = item;
            }
        }
        onSave({
            id: idRef.current,
            name: trimmedName,
            hpiText: hpiText || undefined,
            peBlockKeys: peBlockKeys.length > 0 ? peBlockKeys : undefined,
            peItems: Object.keys(configuredPeItems).length ? configuredPeItems : undefined,
            assessmentText: assessText || undefined,
            planText: planText || undefined,
        }, !isEdit);
    };

    const planLineCount = planText.trim() ? planText.split('\n').filter(l => l.trim()).length : 0;

    const peNavRef = useRef<StackNav | null>(null);
    const { screens: pePaneScreens, reorder: reorderPe, toggleSystem: togglePeSystem } = usePEPaneScreens({
        peState,
        selectedBlockKeys: peBlockKeys,
        onPeStateChange: setPeState,
        onBlockKeysChange: setPeBlockKeys,
        onPeNoteChange: () => {},
        onClose: () => peNavRef.current?.pop(),
        keyPrefix: 'tmpl-',
    });
    const { screens: planPaneScreens } = usePlanPaneScreens({
        planState,
        orderTags,
        instructionTags,
        orderSets,
        onPlanStateChange: setPlanState,
        onPlanNoteChange: setPlanText,
        onClose: () => {},
    });

    const drillDone = (_: unknown, nav: StackNav) => (
        <PillButton icon={Check} iconSize={18} accent="success" label="Done" onClick={() => nav.pop()} />
    );

    const screens: Record<string, StackScreen> = {
        editor: {
            title: isEdit ? 'Edit template' : 'New template',
            flush: true,
            headerActions: canSave
                ? <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={handleSave} />
                : null,
            footer: isEdit && onDelete ? (
                <FooterPill>
                    <ActionButton icon={Trash2} label="Delete" variant="danger" onClick={() => onDelete(idRef.current)} />
                </FooterPill>
            ) : undefined,
            render: (_: unknown, nav: StackNav) => (
                <div>
                    <TextInput value={name} onChange={setName} placeholder="Template name" />
                    <RowTextarea
                        label="HPI"
                        value={hpiText}
                        onChange={setHpiText}
                        placeholder="Chief complaint, onset, duration, character…"
                    />
                    <DrillRow
                        label="Physical Exam"
                        preview={peBlockKeys.length > 0 ? `${peBlockKeys.length} block${peBlockKeys.length === 1 ? '' : 's'}` : 'No blocks selected'}
                        onTap={() => nav.push('pe')}
                    />
                    <RowTextarea
                        label="Assessment"
                        value={assessText}
                        onChange={setAssessText}
                        placeholder="Clinical assessment, diagnosis, differential…"
                    />
                    <DrillRow
                        label="Plan"
                        preview={planLineCount > 0 ? `${planLineCount} line${planLineCount === 1 ? '' : 's'}` : 'No plan content'}
                        onTap={() => nav.push('plan')}
                    />
                </div>
            ),
        },
        pe: {
            title: 'Physical Exam',
            maxWidth: 560,
            headerActions: drillDone,
            render: (_: unknown, nav: StackNav) => {
                peNavRef.current = nav;
                return (
                    <PECenter
                        selectedBlockKeys={peBlockKeys}
                        items={peState?.items ?? {}}
                        onToggleSystem={togglePeSystem}
                        onOpenBlock={(blockKey) => nav.push('tmpl-s-pe-block', { blockKey })}
                        onReorder={reorderPe}
                    />
                );
            },
        },
        'tmpl-s-pe-block': { ...pePaneScreens['tmpl-s-pe-block'], maxWidth: 560 },
        plan: {
            ...planPaneScreens['s-plan'],
            title: 'Plan',
            maxWidth: 560,
            headerActions: drillDone,
        },
    };

    return { screens, isOpen };
}

export function ProviderTemplateEditPopover({ state, onClose, onSave, onDelete, zIndex, cardHost }: Props) {
    const { screens, isOpen } = useProviderTemplateEditorScreens({ state, onSave, onDelete });
    return (
        <OverlayStack
            isOpen={isOpen}
            onClose={onClose}
            initial={{ key: 'editor' }}
            screens={screens}
            maxWidth={520}
            previewMaxHeight="60dvh"
            zIndex={zIndex}
            cardHost={cardHost}
        />
    );
}

function RowTextarea({
    label, value, onChange, placeholder,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
}) {
    return (
        <div className="border-b border-primary/6 last:border-b-0">
            <div className={`${INSET} pt-2.5 text-[9pt] font-semibold text-tertiary uppercase tracking-wider`}>
                {label}
            </div>
            <div className={INSET}>
                <TextSectionEditor
                    value={value}
                    onChange={onChange}
                    placeholder={placeholder ?? ''}
                />
            </div>
        </div>
    );
}

function DrillRow({
    label, preview, onTap,
}: {
    label: string;
    preview: string;
    onTap: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onTap}
            className={`w-full flex items-center gap-3 ${INSET} py-3 text-left border-b border-primary/6 last:border-b-0 active:bg-themeblue3/5 transition-colors`}
        >
            <div className="flex-1 min-w-0">
                <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-wider">{label}</p>
                <p className="text-[10pt] text-primary/80 truncate mt-0.5">{preview}</p>
            </div>
            <ChevronRight size={14} className="text-tertiary shrink-0" />
        </button>
    );
}
