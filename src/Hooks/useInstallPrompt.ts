import { useEffect, useState, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let _capturedPrompt: BeforeInstallPromptEvent | null = null;
const _listeners = new Set<(e: BeforeInstallPromptEvent) => void>();

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e: Event) => {
        e.preventDefault();
        _capturedPrompt = e as BeforeInstallPromptEvent;
        _listeners.forEach(fn => fn(_capturedPrompt!));
    });
}

export function useInstallCapability() {
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(_capturedPrompt);
    const [isInstalling, setIsInstalling] = useState(false);

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !(typeof window !== 'undefined' && (window as any).MSStream);
    const isStandalone = typeof window !== 'undefined' && (
        window.matchMedia('(display-mode: standalone)').matches
        || (navigator as any).standalone === true
    );

    useEffect(() => {
        const handler = (e: BeforeInstallPromptEvent) => setDeferredPrompt(e);
        _listeners.add(handler);
        if (_capturedPrompt) setDeferredPrompt(_capturedPrompt);
        return () => { _listeners.delete(handler); };
    }, []);

    useEffect(() => {
        const onInstalled = () => { setDeferredPrompt(null); _capturedPrompt = null; };
        window.addEventListener('appinstalled', onInstalled);
        return () => window.removeEventListener('appinstalled', onInstalled);
    }, []);

    const install = useCallback(async () => {
        if (!deferredPrompt) return;
        setIsInstalling(true);
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') { setDeferredPrompt(null); _capturedPrompt = null; }
        setIsInstalling(false);
    }, [deferredPrompt]);

    return { isIOS, isStandalone, canInstall: !!deferredPrompt, install, isInstalling };
}
