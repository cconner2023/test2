import { useCallback, useMemo, useState } from 'react';
import { X, List } from 'lucide-react';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { RailSearchRow } from '@/Components/primitives/RailSearchRow';
import { DesktopRail } from '@/Components/primitives/DesktopRail';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer';
import { Sheet } from '@/Components/primitives/Sheet';
import { useIsMobile } from '@/Hooks/useIsMobile';
import { USER_GUIDE_VERSION } from '@/Data/UserGuide';
import { UserGuideTree } from './UserGuideTree';
import { UserGuideBody } from './UserGuideBody';
import { useUserGuideNav } from './useUserGuideNav';

interface UserGuideDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    onAction?: (action: string) => void;
}

export function UserGuideDrawer({ isVisible, onClose, onAction }: UserGuideDrawerProps) {
    const isMobile = useIsMobile();
    const [tocOpen, setTocOpen] = useState(false);

    const {
        query, setQuery, searching, visibleChapters, activeId,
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

    const headerConfig = useMemo(() => {
        if (!isMobile) {
            return {
                title: 'User Guide',
                hideDefaultClose: true,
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
    }, [isMobile, handleClose]);

    const emptyState = visibleChapters.length === 0 && (
        <p className="text-[10pt] text-tertiary text-center py-16">No sections match “{query}”.</p>
    );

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
                        {emptyState || <UserGuideBody chapters={visibleChapters} isMobile onAction={onAction} />}
                        <p className="text-[9pt] text-tertiary text-center pb-10">User Guide · v{USER_GUIDE_VERSION}</p>
                    </div>
                ) : (
                    <div className="h-full flex">
                        <DesktopRail>
                            <RailSearchRow value={query} onChange={setQuery} placeholder="Search the guide" />
                            <div className="flex-1 min-h-0 overflow-y-auto">
                                <UserGuideTree
                                    chapters={visibleChapters}
                                    activeId={activeId}
                                    expandedChapters={expandedChapters}
                                    expandedSections={expandedSections}
                                    onToggleChapter={toggleChapter}
                                    onToggleSection={toggleSection}
                                    onJump={handleJump}
                                    expandAll={searching}
                                />
                            </div>
                        </DesktopRail>
                        <div className="relative flex-1 min-w-0">
                            <div ref={bodyScrollRef} className="h-full overflow-y-auto">
                                {emptyState || <UserGuideBody chapters={visibleChapters} isMobile={false} onAction={onAction} />}
                                <p className="text-[9pt] text-tertiary text-center pb-10">User Guide · v{USER_GUIDE_VERSION}</p>
                            </div>
                        </div>
                    </div>
                )}

            {isMobile && (
                <Sheet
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
                            expandAll={searching}
                        />
                    </div>
                </Sheet>
            )}
            </BaseDrawer>
        </>
    );
}
