import { useLayoutEffect, useRef, type MutableRefObject } from 'react';
import type { StackNav } from '@/Components/stackNav';

export interface PaneTarget {
    key: string;
    params?: unknown;
}

export function usePaneRetarget(target: PaneTarget | null): MutableRefObject<StackNav | null> {
    const navRef = useRef<StackNav | null>(null);
    const prevRef = useRef<PaneTarget | null>(null);
    useLayoutEffect(() => {
        const prev = prevRef.current;
        prevRef.current = target;
        const nav = navRef.current;
        if (nav && prev && target && prev !== target && prev.key === target.key) {
            nav.reset();
            nav.replace(target.key, target.params);
        }
    }, [target]);
    return navRef;
}
