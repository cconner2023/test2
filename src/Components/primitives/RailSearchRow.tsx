import { Settings } from 'lucide-react'
import type { KeyboardEvent, ReactNode, Ref } from 'react'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { SearchCancelButton } from '@/Components/primitives/SearchDropdown'

/**
 * THE left-pane search row. Every split-view left rail (Messaging, Tracking
 * Board, Calendar, Map, Property, Settings, Supervisor, Admin, User Guide,
 * Library) renders its search through this — one spacing, one input variant, no
 * per-caller wrappers. Callers pass search props, not a node, so the field
 * can't drift. Sits inside DesktopRail (the shared 280px container). The bare gear renders only when `onSettings` is given;
 * `active` fills it while its popover is open (Map).
 *
 * A rail that searches as you type (Library) passes `onFocus` / `onKeyDown`,
 * `onCancel` (which swaps the field's clear X for the round cancel, as in the
 * mobile template) and `dropdown` — the results card, positioned by this row so
 * no caller re-derives the anchor. `rowRef` covers the row AND its dropdown, for
 * a click-outside that must not fire on the results.
 *
 * The other two search styles are NavTop's desktop pill and the mobile
 * global overlay (MobileGlobalSearch, with MobileSearchPill where a panel
 * covers it) — don't add a fourth.
 */
export function RailSearchRow({
    value,
    onChange,
    onSubmit,
    placeholder,
    onSettings,
    settingsLabel,
    active = false,
    inputRef,
    rowRef,
    onFocus,
    onKeyDown,
    onCancel,
    dropdown,
}: {
    value: string
    onChange: (value: string) => void
    onSubmit?: () => void
    placeholder?: string
    onSettings?: () => void
    settingsLabel?: string
    active?: boolean
    inputRef?: Ref<HTMLInputElement>
    rowRef?: Ref<HTMLDivElement>
    onFocus?: () => void
    onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
    onCancel?: () => void
    dropdown?: ReactNode
}) {
    return (
        <div ref={rowRef} className={`shrink-0 px-3 py-2 ${dropdown ? 'relative z-30' : ''}`}>
            <div className="flex items-center gap-1.5">
                <SearchInput
                    ref={inputRef}
                    value={value}
                    onChange={onChange}
                    onSubmit={onSubmit}
                    onFocus={onFocus}
                    onKeyDown={onKeyDown}
                    placeholder={placeholder}
                    hideClear={!!onCancel}
                    className="flex-1 min-w-0"
                />
                {onCancel && <SearchCancelButton onClick={onCancel} />}
                {onSettings && (
                    <button
                        type="button"
                        onClick={onSettings}
                        className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                            active ? 'bg-themeblue3 text-white' : 'text-tertiary hover:text-primary'
                        }`}
                        aria-label={settingsLabel}
                        title={settingsLabel}
                    >
                        <Settings className="w-4 h-4" />
                    </button>
                )}
            </div>
            {dropdown && <div className="absolute left-3 right-3 top-full z-40">{dropdown}</div>}
        </div>
    )
}
