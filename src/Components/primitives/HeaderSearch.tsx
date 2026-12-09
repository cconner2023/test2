import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'

export interface HeaderSearchConfig {
    value: string
    onChange: (value: string) => void
    placeholder?: string
    onSubmit?: () => void
    dropdown?: ReactNode
    open?: boolean
    onOpenChange?: (open: boolean) => void
    inputRef?: Ref<HTMLInputElement>
    className?: string
    fieldNode?: ReactNode
    onClear?: () => void
}

export function HeaderSearch({
    value,
    onChange,
    placeholder = 'Search',
    onSubmit,
    dropdown,
    open,
    onOpenChange,
    inputRef,
    className = '',
    fieldNode,
    onClear,
}: HeaderSearchConfig) {
    const wrapRef = useRef<HTMLDivElement>(null)
    const localInput = useRef<HTMLInputElement | null>(null)
    const setInput = (node: HTMLInputElement | null) => {
        localInput.current = node
        if (typeof inputRef === 'function') inputRef(node)
        else if (inputRef) (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = node
    }

    const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
    const isOpen = open ?? uncontrolledOpen
    const setOpen = (next: boolean) => {
        if (open === undefined) setUncontrolledOpen(next)
        onOpenChange?.(next)
    }
    const hasValue = value.trim().length > 0
    const showClear = onClear ? true : hasValue

    useEffect(() => {
        if (!isOpen) return
        const onDown = (e: PointerEvent) => {
            if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
        }
        document.addEventListener('pointerdown', onDown)
        return () => document.removeEventListener('pointerdown', onDown)
    }, [isOpen])

    useEffect(() => { if (!hasValue && open === undefined) setUncontrolledOpen(false) }, [hasValue, open])

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Escape') {
            setOpen(false)
            localInput.current?.blur()
            return
        }
        if (e.key === 'Enter' && onSubmit) {
            e.preventDefault()
            onSubmit()
        }
    }

    return (
        <div ref={wrapRef} className={`relative flex items-center gap-2 min-w-0 ${className}`}>
            <div
                className="flex items-center flex-1 min-w-0 rounded-full border border-themeblue3/20 shadow-xs bg-themewhite focus-within:border-themeblue1/40 focus-within:bg-themewhite2 transition-all duration-300"
                onFocusCapture={() => setOpen(true)}
            >
                <Search size={16} className="ml-3 shrink-0 text-tertiary pointer-events-none" />
                {fieldNode ?? <input
                    ref={setInput}
                    type="search"
                    enterKeyHint="search"
                    value={value}
                    placeholder={placeholder}
                    aria-label={placeholder}
                    onChange={(e) => { onChange(e.target.value); setOpen(true) }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={handleKeyDown}
                    className="flex-1 min-w-0 bg-transparent outline-none text-sm text-tertiary placeholder:text-tertiary px-3 py-1.5 rounded-full [&::-webkit-search-cancel-button]:hidden"
                />}
            </div>
            {showClear && (
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                        if (onClear) { onClear(); return }
                        onChange('')
                        setOpen(false)
                        localInput.current?.focus()
                    }}
                    className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themewhite2 border border-themeblue1/30 text-tertiary hover:text-primary active:scale-95 transition-all duration-300"
                    aria-label="Clear search"
                    title="Clear search"
                >
                    <X style={{ width: 18, height: 18 }} />
                </button>
            )}
            {isOpen && dropdown && (
                <div className="absolute left-0 right-0 top-full mt-2 z-40">{dropdown}</div>
            )}
        </div>
    )
}
