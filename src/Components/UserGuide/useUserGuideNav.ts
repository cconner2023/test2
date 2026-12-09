import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useNavigationStore } from '@/stores/useNavigationStore';
import {
    UserGuide,
    type GuideBlock,
    type GuideChapter,
    type GuideInline,
    type GuideSection,
} from '@/Data/UserGuide';

export const inlineText = (content: GuideInline): string =>
    typeof content === 'string'
        ? content
        : content
            .map((seg) =>
                typeof seg === 'string' ? seg
                    : typeof seg.btn === 'string' ? seg.btn
                        : seg.btn.label ?? seg.btn.icon,
            )
            .join(' ');

export const blocksMatch = (blocks: GuideBlock[] | undefined, q: string): boolean =>
    (blocks ?? []).some((b) =>
        b.kind === 'hotkeys' ? b.items.some((i) => i.label.toLowerCase().includes(q))
            : 'text' in b ? inlineText(b.text).toLowerCase().includes(q)
                : 'items' in b ? b.items.some((i) => inlineText(i).toLowerCase().includes(q))
                    : false,
    );

const ANCHOR_SCROLL_OFFSET = 96;
const MAX_SEARCH_HITS = 20;

export interface GuideSearchHit {
    id: string;
    title: string;
    context: string;
}

export function useUserGuideNav(isVisible: boolean) {
    const isSupervisor = useAuthStore((s) => s.isSupervisorRole);
    const isProvider = useAuthStore((s) => s.isProviderRole);

    const targetSectionId = useNavigationStore((s) => s.userGuideDrawerSectionId);
    const clearTarget = useNavigationStore((s) => s.clearUserGuideSection);

    const [query, setQuery] = useState('');
    const [activeId, setActiveId] = useState<string | null>(null);
    const [expandedChapters, setExpandedChapters] = useState<Set<string>>(
        () => new Set(UserGuide.map((c) => c.id)),
    );
    const [expandedSections, setExpandedSections] = useState<Set<string>>(() => new Set());

    const bodyScrollRef = useRef<HTMLDivElement>(null);

    const q = query.trim().toLowerCase();
    const visibleChapters = useMemo<GuideChapter[]>(() => {
        const gate = (s: GuideSection) => {
            if (s.tier === 'supervisor') return isSupervisor;
            if (s.tier === 'provider') return isProvider;
            return true;
        };
        return UserGuide
            .map((chapter) => ({ ...chapter, sections: chapter.sections.filter(gate) }))
            .filter((chapter) => chapter.sections.length > 0);
    }, [isSupervisor, isProvider]);

    const searchHits = useMemo<GuideSearchHit[]>(() => {
        if (!q) return [];
        const hits: GuideSearchHit[] = [];
        for (const chapter of visibleChapters) {
            for (const section of chapter.sections) {
                if (
                    section.title.toLowerCase().includes(q) ||
                    section.summary.toLowerCase().includes(q) ||
                    blocksMatch(section.blocks, q)
                ) {
                    hits.push({ id: section.id, title: section.title, context: chapter.label });
                    if (hits.length >= MAX_SEARCH_HITS) return hits;
                }
                for (const sub of section.subsections ?? []) {
                    if (sub.title.toLowerCase().includes(q) || blocksMatch(sub.blocks, q)) {
                        hits.push({ id: sub.id, title: sub.title, context: section.title });
                        if (hits.length >= MAX_SEARCH_HITS) return hits;
                    }
                }
            }
        }
        return hits;
    }, [q, visibleChapters]);

    const scrollToAnchor = useCallback((anchorId: string) => {
        const root = bodyScrollRef.current;
        const el = document.getElementById(`guide-${anchorId}`);
        if (!root || !el) return;
        const top = el.getBoundingClientRect().top - root.getBoundingClientRect().top
            + root.scrollTop - ANCHOR_SCROLL_OFFSET;
        root.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }, []);

    const jumpTo = useCallback((anchorId: string) => {
        scrollToAnchor(anchorId);
        setActiveId(anchorId);
    }, [scrollToAnchor]);

    const toggleChapter = useCallback((id: string) => {
        setExpandedChapters((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }, []);
    const toggleSection = useCallback((id: string) => {
        setExpandedSections((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }, []);

    useEffect(() => {
        if (!isVisible) setQuery('');
    }, [isVisible]);

    useEffect(() => {
        const root = bodyScrollRef.current;
        if (!root || !isVisible) return;
        const anchors = root.querySelectorAll('[data-guide-anchor]');
        if (!anchors.length) return;
        const observer = new IntersectionObserver(
            (entries) => {
                const hit = entries.find((e) => e.isIntersecting);
                if (hit) setActiveId(hit.target.getAttribute('data-guide-anchor'));
            },
            { root, rootMargin: '0px 0px -80% 0px', threshold: 0 },
        );
        anchors.forEach((a) => observer.observe(a));
        return () => observer.disconnect();
    }, [visibleChapters, isVisible]);

    useEffect(() => {
        if (!isVisible || !targetSectionId) return;
        for (const chapter of UserGuide) {
            for (const section of chapter.sections) {
                const isSection = section.id === targetSectionId;
                const parentOfSub = section.subsections?.some((s) => s.id === targetSectionId);
                if (isSection || parentOfSub) {
                    setExpandedChapters((prev) => new Set(prev).add(chapter.id));
                    if (parentOfSub) setExpandedSections((prev) => new Set(prev).add(section.id));
                }
            }
        }
        const t = setTimeout(() => {
            scrollToAnchor(targetSectionId);
            setActiveId(targetSectionId);
            clearTarget();
        }, 320);
        return () => clearTimeout(t);
    }, [isVisible, targetSectionId, clearTarget, scrollToAnchor]);

    return {
        query,
        setQuery,
        searchHits,
        visibleChapters,
        activeId,
        expandedChapters,
        expandedSections,
        toggleChapter,
        toggleSection,
        jumpTo,
        bodyScrollRef,
    };
}
