import { useCallback, useMemo, useState } from 'react';
import { X, List, BookOpenText } from 'lucide-react';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { DesktopRail } from '@/Components/primitives/DesktopRail';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer';
import { PaneSurface } from '@/Components/primitives/PaneCard';
import { useIsMobile } from '@/Hooks/useIsMobile';
import { USER_GUIDE_VERSION } from '@/Data/UserGuide';
import { UserGuideTree } from './UserGuideTree';
import { UserGuideBody } from './UserGuideBody';
import { useUserGuideNav } from './useUserGuideNav';
import { SearchResults } from '../SearchResults';
import type { SearchResultType } from '@/Types/CatTypes';

interface UserGuideDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    onAction?: (action: string) => void;
}

export function UserGuideDrawer({ isVisible, onClose, onAction }: UserGuideDrawerProps) {
    const isMobile = useIsMobile();
    const [tocOpen, setTocOpen] = useState(false);

    const {
        query, setQuery, searchHits, visibleChapters, activeId,
        expandedChapters, expandedSections, toggleChapter, toggleSection,
        jumpTo, bodyScrollRef,
    } = useUserGuideNav(isVisible);

    const handleJump = useCallback((anchorId: string) => {
        jumpTo(anchorId);
        setTocOpen(false);
    }, [jumpTo]);

    const handleClose = useCallback(() => {
        setQuery('');
        setTocOpen(false);
        onClose();
    }, [onClose, setQuery]);

    const searchResults = useMemo<SearchResultType[]>(
        () => searchHits.map(hit => ({
            type: 'guide-section' as const,
            id: `guide:${hit.id}`,
            icon: BookOpenText,
            text: hit.title,
            data: { guideSectionId: hit.id, subtitle: hit.context },
        })),
        [searchHits],
    );

    const headerConfig = useMemo(() => {
        if (!isMobile) {
            return {
                title: 'User Guide',
                hideDefaultClose: true,
                search: {
                    value: query,
                    onChange: setQuery,
                    placeholder: 'Search the guide',
                    dropdown: (
                        <SearchResults
                            results={searchResults}
                            searchTerm={query}
                            onResultClick={(r) => {
                                const id = r.data?.guideSectionId;
                                if (!id) return;
                                setQuery('');
                                handleJump(id);
                            }}
                        />
                    ),
                },
                rightContent: (
                    <HeaderPill>
                        <PillButton icon={X} onClick={handleClose} label="Close" />
                    </HeaderPill>
                ),
            };
        }
        return {
            title: '',
            hideDefaultClose: true,
            rightContent: (
                <div className="flex items-center gap-2">
                    <HeaderPill>
                        <PillButton icon={List} onClick={() => setTocOpen(true)} label="Contents" />
                    </HeaderPill>
                    <HeaderPill>
                        <PillButton icon={X} onClick={handleClose} label="Close" />
                    </HeaderPill>
                </div>
            ),
        };
    }, [isMobile, handleClose, query, setQuery, searchResults, handleJump]);

    return (
        <>
            <BaseDrawer
                desktopPosition="left"
                isVisible={isVisible}
                onClose={handleClose}
                mobilePanel
                searchScope="guide"
                fullHeight="95dvh"
                header={headerConfig}
                glassHeader={isMobile}
                scrollDisabled
            >
                {isMobile ? (
                    <div
                        ref={bodyScrollRef}
                        className="h-full overflow-y-auto"
                        style={{ paddingTop: 'var(--drawer-header-h, 3.5rem)' }}
                    >
                        <UserGuideBody chapters={visibleChapters} isMobile onAction={onAction} />
                        <p className="text-[9pt] text-tertiary text-center pb-10">User Guide · v{USER_GUIDE_VERSION}</p>
                    </div>
                ) : (
                    <div className="h-full flex">
                        <DesktopRail>
                            <div className="flex-1 min-h-0 overflow-y-auto">
                                <UserGuideTree
                                    chapters={visibleChapters}
                                    activeId={activeId}
                                    expandedChapters={expandedChapters}
                                    expandedSections={expandedSections}
                                    onToggleChapter={toggleChapter}
                                    onToggleSection={toggleSection}
                                    onJump={handleJump}
                                />
                            </div>
                        </DesktopRail>
                        <div className="relative flex-1 min-w-0">
                            <div ref={bodyScrollRef} className="h-full overflow-y-auto">
                                <UserGuideBody chapters={visibleChapters} isMobile={false} onAction={onAction} />
                                <p className="text-[9pt] text-tertiary text-center pb-10">User Guide · v{USER_GUIDE_VERSION}</p>
                            </div>
                        </div>
                    </div>
                )}

            {isMobile && (
                <PaneSurface
                    isOpen={tocOpen}
                    onClose={() => setTocOpen(false)}
                    title="Contents"
                    maxHeight={60}
                    zIndex={1200}
                >
                    <div className="pb-2">
                        <UserGuideTree
                            chapters={visibleChapters}
                            activeId={activeId}
                            expandedChapters={expandedChapters}
                            expandedSections={expandedSections}
                            onToggleChapter={toggleChapter}
                            onToggleSection={toggleSection}
                            onJump={handleJump}
                        />
                    </div>
                </PaneSurface>
            )}
            </BaseDrawer>
        </>
    );
}
