import { useMemo } from 'react';
import { PANEL_TARGET, type SettingsItem } from './SettingsTypes';
import { DesktopRail } from '@/Components/primitives/DesktopRail';
import { useAuth } from '../../Hooks/useAuth';
import type { MainSettingsPanelProps } from './MainSettingsPanel';
import { ListGroupLabel } from '@/Components/primitives/Section';

type Option = Extract<SettingsItem, { type: 'option' }>;

export function SettingsRail({
    settingsOptions,
    onItemClick,
    onProfileClick,
    isConnected,
    activeId,
}: MainSettingsPanelProps) {
    const { isAuthenticated } = useAuth();

    const profileLabel = isAuthenticated ? 'Profile' : 'Sign In';

    const { topItems, sections } = useMemo(() => {
        const top: Option[] = [];
        const secs: { label: string; items: Option[] }[] = [];
        let current: { label: string; items: Option[] } | null = null;
        for (const item of settingsOptions) {
            if (item.type === 'header') {
                current = { label: item.label, items: [] };
                secs.push(current);
            } else if (!item.disabled) {
                if (current) current.items.push(item);
                else top.push(item);
            }
        }
        return { topItems: top, sections: secs.filter((s) => s.items.length > 0) };
    }, [settingsOptions]);

    const row = (key: string, label: string, active: boolean, onClick: () => void, trailing?: React.ReactNode) => (
        <button
            key={key}
            type="button"
            onClick={onClick}
            className={`flex items-center gap-2 w-full py-2 px-4 text-left transition-all active:scale-[0.98] ${
                active ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3' : 'hover:bg-secondary/5'
            }`}
        >
            <span className="flex-1 min-w-0 text-[10pt] font-medium truncate text-primary">{label}</span>
            {trailing}
        </button>
    );

    const renderOption = (item: Option) => row(
        item.key ?? String(item.id),
        item.label,
        activeId != null && PANEL_TARGET[item.id] === activeId && (item.activeWhen ?? true),
        () => { item.action(); onItemClick(item.id); },
        <>
            {item.badge != null && item.badge > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-themeblue2 text-white text-[8.5pt] font-semibold flex items-center justify-center shrink-0">
                    {item.badge > 99 ? '99+' : item.badge}
                </span>
            )}
            {item.dot && <span className="w-2 h-2 rounded-full bg-themeredred shrink-0" aria-label="New" />}
        </>,
    );

    return (
        <DesktopRail>
            <div className="flex-1 min-h-0 overflow-y-auto py-1">
                {row('profile', profileLabel, activeId === 'user-profile', onProfileClick)}
                {topItems.map(renderOption)}
                {sections.map((section) => (
                    <div key={section.label}>
                        <ListGroupLabel>{section.label}</ListGroupLabel>
                        {section.items.map(renderOption)}
                    </div>
                ))}
            </div>
            <div className="shrink-0 px-4 py-2.5 border-t border-tertiary/10 flex items-center justify-between">
                <span className="text-[9pt] text-tertiary">Version {__APP_VERSION__}</span>
                <span className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-themegreen' : 'bg-tertiary/40'}`} />
                    <span className={`text-[9pt] font-medium ${isConnected ? 'text-themegreen' : 'text-tertiary'}`}>
                        {isConnected ? 'Connected' : 'Offline'}
                    </span>
                </span>
            </div>
        </DesktopRail>
    );
}
