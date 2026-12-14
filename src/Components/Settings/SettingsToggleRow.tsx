import { RefreshCw, type LucideIcon } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { useRowDensity, ROW_META } from '@/Components/primitives/rowDensity';
import { ToggleSwitch } from './ToggleSwitch';


export type SettingsRowTone = 'default' | 'neutral' | 'danger' | 'danger-quiet';

interface SettingsRowProps {
    icon?: LucideIcon;
    label: ReactNode;
    subtitle?: ReactNode;
    on?: boolean;
    tone?: SettingsRowTone;
    onClick?: () => void;
    trailing?: ReactNode;
    busy?: boolean;
    indent?: boolean;
    divided?: boolean;
    onColor?: string;
    onBg?: string;
    className?: string;
    ref?: Ref<HTMLButtonElement>;
}

export function SettingsRow({
    icon: Icon,
    label,
    subtitle,
    on = true,
    tone = 'default',
    onClick,
    trailing,
    busy = false,
    indent = false,
    divided = false,
    onColor = 'text-themeblue2',
    onBg = 'bg-themeblue2/15',
    className = '',
    ref,
}: SettingsRowProps) {
    const d = useRowDensity();
    const danger = tone === 'danger' || tone === 'danger-quiet';

    const iconTone =
        tone === 'danger' ? 'text-themeredred'
            : tone === 'danger-quiet' ? 'text-themeredred/60'
                : tone === 'neutral' ? 'text-tertiary'
                    : on ? onColor : 'text-tertiary';
    const iconBg =
        tone === 'danger' ? 'bg-themeredred/10'
            : tone === 'danger-quiet' ? 'bg-themeredred/5'
                : tone === 'neutral' ? 'bg-tertiary/10'
                    : on ? onBg : 'bg-tertiary/10';
    const labelTone =
        tone === 'danger' ? 'text-themeredred'
            : tone === 'danger-quiet' ? 'text-themeredred/60'
                : on ? 'text-primary' : 'text-tertiary';

    const border = divided ? 'border-t border-tertiary/10' : '';
    const interactive = onClick && !busy
        ? `cursor-pointer ${danger ? 'hover:bg-themeredred/5' : 'hover:bg-themeblue2/5'} ${d.press}`
        : '';
    const pad = indent ? `${d.indentPad} bg-tertiary/5` : d.pad;

    const body = (
        <>
            {Icon && (d.isMobile ? (
                <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${iconBg}`}>
                    <Icon size={d.iconSize} className={iconTone} />
                </span>
            ) : (
                <span className="w-5 shrink-0 flex items-center justify-center">
                    <Icon size={d.iconSize} className={iconTone} />
                </span>
            ))}
            <span className="flex-1 min-w-0 text-left">
                <span className={`block truncate font-medium ${d.label} ${labelTone}`}>
                    {label}
                </span>
                {subtitle != null && (
                    <span className={`block ${ROW_META} mt-0.5`}>{subtitle}</span>
                )}
            </span>
            {busy ? <RefreshCw size={16} className="shrink-0 animate-spin text-tertiary" /> : trailing}
        </>
    );

    const classes = `flex items-center gap-3 w-full transition-all ${pad} ${border} ${interactive} ${className}`;

    return onClick && !busy
        ? <button ref={ref} type="button" onClick={onClick} className={classes}>{body}</button>
        : <div className={classes}>{body}</div>;
}

interface SettingsToggleRowProps {
    icon?: LucideIcon;
    label: ReactNode;
    subtitle?: ReactNode;
    checked: boolean;
    onChange: () => void;
    busy?: boolean;
    divided?: boolean;
    card?: boolean;
    activeColor?: string;
    activeBg?: string;
}

export const SettingsToggleRow = ({
    icon,
    label,
    subtitle,
    checked,
    onChange,
    busy = false,
    divided = false,
    card = false,
    activeColor,
    activeBg,
}: SettingsToggleRowProps) => (
    <SettingsRow
        icon={icon}
        label={label}
        subtitle={subtitle}
        on={checked}
        onClick={onChange}
        busy={busy}
        divided={divided}
        onColor={activeColor}
        onBg={activeBg}
        className={card ? 'rounded-xl bg-themewhite2' : ''}
        trailing={<ToggleSwitch checked={checked} />}
    />
);
