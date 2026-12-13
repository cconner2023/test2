
export async function openCamera(
  facingMode: 'environment' | 'user' = 'environment',
  resolution: { width: number; height: number } = { width: 1920, height: 1080 },
): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode,
      width: { ideal: resolution.width },
      height: { ideal: resolution.height },
    },
    audio: false,
  })
}

export function closeCamera(stream: MediaStream): void {
  stream.getTracks().forEach(track => track.stop())
}

export function captureFrame(video: HTMLVideoElement): ImageData {
  const w = video.videoWidth
  const h = video.videoHeight

  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(w, h)
    ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
  } else {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  }

  ctx.drawImage(video, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

export function captureFrameAsDataURL(
  video: HTMLVideoElement,
  type = 'image/jpeg',
  quality = 0.92,
): string {
  const w = video.videoWidth
  const h = video.videoHeight
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.drawImage(video, 0, 0, w, h)
  return canvas.toDataURL(type, quality)
}
