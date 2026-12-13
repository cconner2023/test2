import { useIsMobile } from '../../Hooks/useIsMobile'

export interface RowDensity {
    isMobile: boolean
    label: string
    pad: string
    indentPad: string
    press: string
    iconSize: number
    trailingInset: string
}

const MOBILE: RowDensity = {
    isMobile: true,
    label: 'text-sm',
    pad: 'px-4 py-3.5',
    indentPad: 'pl-16 pr-4 py-3',
    press: 'active:scale-95',
    iconSize: 18,
    trailingInset: 'pr-[27px]',
}

const DESKTOP: RowDensity = {
    isMobile: false,
    label: 'text-[10pt]',
    pad: 'px-4 py-2.5',
    indentPad: 'pl-11 pr-4 py-2',
    press: '',
    iconSize: 16,
    trailingInset: 'pr-5',
}

export function useRowDensity(): RowDensity {
    return useIsMobile() ? MOBILE : DESKTOP
}

export const ROW_META = 'text-[9pt] text-tertiary'

export const CARD_EMPTY = 'text-[10pt] text-tertiary'
