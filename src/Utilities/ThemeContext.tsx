import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { logError } from './ErrorHandler';

export type ThemeName = 'default' | 'ironclad' | 'void' | 'slipstream' | 'topo' | 'violet';
export type ThemeMode = 'light' | 'dark';
type ThemeId = `${ThemeName}-${ThemeMode}`;

interface ThemeContextType {
    theme: ThemeMode;
    themeName: ThemeName;
    toggleTheme: () => void;
    setTheme: (mode: ThemeMode) => void;
    setThemeName: (name: ThemeName) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const VALID_NAMES: ThemeName[] = ['default', 'ironclad', 'void', 'slipstream', 'topo', 'violet'];
const VALID_MODES: ThemeMode[] = ['light', 'dark'];

export function parseThemeId(raw: string | null): { name: ThemeName; mode: ThemeMode } | null {
    if (!raw) return null;
    if (raw === 'light') return { name: 'default', mode: 'light' };
    if (raw === 'dark') return { name: 'default', mode: 'dark' };
    const dashIdx = raw.lastIndexOf('-');
    if (dashIdx < 0) return null;
    const name = raw.slice(0, dashIdx) as ThemeName;
    const mode = raw.slice(dashIdx + 1) as ThemeMode;
    if (!VALID_NAMES.includes(name) || !VALID_MODES.includes(mode)) return null;
    return { name, mode };
}

const META_COLORS: Record<ThemeId, string> = {
    'default-light':      'rgb(255, 251, 251)',
    'default-dark':       'rgb(24, 31, 38)',
    'ironclad-light':     'rgb(252, 249, 242)',
    'ironclad-dark':      'rgb(29, 32, 33)',
    'void-light':         'rgb(245, 246, 248)',
    'void-dark':          'rgb(26, 30, 39)',
    'slipstream-light':   'rgb(248, 246, 240)',
    'slipstream-dark':    'rgb(20, 32, 36)',
    'topo-light':         'rgb(241, 234, 211)',
    'topo-dark':          'rgb(27, 32, 23)',
    'violet-light':       'rgb(250, 247, 253)',
    'violet-dark':        'rgb(31, 28, 38)',
};

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [themeName, setThemeNameState] = useState<ThemeName | null>(null);
    const [themeMode, setThemeModeState] = useState<ThemeMode | null>(null);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        let saved: string | null = null;
        try { saved = localStorage.getItem('theme'); } catch (e) { logError('ThemeContext.getItem', e); }

        const parsed = parseThemeId(saved);
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const systemMode: ThemeMode = mediaQuery.matches ? 'dark' : 'light';

        if (parsed) {
            setThemeNameState(parsed.name);
            setThemeModeState(parsed.mode);
        } else {
            setThemeNameState('default');
            setThemeModeState(systemMode);
        }

        const handleSystemChange = (e: MediaQueryListEvent) => {
            let currentSaved: string | null = null;
            try { currentSaved = localStorage.getItem('theme'); } catch (e) { logError('ThemeContext.getItemListener', e); }
            if (!currentSaved) {
                setThemeModeState(e.matches ? 'dark' : 'light');
            }
        };

        mediaQuery.addEventListener('change', handleSystemChange);
        return () => mediaQuery.removeEventListener('change', handleSystemChange);
    }, []);

    useEffect(() => {
        if (!themeName || !themeMode || typeof window === 'undefined') return;

        const id: ThemeId = `${themeName}-${themeMode}`;
        document.documentElement.setAttribute('data-theme', id);

        try { localStorage.setItem('theme', id); } catch (e) { logError('ThemeContext.setItem', e); }

        const metaColor = META_COLORS[id];
        let metaEl = document.querySelector('meta[name="theme-color"]');
        if (metaEl) {
            metaEl.setAttribute('content', metaColor);
        } else {
            metaEl = document.createElement('meta');
            metaEl.setAttribute('name', 'theme-color');
            metaEl.setAttribute('content', metaColor);
            document.head.appendChild(metaEl);
        }
    }, [themeName, themeMode]);

    const setTheme = (mode: ThemeMode) => setThemeModeState(mode);
    const setThemeName = (name: ThemeName) => setThemeNameState(name);
    const toggleTheme = () => setThemeModeState(prev => prev === 'light' ? 'dark' : 'light');

    if (themeName === null || themeMode === null) return null;

    return (
        <ThemeContext.Provider value={{ theme: themeMode, themeName, toggleTheme, setTheme, setThemeName }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
}
