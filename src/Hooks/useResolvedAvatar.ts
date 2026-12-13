import { useEffect, useState } from 'react'
import type { AvatarBlob } from '../Types/SupervisorTestTypes'
import { decryptAvatarToUrl, getCachedAvatarUrl, avatarCacheKey } from '../lib/avatarBlobService'

export function useResolvedAvatar(
  avatarId: string | null | undefined,
  avatarBlob?: AvatarBlob | null,
  userId?: string | null,
): string | null {
  const isCustom = avatarId === 'custom'
  const enc = isCustom && avatarBlob ? avatarCacheKey(avatarBlob) : null
  const userKey = isCustom && userId ? `user:${userId}` : null

  const [url, setUrl] = useState<string | null>(() => {
    if (!isCustom) return null
    return (enc && getCachedAvatarUrl(enc)) || (userKey && getCachedAvatarUrl(userKey)) || null
  })

  useEffect(() => {
    if (!isCustom) { setUrl(null); return }

    const cached = (enc && getCachedAvatarUrl(enc)) || (userKey && getCachedAvatarUrl(userKey))
    if (cached) { setUrl(cached); return }

    if (avatarBlob) {
      let cancelled = false
      decryptAvatarToUrl(avatarBlob).then(u => { if (!cancelled) setUrl(u) })
      return () => { cancelled = true }
    }

    setUrl(null)
  }, [isCustom, enc, userKey, avatarBlob])

  return url
}
