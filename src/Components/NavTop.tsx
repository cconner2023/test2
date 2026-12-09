// NavTop.tsx - Simplified version with grouped props
import { X, ChevronLeft, ChevronDown, Info, MessageSquare, Upload, Search } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useSpring, animated } from '@react-spring/web';
import type { NavTopProps } from "../Types/NavTopTypes";
import { useAuth } from "../Hooks/useAuth";
import { useTotalUnread } from "../stores/useMessagingStore";
import { useFeatureVotesStore, selectHasUnvotedActiveCycle } from "../stores/useFeatureVotesStore";
import { useShellSearchStore } from "../stores/useShellSearchStore";

export function NavTop({ search, import: importProps, actions, ui }: NavTopProps) {
    const { isAuthenticated } = useAuth()
    const shellSearch = useShellSearchStore(s => s.takeover)
    const totalUnread = useTotalUnread()
    const hasUnvotedCycle = useFeatureVotesStore(selectHasUnvotedActiveCycle)

    // Destructure grouped props for cleaner usage
    const {
        searchInput,
        onSearchChange,
        onSearchFocus,
        onSearchClear,
        onSearchCollapse,
        searchInputRef,
        isSearchExpanded = false,
        onSearchExpandToggle,
    } = search

    const {
        onBackClick,
        onMenuClick,
        onInfoClick,
        onMessagesClick,
        onSearchClick,
        onSearchClose,
    } = actions

    const {
        showBack = false,
        dynamicTitle,
        isMobile,
        isAlgorithmView = false,
        rightSlot,
        searchDropdown,
        mobileSearchOpen = false,
        shell,
    } = ui

    const takeover = isMobile ? shellSearch : null

    // Refs and computed values
    const internalInputRef = useRef<HTMLInputElement>(null);
    const inputRef = searchInputRef || internalInputRef;
    const hasSearchInput = searchInput.trim().length > 0;

    // Desktop results dropdown — open while typing/focused, dismissed by an
    // outside click or Escape without discarding the query.
    const desktopSearchRef = useRef<HTMLDivElement>(null);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    useEffect(() => {
        if (!dropdownOpen) return;
        const onDown = (e: PointerEvent) => {
            if (!desktopSearchRef.current?.contains(e.target as Node)) setDropdownOpen(false);
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [dropdownOpen]);
    // A pick clears the query upstream — close with it.
    useEffect(() => { if (!hasSearchInput) setDropdownOpen(false); }, [hasSearchInput]);

    // Mobile-specific UI flags
    const shouldShowInfoButton = isMobile && isAlgorithmView && !isSearchExpanded && !shell;

    // Desktop back button spring: animates maxWidth to prevent layout push
    const desktopBackSpring = useSpring({
        maxWidth: showBack ? 150 : 0,
        opacity: showBack ? 1 : 0,
        scale: showBack ? 1 : 0.95,
        gap: showBack ? 8 : 0,
        config: { tension: 260, friction: 24 },
    });

    // Import opens the app-level import pane (ImportResultPopover entry stage).
    const { onImportExpandToggle } = importProps ?? {};

    const isAnyExpanded = isSearchExpanded;
    const mobileFade = isMobile ? `transition-opacity duration-200 ${mobileSearchOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'}` : '';

    // Focus input when mobile search expands
    useEffect(() => {
        if (isSearchExpanded && inputRef.current) {
            inputRef.current.focus();
        }
    }, [isSearchExpanded, inputRef]);

    // Handle search input focus
    const handleSearchFocus = () => {
        if (!isSearchExpanded && onSearchExpandToggle) {
            onSearchExpandToggle();
        }
        onSearchFocus?.();
    };

    // Handle clear search - unified for both mobile and desktop
    const handleClearSearch = (shouldCollapse = false) => {
        onSearchChange("");
        onSearchClear?.();

        if (shouldCollapse) {
            onSearchCollapse?.();
        } else {
            inputRef.current?.focus();
        }
    };

    const BUTTON_CLASSES = {
        desktop: "h-8 flex items-center justify-center px-3 lg:px-4 py-1.5 bg-themewhite2 hover:bg-themewhite rounded-full active:scale-95 transition-all duration-300"
    };

    return (
        <div className={`flex items-center h-full w-full px-2 md:pl-4 transition-all duration-300 md:bg-themewhite bg-transparent relative`}>
            {/* Left section: buttons - hidden when mobile search is expanded */}
            {(!isMobile || !isAnyExpanded) && (
                <div className={`flex items-center shrink-0 ${mobileFade}`}>
                    {/* Mobile: Back + Avatar button crossfade */}
                    {isMobile && (
                        <div className="flex items-center pl-1">
                                <button
                                    onClick={onMenuClick}
                                    className="group relative w-[3rem] h-[3rem] flex flex-col items-center justify-center gap-[5px] active:scale-95 transition-transform"
                                    aria-label="Open menu"
                                >
                                    <i className="block h-[1.8px] w-[18px] rounded-full bg-primary" />
                                    <i className="block h-[1.8px] w-[11px] ml-[7px] rounded-full bg-primary transition-all duration-300 group-hover:w-[18px] group-hover:ml-0" />
                                    {(hasUnvotedCycle || (isAuthenticated && totalUnread > 0)) && (
                                        <span className="absolute top-2 right-1.5 w-2 h-2 rounded-full bg-themeredred ring-2 ring-themewhite" aria-label={totalUnread > 0 ? 'Unread messages' : 'New in settings'} />
                                    )}
                                </button>
                                <div className={`transition-all duration-300 ease-out overflow-hidden flex items-center justify-center ${showBack ? 'w-[3rem] opacity-100' : 'w-0 opacity-0'}`}>
                                    <button
                                        onClick={onBackClick}
                                        tabIndex={showBack ? 0 : -1}
                                        className={`w-[3rem] h-[3rem] shrink-0 rounded-full flex items-center justify-center text-primary active:scale-95 transition-all duration-200 ${showBack ? '' : 'pointer-events-none'}`}
                                        aria-label="Go back"
                                        title="Go back"
                                    >
                                        <ChevronLeft style={{ width: 22, height: 22 }} />
                                    </button>
                                </div>
                        </div>
                    )}

                    {/* Desktop: Back. The avatar lives in NavRail. */}
                    {!isMobile && (
                        <div className="flex justify-center items-center shrink-0 gap-2">
                            <animated.div
                                className="overflow-hidden shrink-0"
                                style={{
                                    maxWidth: desktopBackSpring.maxWidth,
                                    marginRight: desktopBackSpring.gap,
                                    opacity: desktopBackSpring.opacity,
                                    transform: desktopBackSpring.scale.to(s => `scale(${s})`),
                                    pointerEvents: showBack ? 'auto' : 'none',
                                }}
                            >
                                <button
                                    onClick={onBackClick}
                                    className={`${BUTTON_CLASSES.desktop} whitespace-nowrap`}
                                    aria-label="Go back"
                                    title="Go back"
                                >
                                    <ChevronLeft className="w-4 h-4 stroke-themeblue1" />
                                    <span className="hidden lg:inline text-[10pt] text-primary ml-2">
                                        Back
                                    </span>
                                </button>
                            </animated.div>
                        </div>
                    )}
                </div>
            )}

            {isMobile && !isAnyExpanded && (
                <div className={`flex-1 min-w-0 pl-0.5 pr-2 ${mobileFade}`}>
                    {shell ? (
                        <button
                            type="button"
                            onClick={shell.onClose}
                            className="flex items-center gap-1 max-w-full min-h-[3rem] text-left active:opacity-70"
                            aria-label={`Close ${shell.title}`}
                        >
                            <span className="truncate text-[10.5pt] font-semibold text-primary">{shell.title}</span>
                            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-primary opacity-55 animate-fadeIn" />
                        </button>
                    ) : (
                        <div className="flex items-center min-h-[3rem]">
                            <span className="truncate text-[10.5pt] font-semibold text-primary">
                                {dynamicTitle || 'ADTMC'}
                            </span>
                        </div>
                    )}
                </div>
            )}

            {/* Search Container - mobile only */}
            {isMobile && (
                <div className={`flex items-center min-w-0 ${isAnyExpanded ? 'flex-1' : 'shrink-0 justify-end'}`}>
                    {/* Mobile collapsed: messages + info buttons, with mode-scoped rightSlot tacked into the same pill */}
                    {!isAnyExpanded && (
                        <div className="flex items-center justify-end h-full">
                            <div className={`flex items-center ${mobileFade}`}>
                                <div className={`
                                    transition-all duration-300 ease-out overflow-hidden
                                    ${shouldShowInfoButton ? 'w-[3rem] opacity-100' : 'w-0 opacity-0'}
                                    flex items-center justify-center
                                `}>
                                    {shouldShowInfoButton && (
                                        <button
                                            onClick={onInfoClick}
                                            className="w-[3rem] h-[3rem] rounded-full flex items-center justify-center text-primary active:scale-95 transition-all duration-200"
                                            aria-label="Info"
                                            title="Info"
                                        >
                                            <Info style={{ width: 20, height: 20 }} />
                                        </button>
                                    )}
                                </div>

                                {rightSlot}
                            </div>
                            {onSearchClick && <div className="w-[3rem] h-[3rem] ml-1 shrink-0" />}
                        </div>
                    )}
                </div>
            )}

            {isMobile && onSearchClick && (
                <div className="absolute inset-y-0 left-2 right-2 flex items-center gap-1 pointer-events-none">
                    <div
                        className={`flex-1 min-w-0 flex items-center h-[3rem] rounded-full bg-themewhite border border-themeblue3/20 shadow-xs focus-within:border-themeblue1/40 transition-[clip-path,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${mobileSearchOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
                        style={{ clipPath: mobileSearchOpen ? 'inset(0 0 0 0 round 9999px)' : 'inset(0 50% 0 50% round 9999px)' }}
                    >
                        {takeover?.fieldNode ? (
                            <div className="flex-1 min-w-0 h-full flex items-center px-3">{takeover.fieldNode}</div>
                        ) : (
                            <input
                                ref={inputRef}
                                type="search"
                                enterKeyHint={takeover ? 'search' : undefined}
                                placeholder={takeover?.placeholder ?? "Search"}
                                value={takeover ? takeover.value : searchInput}
                                tabIndex={mobileSearchOpen ? 0 : -1}
                                aria-label={takeover?.placeholder ?? "Search"}
                                onChange={(e) => (takeover ? takeover.onChange(e.target.value) : onSearchChange(e.target.value))}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && takeover?.onSubmit) {
                                        e.preventDefault()
                                        takeover.onSubmit()
                                        return
                                    }
                                    if (e.key !== 'Escape') return
                                    if (takeover) {
                                        if (takeover.value.trim()) takeover.onChange('')
                                        else onSearchClose?.()
                                        return
                                    }
                                    if (hasSearchInput) onSearchChange('')
                                    else onSearchClose?.()
                                }}
                                className="flex-1 min-w-0 h-full bg-transparent outline-none text-sm text-primary placeholder:text-tertiary px-4 [&::-webkit-search-cancel-button]:hidden"
                            />
                        )}
                        {takeover?.onClear && (
                            <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={takeover.onClear}
                                className="shrink-0 w-10 h-10 mr-1 rounded-full flex items-center justify-center text-tertiary active:scale-95"
                                aria-label="Leave entry mode"
                            >
                                <X style={{ width: 18, height: 18 }} />
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onMouseDown={(e) => { if (mobileSearchOpen) e.preventDefault() }}
                        onClick={() => {
                            if (mobileSearchOpen) {
                                inputRef.current?.blur()
                                onSearchClose?.()
                                return
                            }
                            inputRef.current?.focus()
                            onSearchClick()
                        }}
                        className={`relative w-[3rem] h-[3rem] shrink-0 rounded-full flex items-center justify-center pointer-events-auto active:scale-95 transition-colors duration-300 ${mobileSearchOpen ? 'bg-tertiary/10 text-tertiary' : 'text-primary'}`}
                        aria-label={mobileSearchOpen ? 'Close search' : 'Search'}
                    >
                        <Search
                            className={`absolute transition-[opacity,transform] duration-200 ${mobileSearchOpen ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100'}`}
                            style={{ width: 20, height: 20 }}
                        />
                        <X
                            className={`absolute transition-[opacity,transform] duration-200 ${mobileSearchOpen ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-50'}`}
                            style={{ width: 18, height: 18 }}
                        />
                    </button>
                </div>
            )}

            {/* Desktop: Search + Import + Messages — wrapped so import overlay covers search area */}
            {!isMobile && (
                <div className="flex-1 min-w-0 flex items-center gap-2 ml-4 mr-2 relative">
                    {/* Persistent search input + anchored results dropdown */}
                    <div ref={desktopSearchRef} className="flex-1 min-w-0 relative">
                        <div className="flex items-center w-full rounded-full border border-themeblue3/20 shadow-xs focus-within:border-themeblue1/40 focus-within:bg-themewhite2 bg-themewhite transition-all duration-300">
                            <input
                                ref={inputRef}
                                type="search"
                                placeholder="Search"
                                value={searchInput}
                                onChange={(e) => { onSearchChange(e.target.value); setDropdownOpen(true); }}
                                onFocus={() => { handleSearchFocus(); setDropdownOpen(true); }}
                                onKeyDown={(e) => { if (e.key === 'Escape') { setDropdownOpen(false); inputRef.current?.blur(); } }}
                                className="text-tertiary bg-transparent outline-none text-sm w-full px-4 py-1.5 rounded-full min-w-0 [&::-webkit-search-cancel-button]:hidden"
                            />
                        </div>
                        {dropdownOpen && hasSearchInput && searchDropdown && (
                            <div className="absolute left-0 right-0 top-full mt-2 z-40">
                                {searchDropdown}
                            </div>
                        )}
                    </div>
                    {hasSearchInput && (
                        <button
                            type="button"
                            onClick={() => handleClearSearch(false)}
                            className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themewhite2 border border-themeblue1/30 text-tertiary hover:text-primary focus:outline-none active:scale-95 transition-all duration-300"
                            aria-label="Clear search"
                            title="Clear search"
                        >
                            <X style={{ width: 20, height: 20 }} />
                        </button>
                    )}

                    {/* Import button */}
                    <button
                        onClick={onImportExpandToggle}
                        className={`${BUTTON_CLASSES.desktop} shrink-0`}
                        aria-label="Import note"
                        title="Import note"
                    >
                        <Upload className="w-4 h-4 stroke-themeblue1" />
                        <span className="hidden lg:inline text-[10pt] text-tertiary ml-2">
                            Import
                        </span>
                    </button>

                    {/* Mode-scoped slot (e.g. TC3 chrome) — sits next to Import */}
                    {rightSlot && (
                        <div className="flex items-center gap-0.5 shrink-0">
                            {rightSlot}
                        </div>
                    )}

                    {/* Messages — gated on auth, with unread badge */}
                    {isAuthenticated && (
                        <button
                            onClick={onMessagesClick}
                            className={`${BUTTON_CLASSES.desktop} relative shrink-0`}
                            aria-label="Messages"
                            title="Messages"
                        >
                            <MessageSquare className="w-4 h-4 stroke-themeblue1" />
                            {totalUnread > 0 && (
                                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-themeredred text-white text-[9pt] font-bold leading-none">
                                    {totalUnread > 99 ? '99+' : totalUnread}
                                </span>
                            )}
                        </button>
                    )}

                </div>
            )}
        </div>
    );
}
