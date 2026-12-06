/**
 * Shared types and constants for the Settings panel system.
 */
import type React from 'react';

/** Named panel IDs — replaces the old magic-integer system. */
export const PANEL = {
    CLOSE: -1,
    BACK_TO_MAIN: -2,
    TOGGLE_THEME: 0,
    RELEASE_NOTES: 4,
    AVATAR_PICKER: 5,
    USER_PROFILE: 6,
    ADMIN: 8,
    SUPERVISOR: 9,
    PIN_SETUP: 15,
    FEEDBACK: 16,
    NOTIFICATION_SETTINGS: 17,
    NOTE_CONTENT: 19,
    PRIVACY_POLICY: 21,
    CHANGE_PASSWORD: 22,
    LORA: 26,
    SESSIONS_DEVICES: 27,
    CLINIC: 28,
    CLINIC_ADD_MEMBER: 29,
    PLAN_SETTINGS: 31,
    TEXT_TEMPLATES: 32,
    PROVIDER_TEMPLATES: 33,
    THEME_PICKER: 35,
    OVERVIEW_WIDGETS: 36,
    STORAGE: 37,
    FEATURE_VOTES: 38,
} as const;

export type PanelId = (typeof PANEL)[keyof typeof PANEL];

/** Maps a numeric panel ID to the activePanel string it should navigate to. */
export const PANEL_TARGET: Partial<Record<PanelId, string>> = {
    [PANEL.RELEASE_NOTES]: 'release-notes',
    [PANEL.AVATAR_PICKER]: 'avatar-picker',
    [PANEL.USER_PROFILE]: 'user-profile',
    [PANEL.ADMIN]: 'admin',
    [PANEL.PIN_SETUP]: 'pin-setup',
    [PANEL.FEEDBACK]: 'feedback',
    [PANEL.NOTIFICATION_SETTINGS]: 'notification-settings',
    [PANEL.NOTE_CONTENT]: 'note-content',
    [PANEL.PRIVACY_POLICY]: 'privacy-policy',
    [PANEL.CHANGE_PASSWORD]: 'change-password',
    [PANEL.LORA]: 'lora',
    [PANEL.SESSIONS_DEVICES]: 'sessions-devices',
    [PANEL.CLINIC]: 'clinic',
    [PANEL.CLINIC_ADD_MEMBER]: 'clinic-add-member',
    [PANEL.PLAN_SETTINGS]: 'plan-settings',
    [PANEL.TEXT_TEMPLATES]: 'text-templates',
    [PANEL.PROVIDER_TEMPLATES]: 'provider-templates',
    [PANEL.OVERVIEW_WIDGETS]: 'overview-widgets',
    [PANEL.TOGGLE_THEME]: 'theme-picker',
    [PANEL.STORAGE]: 'storage',
    [PANEL.FEATURE_VOTES]: 'feature-votes',
};

export type SettingsPanelTarget =
    | 'main'
    | 'theme-picker'
    | 'note-content'
    | 'overview-widgets'
    | 'pin-setup'
    | 'notification-settings'
    | 'release-notes'
    | 'feedback'
    | 'privacy-policy'
    | 'storage'
    | 'lora'
    | 'sessions-devices'
    | 'clinic'
    | 'user-profile'
    | 'feature-votes';

export interface SettingsDestination {
    panel: Exclude<SettingsPanelTarget, 'main'>;
    label: string;
    subtitle: string;
    keywords?: readonly string[];
    requiresAuth?: boolean;
    requiresCluster?: boolean;
    beta?: 'whisperNet';
}

