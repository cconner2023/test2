import { memo } from 'react';
import { getColorClasses } from '../Utilities/ColorUtilities';
import type { AlgorithmOptions } from '../Types/AlgorithmTypes';
import type { CardState } from '../Hooks/useAlgorithm';
import { getScreenerMaxScore, getScreenerScore, isScreenerGateOpen } from '../Data/SpecTesting';
import { Check, ClipboardList, GripVertical, X } from 'lucide-react';
import { ActionPill } from '@/Components/primitives/ActionPill';
import { GradientBorderCard } from '@/Components/primitives/GradientBorderCard';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { useRowDensity, type RowDensity } from '@/Components/primitives/rowDensity';

interface OptionRowProps {
    text: string;
    selected: boolean;
    accentText: string;
    density: RowDensity;
    onClick?: () => void;
}

function OptionRow({ text, selected, accentText, density, onClick }: OptionRowProps) {
    return (
        <ListItemRow
            as={onClick ? 'button' : 'div'}
            onClick={onClick}
            className={`${density.pad} transition-colors duration-200 ${onClick ? `${density.press} cursor-pointer` : 'cursor-default'}`}
            left={
                <GripVertical
                    size={14}
                    aria-hidden="true"
                    className={`shrink-0 transition-colors duration-200 ${selected ? accentText : 'text-tertiary/40'}`}
                />
            }
            center={
                <span className={`${density.label} wrap-break-word ${selected ? 'text-primary' : 'text-tertiary'}`}>
                    {text}
                </span>
            }
            right={
                <Check
                    size={14}
                    aria-label={selected ? 'Selected' : undefined}
                    className={`shrink-0 transition-opacity duration-200 ${selected ? `opacity-100 ${accentText}` : 'opacity-0'}`}
                />
            }
        />
    );
}

interface QuestionCardProps {
    algorithmOptions: AlgorithmOptions[];
    cardStates: CardState[];
    visibleCards: CardState[];
    isTransitioning: boolean;
    onAnswer: (cardIndex: number, answerIndex: number) => void;
    onQuestionOption: (cardIndex: number, optionIndex: number) => void;
    onOpenScreener?: (cardIndex: number) => void;
    onActionStatus?: (cardIndex: number, status: 'performed' | 'deferred-pending' | 'deferred-continue' | 'deferred-stop') => void;
}

