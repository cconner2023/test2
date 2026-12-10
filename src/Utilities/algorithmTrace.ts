import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes';
import type { CardState } from '../Hooks/useAlgorithm';
import type { TraceNode } from '../Components/AlgorithmTrace';

const ACTION_CODE: Record<string, string> = {
    'performed': 'DONE',
    'deferred-pending': 'DEFER',
    'deferred-stop': 'STOP',
};

function traceCode(question: AlgorithmOptions, card: CardState): string | undefined {
    if (question.type === 'action') {
        if (question.screenerConfig) return card.completedScreenerId ? 'SCRN' : undefined;
        if (card.actionStatus === 'deferred-continue') return card.pendingAfter !== undefined ? 'CONT' : 'DEFER';
        return card.actionStatus ? ACTION_CODE[card.actionStatus] : undefined;
    }
    return card.answer ? card.answer.text.toUpperCase().slice(0, 10) : undefined;
}

export function traceNodesFor(
    algorithmOptions: AlgorithmOptions[],
    visibleCards: CardState[],
    disposition: dispositionType | null,
): TraceNode[] {
    const nodes: TraceNode[] = [];
    for (const card of visibleCards) {
        const question = algorithmOptions[card.index];
        if (question) nodes.push({ id: String(card.index), code: traceCode(question, card), rf: question.type === 'rf' });
    }
    if (disposition) nodes.push({ id: `dispo:${disposition.type}:${disposition.text}`, dispoType: disposition.type });
    return nodes;
}
