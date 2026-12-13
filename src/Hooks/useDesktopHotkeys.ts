import { useEffect, useRef } from 'react'
import { useNavigationStore, type NavigationStore } from '../stores/useNavigationStore'
import { canSeeFeature, type GatedFeature } from '../lib/featureGate'
import type { AccessLevel } from '../Types/CatTypes'


const KEY_TO_ACTION: Record<string, string> = {
    KeyI: 'import',
    KeyK: 'knowledgebase',
    KeyM: 'messages',
    KeyP: 'property',
    KeyR: 'provider',
    KeyA: 'admin',
    KeyO: 'mapOverlay',
    KeyT: 'tc3',
    KeyC: 'calendar',
    KeyS: 'settings',
    KeyG: 'userGuide',
}

const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

export function hotkeyKeys(action: string): string[] | null {
    const code = Object.keys(KEY_TO_ACTION).find(k => KEY_TO_ACTION[k] === action)
    if (!code) return null
    const letter = code.slice(3)
    return IS_APPLE ? ['⌃', '⌥', letter] : ['Ctrl', 'Alt', letter]
}

const ACTION_ACCESS: Record<string, AccessLevel> = {
    import: 'public',
    knowledgebase: 'public',
    messages: 'authenticated',
    property: 'authenticated',
    provider: 'public',
    admin: 'admin',
    mapOverlay: 'authenticated',
    tc3: 'public',
    calendar: 'authenticated',
    settings: 'public',
    userGuide: 'authenticated',
}

const ACTION_GATE: Partial<Record<string, GatedFeature>> = {
    knowledgebase: 'knowledgeBase',
    trackingBoard: 'trackingBoard',
}

export interface HotkeyRoles {
    isAuthenticated: boolean
    isSupervisorRole: boolean
    isDevRole: boolean
    clinicId?: string | null
}

export function canUseHotkey(action: string, roles: HotkeyRoles): boolean {
    const gate = ACTION_GATE[action]
    if (gate && !canSeeFeature(gate, { isDevRole: roles.isDevRole, clinicId: roles.clinicId ?? null })) return false
    switch (ACTION_ACCESS[action]) {
        case 'public': return true
        case 'authenticated': return roles.isAuthenticated
        case 'supervisor': return roles.isSupervisorRole
        case 'admin': return roles.isDevRole
        default: return false
    }
}

const DRAWER_CLOSERS: [keyof NavigationStore, (n: NavigationStore) => void][] = [
    ['showKnowledgeBase', (n) => n.setShowKnowledgeBase(false)],
    ['showSettings', (n) => n.setShowSettings(false)],
    ['showSymptomInfo', (n) => n.setShowSymptomInfo(false)],
    ['showMessagesDrawer', (n) => { n.setShowMessagesDrawer(false); n.clearMessagesConversation() }],
    ['showPropertyDrawer', (n) => n.setShowPropertyDrawer(false)],
    ['showTC3Drawer', (n) => n.setShowTC3Drawer(false)],
    ['showTrackingBoardDrawer', (n) => n.setShowTrackingBoardDrawer(false)],
    ['showMapOverlayDrawer', (n) => n.setShowMapOverlayDrawer(false)],
    ['showCalendarDrawer', (n) => n.setShowCalendarDrawer(false)],
    ['showAdminDrawer', (n) => n.setShowAdminDrawer(false)],
    ['showProviderDrawer', (n) => n.setShowProviderDrawer(false)],
    ['showUserGuideDrawer', (n) => n.setShowUserGuideDrawer(false)],
    ['showLoRaDrawer', (n) => n.setShowLoRaDrawer(false)],
]

function isEditableTarget(el: EventTarget | null): boolean {
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    return el.isContentEditable
}

export interface DesktopHotkeyContext extends HotkeyRoles {
    isMobile: boolean
    dispatch: (action: string) => void
}

export function useDesktopHotkeys(ctx: DesktopHotkeyContext) {
    const ctxRef = useRef(ctx)
    ctxRef.current = ctx

    useEffect(() => {
        if (ctx.isMobile) return

        const escBack = () => {
            const ev = new CustomEvent('hotkey:esc', { cancelable: true })
            window.dispatchEvent(ev)
            if (ev.defaultPrevented) return

            const n = useNavigationStore.getState()
            if (n.isMenuOpen) { n.closeMenu(); return }
            if (n.isWriteNoteVisible) { n.closeWriteNote(); return }
            for (const [flag, close] of DRAWER_CLOSERS) {
                if (n[flag]) { close(n); return }
            }
            n.handleBackClick()
        }

        const handler = (e: KeyboardEvent) => {
            if (e.repeat) return

            if (e.key === 'Escape') {
                if (isEditableTarget(e.target)) return
                escBack()
                return
            }

            if (!e.ctrlKey || !e.altKey || e.metaKey || e.shiftKey) return
            if (isEditableTarget(e.target)) return
            const action = KEY_TO_ACTION[e.code]
            if (!action || !canUseHotkey(action, ctxRef.current)) return
            e.preventDefault()
            ctxRef.current.dispatch(action)
        }

        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [ctx.isMobile])
}
