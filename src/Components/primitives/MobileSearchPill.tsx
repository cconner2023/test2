/**
 * THE mobile collapsing search bar — the third of the app's three search
 * styles (the others are NavTop's desktop pill and HeaderSearch, the same pill
 * in a drawer header; don't add a fourth). A round Search button that expands a pill-shaped field beside
 * itself, used where a full-screen mobile panel covers the main search and the
 * query has to scope to that panel instead.
 *
 * The input stays MOUNTED while collapsed (opacity 0, tabIndex -1) so the
 * toggle can focus it synchronously inside the tap gesture — iOS Safari raises
 * the keyboard only for in-gesture focus. Escape clears, then closes.
 */
import { Search, X } from 'lucide-react'
import { useRef } from 'react'
import { HeaderPill } from '@/Components/primitives/HeaderPill'

interface MobileSearchPillProps {
    value: string
    onChange: (value: string) => void
    open: boolean
    onOpen: () => void
    onClose: () => void
    placeholder?: string
    /** Accessible name for the toggle while collapsed. */
    label?: string
    className?: string
}

export function MobileSearchPill({
    value,
    onChange,
    open,
    onOpen,
    onClose,
    placeholder = 'Search',
    label = 'Search',
    className = '',
}: MobileSearchPillProps) {
    const inputRef = useRef<HTMLInputElement>(null)
    const hasValue = value.trim().length > 0

    return (
        <div className={`flex-1 min-w-0 flex items-center gap-2 justify-end ${className}`}>
            <div
                className={`flex-1 min-w-0 flex items-center h-[2.75rem] rounded-full bg-themewhite border border-themeblue3/20 shadow-xs focus-within:border-themeblue1/40 transition-[clip-path,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
                style={{ clipPath: open ? 'inset(0 0 0 0 round 9999px)' : 'inset(0 50% 0 50% round 9999px)' }}
            >
                <input
                    ref={inputRef}
                    type="search"
                    enterKeyHint="search"
                    placeholder={placeholder}
                    value={value}
                    tabIndex={open ? 0 : -1}
                    aria-label={placeholder}
                    onChange={e => onChange(e.target.value)}
                    onKeyDown={e => {
                        if (e.key !== 'Escape') return
                        if (hasValue) onChange('')
                        else onClose()
                    }}
                    className="flex-1 min-w-0 h-full bg-transparent outline-none text-sm text-primary placeholder:text-tertiary px-4 [&::-webkit-search-cancel-button]:hidden"
                />
            </div>
            <HeaderPill>
                <button
                    type="button"
                    onMouseDown={e => { if (open) e.preventDefault() }}
                    onClick={() => {
                        if (open) {
                            inputRef.current?.blur()
                            onClose()
                            return
                        }
                        inputRef.current?.focus()
                        onOpen()
                    }}
                    className={`relative w-[2.75rem] h-[2.75rem] shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-colors duration-300 ${open ? 'text-tertiary' : 'text-primary'}`}
                    aria-label={open ? 'Close search' : label}
                    title={open ? 'Close search' : label}
                >
                    <Search
                        className={`absolute transition-[opacity,transform] duration-200 ${open ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100'}`}
                        style={{ width: 20, height: 20 }}
                    />
                    <X
                        className={`absolute transition-[opacity,transform] duration-200 ${open ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-50'}`}
                        style={{ width: 18, height: 18 }}
                    />
                </button>
            </HeaderPill>
        </div>
    )
}
