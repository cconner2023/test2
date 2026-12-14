import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, GitBranch, Trash2, Type } from 'lucide-react';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { SearchInput } from '@/Components/primitives/SearchInput';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { FooterPill } from '@/Components/primitives/FooterPill';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { GradientBorderCard } from '@/Components/primitives/GradientBorderCard';
import { INSET } from '@/Components/primitives/rowDensity';
import { QuestionCard } from '../QuestionCard';
import { ScreenerDrawer } from '../ScreenerDrawer';
import { AlgorithmTrace } from '../AlgorithmTrace';
import { traceNodesFor } from '../../Utilities/algorithmTrace';
import { useAlgorithm, type CardState } from '../../Hooks/useAlgorithm';
import { getColorClasses } from '../../Utilities/ColorUtilities';
import { Algorithm as AlgorithmData } from '../../Data/Algorithms';
import { catData } from '../../Data/CatData';
import type { AlgorithmOptions, dispositionType } from '../../Types/AlgorithmTypes';
import type { StackNav, StackScreen } from '../stackNav';

export interface AlgorithmEdit {
    symptomCode: string;
    algorithmOptions: AlgorithmOptions[];
    cardStates: CardState[];
    disposition: dispositionType | null;
    onChange: (next: { symptomCode: string; algorithmOptions: AlgorithmOptions[]; cardStates: CardState[]; disposition?: dispositionType | null }) => void;
}

interface AlgorithmChoice { code: string; icon: string; text: string }

function algorithmChoices(): AlgorithmChoice[] {
    const out: AlgorithmChoice[] = [];
    for (const cat of catData) {
        for (const symptom of cat.contents ?? []) {
            if (!symptom.icon || !AlgorithmData.some(a => a.id === symptom.icon)) continue;
            out.push({ code: symptom.icon.replace('-', ''), icon: symptom.icon, text: symptom.text });
        }
    }
    return out;
}

function DispositionBadge({ disposition }: { disposition: dispositionType }) {
    const colors = getColorClasses(disposition.type);
    return (
        <GradientBorderCard
            data-trace-card={`dispo:${disposition.type}:${disposition.text}`}
            accent={colors.accent}
        >
            <div className="p-4 flex items-center gap-3">
                <div className={`px-3 py-2 shrink-0 rounded-md flex items-center justify-center ${colors.badgeBg} font-bold text-sm ${colors.badgeText}`}>
                    {disposition.type}
                </div>
                <div className="min-w-0 flex-1 flex flex-col">
                    <p className="text-sm text-primary wrap-break-word">{disposition.text}</p>
                    {disposition.modifier && (
                        <p className="text-[10pt] text-secondary mt-1 wrap-break-word">{disposition.modifier}</p>
                    )}
                </div>
            </div>
        </GradientBorderCard>
    );
}