export const QuestionCard = memo(function QuestionCard({
    algorithmOptions,
    visibleCards,
    isTransitioning,
    onAnswer,
    onQuestionOption,
    onOpenScreener,
    onActionStatus
}: QuestionCardProps) {
    const density = useRowDensity();

    return (
        <div className="space-y-0">
            {visibleCards.map((card, idx) => {
                const question = algorithmOptions[card.index];
                if (!question) return null;

                const cardColors = getColorClasses(
                    card.answer?.disposition?.[0]?.type
                );

                const isRF = question.type === 'rf';
                const isChoice = question.type === 'choice';
                const isCount = question.type === 'count';
                const isInitial = question.type === 'initial';
                const isAction = question.type === 'action';
                const isScreenerAction = isAction && !!question.screenerConfig;
                const hasNext = idx < visibleCards.length - 1;

                if (isScreenerAction) {
                    const screener = question.screenerConfig!;
                    const isCompleted = !!card.completedScreenerId;
                    const isExtendedComplete = !!screener.conditionalExtension
                        && card.completedScreenerId === screener.conditionalExtension.screener.id;
                    const activeScreenerForScore = isExtendedComplete
                        ? screener.conditionalExtension!.screener : screener;
                    const gateClosed = isCompleted && card.screenerResponses
                        && !isScreenerGateOpen(activeScreenerForScore, card.screenerResponses);
                    const totalScore = card.screenerResponses
                        ? getScreenerScore(activeScreenerForScore, card.screenerResponses)
                        : 0;
                    const maxScore = getScreenerMaxScore(activeScreenerForScore);
                    const activeScreener = activeScreenerForScore;
                    const interp = isCompleted
                        ? activeScreener.interpretations.find(
                            i => totalScore >= i.minScore && totalScore <= i.maxScore
                        )?.label ?? ''
                        : '';

                    return (
                        <div key={card.index} className={`flex flex-col items-center ${idx > 0 ? 'animate-cardFadeUp' : ''}`}>
                            <GradientBorderCard data-trace-card={card.index} accent="themeblue2">
                                <div className="px-4 py-3 text-center">
                                    <div className="text-[9pt] font-semibold mb-1 uppercase tracking-wider text-themeblue2">
                                        Screening Tool
                                    </div>
                                    <div className="text-[10pt] font-normal text-primary">
                                        {question.text}
                                    </div>
                                </div>

                                {isCompleted ? (
                                    <div className="px-4 pb-3">
                                        <div className="flex items-center justify-between bg-themeblue2/8 rounded-md px-3 py-2 mb-2">
                                            <div className="flex items-center gap-2">
                                                <Check size={14} className="text-themeblue2" />
                                                <span className="text-[10pt] font-medium text-themeblue2">Completed</span>
                                            </div>
                                            <span className="text-[10pt] text-themeblue2 font-semibold">
                                                {gateClosed ? 'Negative Screen' : `${totalScore}/${maxScore} — ${interp}`}
                                            </span>
                                        </div>
                                        <button
                                            data-trace-on
                                            onClick={() => onOpenScreener?.(card.index)}
                                            className="w-full py-2 text-[10pt] text-themeblue2 bg-themeblue2/8 rounded-md font-medium active:scale-95 transition-all"
                                        >
                                            View / Edit Results
                                        </button>
                                    </div>
                                ) : (
                                    <div className="px-4 pb-3">
                                        <button
                                            onClick={() => onOpenScreener?.(card.index)}
                                            className="w-full py-2.5 text-[10pt] text-white bg-themeblue3 rounded-md font-medium flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                                        >
                                            <ClipboardList size={14} />
                                            Start Screening
                                        </button>
                                    </div>
                                )}
                            </GradientBorderCard>

                            {hasNext && <div className="h-[160px] md:h-[120px]" />}
                        </div>
                    );
                }

                if (isAction) {
                    const isPerformed = card.actionStatus === 'performed';
                    const isDeferredPending = card.actionStatus === 'deferred-pending';
                    const isDeferredContinue = card.actionStatus === 'deferred-continue';
                    const isDeferredStop = card.actionStatus === 'deferred-stop';
                    const isDeferred = isDeferredPending || isDeferredContinue || isDeferredStop;
                    const gatesChain = card.pendingAfter !== undefined;

                    return (
                        <div key={card.index} className={`flex flex-col items-center ${idx > 0 ? 'animate-cardFadeUp' : ''}`}>
                            <div className="relative w-full">
                            <GradientBorderCard data-trace-card={card.index} accent={isDeferred ? 'themered' : 'themeblue2'}>
                                <div className="px-12 py-3 text-center">
                                    <div className={`text-[9pt] font-semibold mb-1 uppercase tracking-wider ${isDeferred ? 'text-themered' : 'text-themeblue2'}`}>
                                        Action Required
                                    </div>
                                    <div className="text-[10pt] font-normal text-primary">
                                        {question.text}
                                    </div>
                                </div>

                                {question.questionOptions && question.questionOptions.length > 0 && (
                                    <div className="pb-1 divide-y divide-primary/6">
                                        {question.questionOptions.map((opt, optIndex) => (
                                            <OptionRow
                                                key={optIndex}
                                                text={opt.text}
                                                selected={false}
                                                accentText={cardColors.symptomCheck}
                                                density={density}
                                            />
                                        ))}
                                    </div>
                                )}

                                {isDeferred && gatesChain && (
                                    <div className="relative flex w-full h-10 bg-themewhite2 border-t border-themered/20">
                                        <div className={`
                                            absolute top-0 left-0 h-full w-1/2
                                            transition-all duration-300
                                            ${isDeferredStop ? 'translate-x-0 bg-themered/15'
                                                : isDeferredContinue ? 'translate-x-full bg-themered/15'
                                                : '-translate-x-full bg-themewhite'}
                                        `} />
                                        <button
                                            type="button"
                                            data-trace-on={isDeferredStop || undefined}
                                            onClick={() => onActionStatus?.(card.index, 'deferred-stop')}
                                            disabled={isTransitioning}
                                            className="relative h-full w-1/2 text-[10pt] flex items-center justify-center"
                                        >
                                            <span className={`transition-colors duration-300 ${isDeferredStop ? 'font-semibold text-themered' : 'text-gray-600'}`}>
                                                STOP
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            data-trace-on={isDeferredContinue || undefined}
                                            onClick={() => onActionStatus?.(card.index, 'deferred-continue')}
                                            disabled={isTransitioning}
                                            className="relative h-full w-1/2 text-[10pt] flex items-center justify-center"
                                        >
                                            <span className={`transition-colors duration-300 ${isDeferredContinue ? 'font-semibold text-themered' : 'text-gray-600'}`}>
                                                CONTINUE
                                            </span>
                                        </button>
                                    </div>
                                )}

                                </GradientBorderCard>
                                <ActionPill shadow="sm" placement="overlay">
                                    <button
                                        type="button"
                                        data-trace-on={isPerformed || undefined}
                                        onClick={() => onActionStatus?.(card.index, 'performed')}
                                        disabled={isTransitioning}
                                        aria-label="Performed"
                                        title="Performed"
                                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 ${
                                            isPerformed ? 'bg-themegreen text-white' : 'bg-themegreen/8 text-themegreen'
                                        }`}
                                    >
                                        <Check className="w-4 h-4" />
                                    </button>
                                    <button
                                        type="button"
                                        data-trace-on={(isDeferred && !(gatesChain && (isDeferredStop || isDeferredContinue))) || undefined}
                                        onClick={() => {
                                            if (!isDeferred) {
                                                onActionStatus?.(card.index, gatesChain ? 'deferred-pending' : 'deferred-continue');
                                            }
                                        }}
                                        disabled={isTransitioning}
                                        aria-label="Deferred / Not Indicated"
                                        title="Deferred / Not Indicated"
                                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 ${
                                            isDeferred ? 'bg-themered text-white' : 'bg-themered/8 text-themered'
                                        }`}
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </ActionPill>
                            </div>

                            {hasNext && <div className="h-[160px] md:h-[120px]" />}
                        </div>
                    );
                }

                const optionsInteractive = isRF || isChoice || isCount || isInitial;

                const cardBody = (
                    <>
                            <div className={`px-4 py-3 text-primary ${isRF ? 'text-center' : ''}`}>
                                {isRF && (
                                    <div className="text-[9pt] font-semibold mb-1 uppercase tracking-wider text-themeredred">
                                        Red Flags
                                    </div>
                                )}
                                <div className="text-[10pt] font-normal">
                                    {question.text}
                                </div>
                            </div>

                            {question.questionOptions && question.questionOptions.length > 0 && (
                                <div className="pb-1 border-t border-primary/6 divide-y divide-primary/6">
                                    {question.questionOptions.map((opt, optIndex) => (
                                        <OptionRow
                                            key={optIndex}
                                            text={opt.text}
                                            selected={card.selectedOptions.includes(optIndex)}
                                            accentText={isRF ? 'text-themeredred' : cardColors.symptomCheck}
                                            density={density}
                                            onClick={optionsInteractive ? () => onQuestionOption(card.index, optIndex) : undefined}
                                        />
                                    ))}
                                </div>
                            )}

                            {question.answerOptions && question.answerOptions.length > 0 && !isRF && (
                                <div className="relative flex w-full h-10 bg-themewhite2">
                                    <div className={`
                  absolute top-0 left-0 h-full w-1/2 
                  transition-all duration-300
                  ${card.answer === question.answerOptions[0]
                                            ? 'translate-x-0'
                                            : card.answer === question.answerOptions[1]
                                                ? 'translate-x-full'
                                                : '-translate-x-full'
                                        } 
                  ${card.answer ? cardColors.sliderClass : 'bg-themewhite'}
                `} />

                                    {question.answerOptions.map((option, optionIndex) => (
                                        <button
                                            key={option.text}
                                            data-trace-on={card.answer === option || undefined}
                                            onClick={() => onAnswer(card.index, optionIndex)}
                                            className="relative h-full w-1/2 text-[10pt] flex items-center justify-center"
                                            disabled={isTransitioning}
                                        >
                                            <span className={`
                      transition-colors duration-300 
                      ${card.answer === option ? `font-semibold ${cardColors.answerButton}` : 'text-gray-600'}
                    `}>
                                                {option.text.toUpperCase()}
                                                {isInitial && card.selectedOptions.length > 0 &&
                                                    optionIndex === 0 && card.answer === option &&
                                                    <Check size={13} className="ml-1 inline" />}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                    </>
                );

                return (
                    <div key={card.index} className={`flex flex-col items-center ${idx > 0 ? 'animate-cardFadeUp' : ''}`}>
                        {isRF ? (
                            <GradientBorderCard data-trace-card={card.index} accent="themeredred">
                                {cardBody}
                            </GradientBorderCard>
                        ) : (
                            <div
                                data-trace-card={card.index}
                                className="flex flex-col rounded-2xl w-full overflow-hidden shadow-sm bg-themewhite2 border border-themeblue3/10"
                            >
                                {cardBody}
                            </div>
                        )}

                        {hasNext && isRF && (
                            <div className="h-6" />
                        )}

                        {hasNext && !isRF && <div className="h-[160px] md:h-[120px]" />}
                    </div>
                );
            })}
        </div>
    );
});
