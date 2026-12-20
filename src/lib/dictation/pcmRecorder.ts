import { resampleTo16k } from './engine'

export interface PcmRecorder {
  stop(): Promise<{ audio: Float32Array; duration: number }>
  cancel(): void
}

export async function startPcmRecording(): Promise<PcmRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const ctx = new AudioContext()
  if (ctx.state === 'suspended') await ctx.resume()
  const source = ctx.createMediaStreamSource(stream)
  const node = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  let length = 0
  node.onaudioprocess = (e) => {
    const data = e.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(data))
    length += data.length
  }
  source.connect(node)
  node.connect(ctx.destination)
  const startedAt = Date.now()
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    node.onaudioprocess = null
    source.disconnect()
    node.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
  }

  return {
    async stop() {
      const rate = ctx.sampleRate
      close()
      const pcm = new Float32Array(length)
      let offset = 0
      for (const c of chunks) {
        pcm.set(c, offset)
        offset += c.length
      }
      const duration = (Date.now() - startedAt) / 1000
      if (pcm.length === 0) return { audio: pcm, duration }
      return { audio: await resampleTo16k(pcm, rate), duration }
    },
    cancel: close,
  }
}