function AlgorithmWalk({ edit }: { edit: AlgorithmEdit }) {
    const { symptomCode, algorithmOptions, cardStates: seed, disposition: seedDisposition, onChange } = edit;
    const {
        cardStates, currentDisposition, handleAnswer, handleQuestionOption,
        getVisibleCards, setScreenerResults, setActionStatus,
    } = useAlgorithm(algorithmOptions, seed, seedDisposition);
    const [screenerCard, setScreenerCard] = useState<number | null>(null);

    const changeRef = useRef(onChange);
    changeRef.current = onChange;

    const seeded = useRef(false);
    useEffect(() => {
        if (!seeded.current) { seeded.current = true; return; }
        changeRef.current({ symptomCode, algorithmOptions, cardStates, disposition: currentDisposition });
    }, [cardStates, symptomCode, algorithmOptions, currentDisposition]);

    const visibleCards = getVisibleCards();
    const traceNodes = traceNodesFor(algorithmOptions, visibleCards, currentDisposition);
    const screenerConfig = screenerCard !== null ? algorithmOptions[screenerCard]?.screenerConfig : undefined;
    const portalRoot = typeof document === 'undefined' ? null : document.getElementById('app-drawer-root');

    if (algorithmOptions.length === 0) {
        return <p className={`${INSET} py-6 text-[10pt] text-tertiary`}>No algorithm found for this note.</p>;
    }

    return (
        <div>
            <AlgorithmTrace
                nodes={traceNodes}
                hold={false}
                onReveal={() => {}}
                innerClassName={`flex flex-col ${INSET} pt-3 pb-6 space-y-1 w-full`}
            >
                <QuestionCard
                    algorithmOptions={algorithmOptions}
                    cardStates={cardStates}
                    visibleCards={visibleCards}
                    isTransitioning={false}
                    onAnswer={handleAnswer}
                    onQuestionOption={handleQuestionOption}
                    onOpenScreener={setScreenerCard}
                    onActionStatus={setActionStatus}
                />
                {currentDisposition && (
                    <div className="flex flex-col items-center">
                        <div className="h-[80px]" />
                        <div className="w-full">
                            <DispositionBadge disposition={currentDisposition} />
                        </div>
                    </div>
                )}
            </AlgorithmTrace>

            {screenerCard !== null && screenerConfig && portalRoot && createPortal(
                <ScreenerDrawer
                    screenerConfig={screenerConfig}
                    initialResponses={cardStates[screenerCard]?.screenerResponses}
                    initialFollowUp={cardStates[screenerCard]?.followUpResponse}
                    initialCompletedId={cardStates[screenerCard]?.completedScreenerId}
                    onComplete={(id, responses, followUp) => {
                        setScreenerResults(screenerCard, id, responses, followUp);
                        setScreenerCard(null);
                    }}
                    onClose={() => setScreenerCard(null)}
                />,
                portalRoot,
            )}
        </div>
    );
}

function AlgorithmPicker({ currentCode, onPick }: { currentCode: string; onPick: (choice: AlgorithmChoice) => void }) {
    const [filter, setFilter] = useState('');
    const choices = useMemo(algorithmChoices, []);
    const lc = filter.trim().toLowerCase();
    const shown = lc
        ? choices.filter(c => c.text.toLowerCase().includes(lc) || c.icon.toLowerCase().includes(lc))
        : choices;

    return (
        <div>
            <div className={`${INSET} pt-3 pb-2`}>
                <SearchInput value={filter} onChange={setFilter} placeholder="Search algorithms" className="w-full" />
            </div>
            <div className="flex flex-col py-1">
                {shown.map(choice => {
                    const selected = choice.code === currentCode;
                    return (
                        <button
                            key={choice.code}
                            type="button"
                            onClick={() => onPick(choice)}
                            className={`w-full flex items-center gap-2 py-2.5 ${INSET} text-left transition-colors border-l-2 ${
                                selected ? 'border-l-themeblue3 bg-themeblue3/8' : 'border-l-transparent hover:bg-secondary/5'
                            }`}
                        >
                            <span className="text-[9pt] text-tertiary w-9 shrink-0 tabular-nums">{choice.icon}</span>
                            <span className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">{choice.text}</span>
                            {selected && <Check size={15} strokeWidth={2.5} className="shrink-0 text-themeblue3" />}
                        </button>
                    );
                })}
                {shown.length === 0 && (
                    <p className={`${INSET} py-4 text-[10pt] text-tertiary italic`}>No algorithm matches "{filter}"</p>
                )}
            </div>
        </div>
    );
}

