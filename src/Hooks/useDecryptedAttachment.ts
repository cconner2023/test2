import { useCallback, useEffect, useState } from 'react'
import { downloadDecryptedAttachment } from '../lib/signal/attachmentService'

export function useDecryptedAttachment(path: string | undefined, key: string | undefined, store: 'r2' | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [loading, setLoading] = useState(false)
  const [gone, setGone] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!path || !key) return

    let revoked = false
    setLoading(true)
    setGone(false)
    setFailed(false)

    downloadDecryptedAttachment(path, key, store).then(result => {
      if (revoked) return
      if (result.ok) {
        const objectUrl = URL.createObjectURL(result.data)
        setBlob(result.data)
        setUrl(objectUrl)
      } else if (result.error === 'not_found') {
        setGone(true)
      } else {
        setFailed(true)
      }
    }).catch(() => { if (!revoked) setFailed(true) }).finally(() => {
      if (!revoked) setLoading(false)
    })

    return () => {
      revoked = true
      setUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
      setBlob(null)
    }
  }, [path, key, store, attempt])

  const retry = useCallback(() => setAttempt(n => n + 1), [])

  return { url, blob, loading, gone, failed, retry }
}
