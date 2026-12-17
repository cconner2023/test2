import type { ReactNode } from 'react';
import type { SeedMark } from '../Utilities/noteSeed';

export const SEED_CHIP_CLASS = 'rounded bg-themeblue2/15 box-decoration-clone';

export function MarkedText({ text, marks }: { text: string; marks: SeedMark[] }) {
    const parts: ReactNode[] = [];
    let at = 0;
    for (const m of marks) {
        if (m.start > at) parts.push(text.slice(at, m.start));
        parts.push(<span key={`${m.id}:${m.start}`} className={SEED_CHIP_CLASS}>{text.slice(m.start, m.end)}</span>);
        at = m.end;
    }
    parts.push(text.slice(at));
    return <>{parts}</>;
}
