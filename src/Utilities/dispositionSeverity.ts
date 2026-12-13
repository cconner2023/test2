import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes';

export const DISPOSITION_SEVERITY: Record<dispositionType['type'], number> = {
    'CAT I': 0, 'CAT II': 1, 'CAT III': 2, 'CAT IV': 3, 'OTHER': 4,
};

export const moreSevereDisposition = (
    a: dispositionType | null,
    b: dispositionType | null,
): dispositionType | null => {
    if (!a) return b;
    if (!b) return a;
    return (DISPOSITION_SEVERITY[a.type] ?? 99) <= (DISPOSITION_SEVERITY[b.type] ?? 99) ? a : b;
};

export const applyRedFlagFloor = (
    algorithmOptions: AlgorithmOptions[],
    initialCardIndex: number,
    anyRedFlagSelected: boolean,
    flowDisposition: dispositionType | null,
): dispositionType | null => {
    if (!anyRedFlagSelected) return flowDisposition;
    const floor = algorithmOptions[initialCardIndex]?.answerOptions?.[0]?.disposition?.[0] ?? null;
    return moreSevereDisposition(floor, flowDisposition);
};
