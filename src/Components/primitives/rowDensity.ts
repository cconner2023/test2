import { useIsMobile } from '../../Hooks/useIsMobile'

export interface RowDensity {
    isMobile: boolean
    label: string
    pad: string
    inset: string
    insetL: string
    indentPad: string
    press: string
    iconSize: number
    trailingInset: string
}

const MOBILE: RowDensity = {
    isMobile: true,
    label: 'text-sm',
    pad: 'pl-(--inset-l) pr-(--inset-r) py-3.5',
    inset: 'pl-(--inset-l) pr-(--inset-r)',
    insetL: 'pl-(--inset-l)',
    indentPad: 'pl-16 pr-(--inset-r) py-3',
    press: 'active:scale-95',
    iconSize: 18,
    trailingInset: 'pr-[27px]',
}

const DESKTOP: RowDensity = {
    isMobile: false,
    label: 'text-[10pt]',
    pad: 'pl-(--inset-l) pr-(--inset-r) py-2.5',
    inset: 'pl-(--inset-l) pr-(--inset-r)',
    insetL: 'pl-(--inset-l)',
    indentPad: 'pl-11 pr-(--inset-r) py-2',
    press: '',
    iconSize: 16,
    trailingInset: 'pr-5',
}

export function useRowDensity(): RowDensity {
    return useIsMobile() ? MOBILE : DESKTOP
}

export const HEADER_INSET = 'px-4 md:px-3'

export const INSET = 'pl-(--inset-l) pr-(--inset-r)'

export const INSET_L = 'pl-(--inset-l)'

export const INSET_SCOPE_ICON = '[--inset-l:32px] md:[--inset-l:24px] [--inset-r:32px] md:[--inset-r:24px]'

export const INSET_SCOPE_TITLE = '[--inset-l:16px] md:[--inset-l:12px] [--inset-r:32px] md:[--inset-r:24px]'

const INSET_SCOPE_ICON_BARE = '[--inset-l:32px] md:[--inset-l:24px] [--inset-r:16px] md:[--inset-r:12px]'

const INSET_SCOPE_TITLE_BARE = '[--inset-l:16px] md:[--inset-l:12px] [--inset-r:16px] md:[--inset-r:12px]'

export function insetScope(leading: boolean, trailing = true): string {
    if (trailing) return leading ? INSET_SCOPE_ICON : INSET_SCOPE_TITLE
    return leading ? INSET_SCOPE_ICON_BARE : INSET_SCOPE_TITLE_BARE
}

export const ROW_META = 'text-[9pt] text-tertiary'

export const CARD_EMPTY = 'text-[10pt] text-tertiary'
