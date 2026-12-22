import { useTheme, type ThemeName, type ThemeMode } from '../../Utilities/ThemeContext';
import { useUserProfile } from '../../Hooks/useUserProfile';
import { SectionCard } from '@/Components/primitives/Section'
import { SettingsToggleRow } from './SettingsToggleRow'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import { SettingsPage } from './SettingsPage'

const THEME_DEFS: {
    name: ThemeName;
    label: string;
    tagline: string;
    dark: { bg: string; surface: string; accent: string; text: string };
    light: { bg: string; surface: string; accent: string; text: string };
}[] = [
    {
        name: 'default',
        label: 'Default',
        tagline: 'Baseline',
        dark:  { bg: '#181f26', surface: '#1e262f', accent: '#1e93b1', text: '#dbe2e9' },
        light: { bg: '#ffffff', surface: '#ebf0f5', accent: '#00425c', text: '#1e1e23' },
    },
    {
        name: 'ironclad',
        label: 'Desert',
        tagline: 'Desert Command',
        dark:  { bg: '#1d2021', surface: '#282828', accent: '#fe8019', text: '#ebdbb2' },
        light: { bg: '#fcf9f2', surface: '#f6f0e4', accent: '#925f0a', text: '#3c3836' },
    },
    {
        name: 'void',
        label: 'Void',
        tagline: 'Tactical Network',
        dark:  { bg: '#1a1e27', surface: '#21252f', accent: '#00d4e8', text: '#dee1ea' },
        light: { bg: '#f4f5f7', surface: '#e4e6ea', accent: '#006e94', text: '#0c0e12' },
    },
        {
            name: 'slipstream',
            label: 'Slipstream',
            tagline: 'Lightweight Operations',
            dark: { bg: '#142024', surface: '#1a282c', accent: '#5a8e82', text: '#d9e3e7' },
            light: { bg: '#f8f6f0', surface: '#ece8de', accent: '#306458', text: '#12120e' },
        },
        {
            name: 'topo',
            label: 'Topo',
            tagline: 'Urban Environment',
            dark: { bg: '#1b2017', surface: '#21271d', accent: '#a4944c', text: '#dee3db' },
            light: { bg: '#f1ead3', surface: '#e7dec4', accent: '#605824', text: '#1c180c' },
        },
        {
            name: 'violet',
            label: 'Violet',
            tagline: 'Twilight',
            dark: { bg: '#1f1c26', surface: '#26232e', accent: '#9a70e4', text: '#e2e0e8' },
            light: { bg: '#f8f4fd', surface: '#eae2f6', accent: '#643ca0', text: '#181024' },
        },
];

export function ThemePickerPanel() {
    const { theme: themeMode, themeName, setTheme, setThemeName } = useTheme();
    const { syncProfileField } = useUserProfile();
    const isDark = themeMode === 'dark';

    const apply = (name: ThemeName, mode: ThemeMode) => {
        setThemeName(name);
        setTheme(mode);
        syncProfileField({ theme: `${name}-${mode}` });
    };

    return (
        <SettingsPage className="h-full" split={false}>
            <SectionCard>
                <SettingsToggleRow
                    label="Dark Mode"
                    subtitle="Applies to every theme"
                    checked={isDark}
                    onChange={() => apply(themeName, isDark ? 'light' : 'dark')}
                />
            </SectionCard>
            <div className="grid gap-3 @2xl/page:grid-cols-2 @5xl/page:grid-cols-3">
                {THEME_DEFS.map((def) => {
                    const isSelected = themeName === def.name;
                    const pal = isDark ? def.dark : def.light;
                    return (
                        <button
                            key={def.name}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => apply(def.name, themeMode)}
                            className={`w-full rounded-2xl border overflow-hidden text-left transition-all active:scale-[0.98] ${
                                isSelected ? 'border-themeblue2/60 shadow-sm' : 'border-themeblue3/10 hover:border-themeblue3/20'
                            }`}
                        >
                            <div className="w-full h-16 relative overflow-hidden" style={{ backgroundColor: pal.bg }}>
                                <div className="absolute top-3 left-3 right-3 h-8 rounded-lg" style={{ backgroundColor: pal.surface }} />
                                <div className="absolute top-5 left-5 h-3 w-12 rounded-full" style={{ backgroundColor: pal.accent, opacity: 0.9 }} />
                                <div className="absolute top-5 left-20 space-y-1.5">
                                    <div className="h-2 w-16 rounded-full" style={{ backgroundColor: pal.text, opacity: 0.8 }} />
                                    <div className="h-1.5 w-10 rounded-full" style={{ backgroundColor: pal.text, opacity: 0.4 }} />
                                </div>
                            </div>
                            <div className="flex items-center gap-3 px-4 py-3 bg-themewhite2">
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-semibold text-primary">{def.label}</p>
                                    <p className="text-[9pt] text-tertiary mt-0.5">{def.tagline}</p>
                                </div>
                                {isSelected && <SelectedCheck />}
                            </div>
                        </button>
                    );
                })}
            </div>
        </SettingsPage>
    );
}
