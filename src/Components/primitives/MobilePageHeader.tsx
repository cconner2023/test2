import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { DesktopChrome, PillButton } from '@/Components/primitives/HeaderPill'
import { useShellCard, ShellGrabber, SHELL_ROW_H } from '@/Components/primitives/ComponentCard'
import { HEADER_INSET } from '@/Components/primitives/rowDensity'

export function ConversationTitlePill({ avatar, title, onClick }: {
    avatar: ReactNode
    title: string
    onClick?: () => void
}) {
    const body = (
        <>
            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 flex items-center justify-center">{avatar}</div>
            <span className="text-[13pt] font-semibold text-primary truncate min-w-0">{title}</span>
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
        ? <p className="truncate text-[13pt] font-semibold text-primary">{title}</p>
        : title
    const row = (
        <DesktopChrome>
            {onBack && <PillButton icon={ChevronLeft} onClick={onBack} label="Back" />}
            <div className="flex-1 min-w-0 h-11 flex items-center">{titleNode}</div>
            {actions && <div className="shrink-0 flex items-center">{actions}</div>}
        </DesktopChrome>
    )

    if (!card) {
        return (
            <div className={`shrink-0 ${HEADER_INSET} py-2 pt-[max(0.5rem,var(--sat,0px))] flex items-center gap-1 ${className}`}>
                {row}
            </div>
        )
    }

    return (
        <div
            {...card.pullHandlers}
            className={`relative shrink-0 flex items-end gap-1 ${HEADER_INSET} pb-1 cursor-grab ${className}`}
            style={{ height: SHELL_ROW_H, touchAction: 'none' }}
        >
            <ShellGrabber />
            {row}
        </div>
    )
}
