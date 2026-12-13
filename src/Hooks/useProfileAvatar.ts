import { useState, useCallback, useEffect, useRef } from 'react';
import { profileAvatars } from '../Data/ProfileAvatars';
import type { ProfileAvatar } from '../Data/ProfileAvatars';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { createLogger } from '../Utilities/Logger';
import {
    saveOwnAvatarBlob,
    clearOwnAvatarBlob,
    decryptAvatarToUrl,
    seedAvatarCache,
} from '../lib/avatarBlobService';

const logger = createLogger('ProfileAvatar');

const STORAGE_KEY = 'adtmc_profile_avatar';
const CUSTOM_IMAGE_KEY = 'adtmc_profile_custom_avatar';

function loadAvatarId(): string {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'custom' || saved === 'initials') return saved;
        if (saved && profileAvatars.some(a => a.id === saved)) {
            return saved;
        }
    } catch {
    }
    try {
        localStorage.setItem(STORAGE_KEY, 'initials');
    } catch {
    }
    return 'initials';
}

function loadCustomImage(): string | null {
    try {
        return localStorage.getItem(CUSTOM_IMAGE_KEY);
    } catch {
        return null;
    }
}

function syncAvatarToSupabase(userId: string, avatarId: string) {
    supabase
        .from('profiles')
        .update({ avatar_id: avatarId })
        .eq('id', userId)
        .then(({ error }) => {
            if (error) logger.error('Failed to sync avatar:', error.message);
        });
}

export function resizeImage(file: File, maxSize = 160): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = maxSize;
                canvas.height = maxSize;
                const ctx = canvas.getContext('2d');
                if (!ctx) { reject(new Error('Canvas not supported')); return; }

                const size = Math.min(img.width, img.height);
                const x = (img.width - size) / 2;
                const y = (img.height - size) / 2;

                ctx.drawImage(img, x, y, size, size, 0, 0, maxSize, maxSize);
                resolve(canvas.toDataURL('image/jpeg', 0.8));
            };
            img.onerror = () => reject(new Error('Failed to load image'));
            img.src = e.target?.result as string;
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
    });
}

export function useProfileAvatar(userId?: string) {
    const [avatarId, setAvatarId] = useState<string>(loadAvatarId);
    const [customImage, setCustomImageState] = useState<string | null>(loadCustomImage);
    const pushedRef = useRef(false);
    const lastBlobKeyRef = useRef<string | null>(null);

    const storeAvatarId = useAuthStore(s => s.profile.avatarId);
    const storeAvatarBlob = useAuthStore(s => s.profile.avatarBlob);

    const isCustom = avatarId === 'custom' && customImage !== null;
    const isInitials = avatarId === 'initials';

    const currentAvatar: ProfileAvatar =
        profileAvatars.find(a => a.id === avatarId) ?? profileAvatars[0];

    useEffect(() => {
        if (userId && customImage && avatarId === 'custom') {
            seedAvatarCache(`user:${userId}`, customImage);
        }
    }, [userId, customImage, avatarId]);

    useEffect(() => {
        if (storeAvatarId === undefined || storeAvatarId === null) return;
        setAvatarId(prev => {
            if (prev === storeAvatarId) return prev;
            if (storeAvatarId !== 'initials' && storeAvatarId !== 'custom' && !profileAvatars.some(a => a.id === storeAvatarId)) return prev;
            try { localStorage.setItem(STORAGE_KEY, storeAvatarId); } catch { }
            if (storeAvatarId !== 'custom') {
                try { localStorage.removeItem(CUSTOM_IMAGE_KEY); } catch { }
                setCustomImageState(null);
            }
            return storeAvatarId;
        });
        if (storeAvatarId === 'custom' && storeAvatarBlob) {
            const blobKey = JSON.stringify(storeAvatarBlob);
            if (lastBlobKeyRef.current !== blobKey || !customImage) {
                lastBlobKeyRef.current = blobKey;
                const legacy = storeAvatarBlob.store !== 'r2';
                void decryptAvatarToUrl(storeAvatarBlob).then(url => {
                    if (!url) return;
                    setCustomImageState(url);
                    try { localStorage.setItem(CUSTOM_IMAGE_KEY, url); } catch { }
                    if (userId) seedAvatarCache(`user:${userId}`, url);
                    if (legacy) void saveOwnAvatarBlob(url);
                });
            }
        }
    }, [storeAvatarId, storeAvatarBlob, userId, customImage]);

    useEffect(() => {
        if (!userId || pushedRef.current || storeAvatarId === undefined) return;
        pushedRef.current = true;
        if (storeAvatarId === null) {
            if (avatarId === 'custom' && customImage) void saveOwnAvatarBlob(customImage);
            else if (avatarId !== 'initials') syncAvatarToSupabase(userId, avatarId);
        }
    }, [userId, storeAvatarId, avatarId, customImage]);

    const setAvatar = useCallback((id: string) => {
        setAvatarId(id);
        try {
            localStorage.setItem(STORAGE_KEY, id);
        } catch {
        }
        if (userId) syncAvatarToSupabase(userId, id);
    }, [userId]);

    const setCustomImage = useCallback((dataUrl: string) => {
        try {
            localStorage.setItem(CUSTOM_IMAGE_KEY, dataUrl);
            localStorage.setItem(STORAGE_KEY, 'custom');
        } catch {
            return;
        }
        setCustomImageState(dataUrl);
        setAvatarId('custom');
        if (userId) seedAvatarCache(`user:${userId}`, dataUrl);
        void saveOwnAvatarBlob(dataUrl);
    }, [userId]);

    const clearCustomImage = useCallback(() => {
        try {
            localStorage.removeItem(CUSTOM_IMAGE_KEY);
        } catch {
        }
        setCustomImageState(null);
        setAvatarId('initials');
        try {
            localStorage.setItem(STORAGE_KEY, 'initials');
        } catch {
        }
        if (userId) syncAvatarToSupabase(userId, 'initials');
        void clearOwnAvatarBlob();
    }, [userId]);

    return {
        currentAvatar,
        setAvatar,
        avatarList: profileAvatars,
        customImage,
        isCustom,
        isInitials,
        setCustomImage,
        clearCustomImage,
    };
}
