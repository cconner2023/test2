import type { ReactNode } from 'react'


export function SettingsPage({ children, className = '', split = true }: { children: ReactNode; className?: string; split?: boolean }) {
    return (
        <div className={`overflow-y-auto @container/page ${className}`}>
            <div className={`flex flex-col gap-6 px-5 pb-4 pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)] @4xl/page:px-8 @4xl/page:pb-8 ${
                split ? '@4xl/page:grid @4xl/page:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @4xl/page:items-start @4xl/page:gap-8' : ''
            }`}>
                {children}
            </div>
        </div>
    )
}

export function SettingsColumn({ children }: { children: ReactNode }) {
    return <div className="contents @4xl/page:flex @4xl/page:flex-col @4xl/page:gap-6 @4xl/page:min-w-0">{children}</div>
}

export function SettingsSpan({ children }: { children: ReactNode }) {
    return <div className="@4xl/page:col-span-2">{children}</div>
}

export function TileGrid({ children, className = '', spacing = 'rows' }: { children: ReactNode; className?: string; spacing?: 'rows' | 'cards' }) {
    const gap = spacing === 'cards' ? 'gap-2' : 'gap-1 @lg/tiles:gap-x-2'
    return (
        <div className="@container/tiles">
            <div className={`grid ${gap} @lg/tiles:grid-cols-2 @3xl/tiles:grid-cols-3 ${className}`}>
                {children}
            </div>
        </div>
    )
}
