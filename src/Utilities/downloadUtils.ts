
export function downloadBlob(blob: Blob, filename: string): void {
  const file = new File([blob], filename, { type: blob.type })
  if (isMobileOS() && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: filename }).catch((err: unknown) => {
      if ((err as DOMException)?.name !== 'AbortError') anchorDownload(blob, filename)
    })
    return
  }
  anchorDownload(blob, filename)
}

function isMobileOS(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return true
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
}

export function downloadCSVString(csv: string, filename: string): void {
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename)
}

function anchorDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  downloadBlob(blob, filename)
}
