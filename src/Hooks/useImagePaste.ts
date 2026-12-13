import { useEffect } from 'react'

export function useImagePaste(enabled: boolean, onImage: (file: File) => void) {
  useEffect(() => {
    if (!enabled) return

    const handlePaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return
      const items = e.clipboardData?.items

      if (items?.length) {
        const copied = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'))
        if (copied) {
          e.preventDefault()
          onImage(copied)
          return
        }
        for (const item of Array.from(items)) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            e.preventDefault()
            const file = item.getAsFile()
            if (file) onImage(file)
            return
          }
        }
        return
      }

      if (navigator.clipboard?.read) {
        navigator.clipboard.read().then(async (clipboardItems) => {
          for (const item of clipboardItems) {
            const imageType = item.types.find((t: string) => t.startsWith('image/'))
            if (imageType) {
              const blob = await item.getType(imageType)
              onImage(new File([blob], 'clipboard.png', { type: imageType }))
              return
            }
          }
        }).catch(() => {
        })
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [enabled, onImage])
}
