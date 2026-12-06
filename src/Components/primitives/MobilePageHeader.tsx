import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { DesktopChrome, PillButton } from '@/Components/primitives/HeaderPill'
import { useShellCard } from '@/Components/primitives/ComponentCard'

export function ConversationTitlePill({ avatar, title, onClick }: {
    avatar: ReactNode
    title: string
    onClick?: () => void
}) {
    const body = (
        <>
            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 flex items-center justify-center">{avatar}</div>
            <span className="text-[11pt] font-semibold text-primary truncate min-w-0">{title}</span>
        </>
    )
    const cls = 'max-w-full min-h-11 inline-flex items-center gap-2 overflow-hidden align-middle'
    return onClick
        ? <button type="button" onClick={onClick} className={`${cls} active:opacity-70 transition-opacity`} aria-label={`${title}, conversation info`}>{body}</button>
        : <div className={cls}>{body}</div>
}

export function ConversationActionsReserve() {
    return <div className="w-[5.625rem] shrink-0" aria-hidden />
}

interface MobilePageHeaderProps {
    onBack?: () => void
    title: ReactNode
    actions?: ReactNode
    className?: string
}

export function MobilePageHeader({ onBack, title, actions, className = '' }: MobilePageHeaderProps) {
    const card = useShellCard()
    const titleNode = typeof title === 'string'
        ? <p className="text-sm font-medium text-primary truncate">{title}</p>
        : title
    const row = (
        <DesktopChrome>
            {onBack && <PillButton icon={ChevronLeft} onClick={onBack} label="Back" />}
            <div className="flex-1 min-w-0 h-11 flex items-center pl-1">{titleNode}</div>
            {actions && <div className="shrink-0 flex items-center">{actions}</div>}
        </DesktopChrome>
    )

    if (!card) {
        return (
            <div className={`shrink-0 px-2.5 py-2 pt-[max(0.5rem,var(--sat,0px))] flex items-center gap-1 ${className}`}>
                {row}
            </div>
        )
    }

    return (
        <div
            {...card.pullHandlers}
            className={`relative shrink-0 flex items-end gap-1 px-2.5 pb-1 cursor-grab ${className}`}
            style={{ height: 48, touchAction: 'none' }}
        >
            <div
                aria-hidden
                className="absolute left-1/2 top-[5px] -ml-[19px] w-[38px] h-[5px] rounded-full bg-tertiary/25"
            />
            {row}
        </div>
    )
}