export const SETTINGS_DESTINATIONS: readonly SettingsDestination[] = [
    {
        panel: 'sessions-devices',
        label: 'Linked Devices',
        subtitle: 'Add a device or link one by scanning its QR code',
        keywords: ['device', 'qr', 'session', 'sign out', 'link'],
        requiresAuth: true,
    },
    {
        panel: 'clinic',
        label: 'Cluster',
        subtitle: 'Manage cluster and personnel',
        keywords: ['clinic', 'unit', 'roster', 'members', 'personnel', 'bas', 'tmc'],
        requiresAuth: true,
        requiresCluster: true,
    },
    {
        panel: 'theme-picker',
        label: 'Appearance',
        subtitle: 'Theme and display',
        keywords: ['theme', 'dark', 'light', 'color', 'font', 'density'],
    },
    {
        panel: 'note-content',
        label: 'App Content',
        subtitle: 'Exam blocks, templates, order sets',
        keywords: ['exam', 'template', 'order set', 'plan', 'text expander', 'provider'],
        requiresAuth: true,
    },
    {
        panel: 'overview-widgets',
        label: 'Mission Overview',
        subtitle: 'Widgets shown on the home screen',
        keywords: ['widget', 'home', 'dashboard', 'overview'],
        requiresAuth: true,
    },
    {
        panel: 'pin-setup',
        label: 'Security',
        subtitle: 'App lock, biometrics, permissions',
        keywords: ['pin', 'lock', 'passphrase', 'password', 'biometric', 'face id'],
        requiresAuth: true,
    },
    {
        panel: 'notification-settings',
        label: 'Notifications',
        subtitle: 'Push subscriptions and alerts',
        keywords: ['push', 'alert', 'sound', 'badge'],
        requiresAuth: true,
    },
    {
        panel: 'user-profile',
        label: 'Profile',
        subtitle: 'Name, rank, avatar and account',
        keywords: ['account', 'rank', 'avatar', 'name', 'sign out', 'leave cluster'],
        requiresAuth: true,
    },
    {
        panel: 'release-notes',
        label: 'Release Notes',
        subtitle: "What's new in this version",
        keywords: ['changelog', 'version', 'update'],
        requiresAuth: true,
    },
    {
        panel: 'feature-votes',
        label: 'Feature Votes',
        subtitle: 'Vote on what gets built next',
        keywords: ['vote', 'roadmap', 'request'],
        requiresAuth: true,
    },
    {
        panel: 'feedback',
        label: 'Feedback',
        subtitle: 'Report issues or suggestions',
        keywords: ['bug', 'issue', 'suggestion', 'support'],
    },
    {
        panel: 'privacy-policy',
        label: 'Privacy',
        subtitle: 'Data handling and policy',
        keywords: ['policy', 'hipaa', 'phi', 'data'],
    },
    {
        panel: 'storage',
        label: 'Local Storage',
        subtitle: 'Cached data and sync status',
        keywords: ['cache', 'offline', 'sync', 'clear'],
        requiresAuth: true,
    },
    {
        panel: 'lora',
        label: 'WhisperNet',
        subtitle: 'LoRa mesh offline messaging',
        keywords: ['lora', 'mesh', 'radio', 'offline'],
        requiresAuth: true,
        beta: 'whisperNet',
    },
];

const DESTINATION_BY_PANEL = new Map(SETTINGS_DESTINATIONS.map((d) => [d.panel, d]));

export function settingsRowText(id: PanelId): { label: string; subtitle?: string } {
    const target = PANEL_TARGET[id];
    const dest = target ? DESTINATION_BY_PANEL.get(target as SettingsDestination['panel']) : undefined;
    return { label: dest?.label ?? '', subtitle: dest?.subtitle };
}

export type SettingsItem =
    /**
     * `key` and `activeWhen` exist for the case where several rows share one
     * PanelId — the Clusters section renders one row per cluster a loaned
     * supervisor administers, and all of them open PANEL.CLINIC. `key` keeps the
     * React keys distinct; `activeWhen` narrows the rail highlight to the row
     * whose cluster is the one currently being administered.
     */
    | { type: 'option'; icon: React.ReactNode; label: string; subtitle?: string; action: () => void; color: string; id: PanelId; disabled?: boolean; badge?: number; dot?: boolean; key?: string; activeWhen?: boolean }
    | { type: 'header'; label: string };