export function MedicAssessmentBody({
    algorithmTitle, hasAlgorithm, disposition, amendedBy, ddx, narrative,
    onOpenAlgorithm, onOpenNarrative,
}: {
    algorithmTitle: string;
    hasAlgorithm: boolean;
    disposition: dispositionType | null;
    amendedBy?: string;
    ddx: string[];
    narrative: string;
    onOpenAlgorithm: () => void;
    onOpenNarrative: () => void;
}) {
    const rowClass = 'py-2.5 active:scale-[0.98] transition-all cursor-pointer';
    const ddxLine = ddx.length ? ddx.map((d, i) => `${i + 1}. ${d}`).join('; ') : '';
    const assessmentText = [narrative.trim(), ddxLine].filter(Boolean).join('\n');
    return (
        <div className="space-y-3 md:space-y-2">
            {hasAlgorithm && (
                <ListItemRow
                    as="div"
                    onClick={onOpenAlgorithm}
                    className={rowClass}
                    left={<div className="shrink-0 text-tertiary"><GitBranch size={16} /></div>}
                    center={
                        <>
                            <p className="text-sm font-medium text-primary truncate">{algorithmTitle}</p>
                            <p className={`text-[9pt] mt-0.5 whitespace-normal break-words ${disposition ? 'text-tertiary' : 'text-tertiary/60 italic'}`}>
                                {disposition ? `${disposition.type} · ${disposition.text}` : 'Tap to walk the algorithm'}
                            </p>
                            {amendedBy && (
                                <p className="text-[9pt] mt-0.5 text-tertiary">Amended by: {amendedBy}</p>
                            )}
                        </>
                    }
                />
            )}
            <ListItemRow
                as="div"
                onClick={onOpenNarrative}
                className={rowClass}
                left={<div className="shrink-0 text-tertiary"><Type size={16} /></div>}
                center={
                    <>
                        <p className="text-sm font-medium text-primary truncate">Assessment Note</p>
                        <p className={`text-[9pt] mt-0.5 whitespace-pre-line break-words ${assessmentText ? 'text-primary' : 'text-tertiary/60 italic'}`}>
                            {assessmentText || 'Tap to add the clinical impression'}
                        </p>
                    </>
                }
            />
        </div>
    );
}

export function useAlgorithmPaneScreens({ edit, onClose, onRemove, keyPrefix = '' }: {
    edit: AlgorithmEdit;
    onClose: () => void;
    onRemove?: (nav: StackNav) => void;
    keyPrefix?: string;
}): { screens: Record<string, StackScreen> } {
    const WALK_KEY = `${keyPrefix}s-algo`;
    const PICK_KEY = `${keyPrefix}s-algo-pick`;

    const title = useMemo(() => {
        const choice = algorithmChoices().find(c => c.code === edit.symptomCode);
        return choice ? `${choice.icon}: ${choice.text}` : 'Algorithm';
    }, [edit.symptomCode]);

    const screens: Record<string, StackScreen> = {
        [WALK_KEY]: {
            title,
            flush: true,
            headerActions: <PillButton icon={Check} iconSize={18} accent="success" onClick={onClose} label="Done" />,
            footer: (_p: unknown, nav: StackNav) => (
                <FooterPill side="left">
                    {onRemove
                        ? <ActionButton icon={Trash2} label="Remove algorithm" variant="danger" onClick={() => onRemove(nav)} />
                        : <ActionButton icon={GitBranch} label="Change algorithm" onClick={() => nav.push(PICK_KEY, { fromWalk: true })} />}
                </FooterPill>
            ),
            render: () => <AlgorithmWalk key={edit.symptomCode} edit={edit} />,
        },
        [PICK_KEY]: {
            title: 'Change Algorithm',
            flush: true,
            render: (params: { fromWalk?: boolean } | undefined, nav: StackNav) => (
                <AlgorithmPicker
                    currentCode={edit.symptomCode}
                    onPick={(choice) => {
                        if (choice.code !== edit.symptomCode) {
                            const options = AlgorithmData.find(a => a.id === choice.icon)?.options ?? [];
                            edit.onChange({ symptomCode: choice.code, algorithmOptions: options, cardStates: [], disposition: null });
                        }
                        if (params?.fromWalk) nav.pop(); else nav.push(WALK_KEY);
                    }}
                />
            ),
        },
    };

    return { screens };
}
