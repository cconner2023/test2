type Pending = { resolve: (v: { result: unknown; ms: number }) => void; reject: (e: Error) => void }

export interface LoadProgress { target: 'asr' | 'llm'; loaded: number; total: number }

let worker: Worker | null = null
let seq = 0
const LOW_MEM = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
const pending = new Map<number, Pending>()
const listeners = new Set<(p: LoadProgress) => void>()

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('../../workers/dictation.worker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener('message', (e: MessageEvent) => {
    const msg = e.data as { id?: number; op?: string; ok?: boolean; result?: unknown; ms?: number; error?: string; target?: 'asr' | 'llm'; loaded?: number; total?: number; fileOnly?: boolean }
    if (msg.op === 'progress') {
      if (msg.fileOnly || !msg.target) return
      const p = { target: msg.target, loaded: msg.loaded ?? 0, total: msg.total ?? 0 }
      listeners.forEach((l) => l(p))
      return
    }
    if (msg.id === undefined) return
    const job = pending.get(msg.id)
    if (!job) return
    pending.delete(msg.id)
    if (msg.ok) job.resolve({ result: msg.result, ms: msg.ms ?? 0 })
    else job.reject(new Error(msg.error ?? 'Worker error'))
  })
  worker.addEventListener('error', (e) => {
    const err = new Error(e.message || 'Dictation worker failed')
    pending.forEach((p) => p.reject(err))
    pending.clear()
  })
  return worker
}

function call<T>(op: string, payload: Record<string, unknown> = {}, transfer: Transferable[] = []): Promise<{ result: T; ms: number }> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as Pending['resolve'], reject })
    getWorker().postMessage({ id, op, ...payload }, transfer)
  })
}

export function onLoadProgress(fn: (p: LoadProgress) => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export const dictationEngine = {
  probe: () => call<{ device: 'webgpu' | 'wasm'; f16: boolean }>('probe', { lowMem: LOW_MEM }),
  loadAsr: () => call<null>('loadAsr'),
  loadLlm: () => call<null>('loadLlm'),
  transcribe: (audio: Float32Array) => call<string>('transcribe', { audio }, [audio.buffer]),
  generate: (messages: { role: string; content: string }[], maxTokens = 384) => call<string>('generate', { messages, maxTokens }),
}

const TARGET_RATE = 16000

export async function resampleTo16k(pcm: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === TARGET_RATE) return pcm
  const input = new AudioBuffer({ length: pcm.length, numberOfChannels: 1, sampleRate: rate })
  input.copyToChannel(pcm, 0)
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil((pcm.length * TARGET_RATE) / rate)), TARGET_RATE)
  const src = offline.createBufferSource()
  src.buffer = input
  src.connect(offline.destination)
  src.start()
  const rendered = await offline.startRendering()
  return rendered.getChannelData(0).slice()
}

export async function storageUsedMB(): Promise<number> {
  try {
    const est = await navigator.storage?.estimate?.()
    return est?.usage ? Math.round(est.usage / 1048576) : 0
  } catch {
    return 0
  }
}
