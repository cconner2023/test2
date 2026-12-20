/// <reference lib="webworker" />

import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
  type ProgressInfo,
  type TextGenerationPipeline,
} from '@huggingface/transformers'
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

const ASR_MODEL = 'onnx-community/whisper-base'
const LLM_MODEL = 'onnx-community/Qwen3-0.6B-ONNX'

env.allowLocalModels = false
env.useBrowserCache = true
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = { mjs: ortMjs, wasm: ortWasm }

type Device = 'webgpu' | 'wasm'

interface GpuAdapterLike { features: { has(f: string): boolean } }
interface GpuLike { requestAdapter(): Promise<GpuAdapterLike | null> }

let probe: Promise<{ device: Device; f16: boolean }> | null = null
let lowMem = false
let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null
let llm: Promise<TextGenerationPipeline> | null = null

function detect(): Promise<{ device: Device; f16: boolean }> {
  probe ??= (async () => {
    if (lowMem) return { device: 'wasm' as Device, f16: false }
    const gpu = (self.navigator as unknown as { gpu?: GpuLike }).gpu
    if (!gpu) return { device: 'wasm' as Device, f16: false }
    try {
      const adapter = await gpu.requestAdapter()
      if (!adapter) return { device: 'wasm' as Device, f16: false }
      return { device: 'webgpu' as Device, f16: adapter.features.has('shader-f16') }
    } catch {
      return { device: 'wasm' as Device, f16: false }
    }
  })()
  return probe
}

function progress(target: 'asr' | 'llm') {
  return (p: ProgressInfo) => {
    if (p.status === 'progress_total') {
      self.postMessage({ op: 'progress', target, loaded: p.loaded, total: p.total })
    } else if (p.status === 'progress') {
      self.postMessage({ op: 'progress', target, file: p.file, loaded: p.loaded, total: p.total, fileOnly: true })
    }
  }
}

async function loadAsr(): Promise<AutomaticSpeechRecognitionPipeline> {
  const { device } = await detect()
  asr ??= pipeline('automatic-speech-recognition', ASR_MODEL, {
    device,
    dtype: device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback: progress('asr'),
  }) as Promise<AutomaticSpeechRecognitionPipeline>
  return asr
}

async function loadLlm(): Promise<TextGenerationPipeline> {
  const { device, f16 } = await detect()
  llm ??= pipeline('text-generation', LLM_MODEL, {
    device,
    dtype: device === 'webgpu' && f16 ? 'q4f16' : 'q8',
    progress_callback: progress('llm'),
  }) as Promise<TextGenerationPipeline>
  return llm
}

type Req =
  | { id: number; op: 'probe'; lowMem?: boolean }
  | { id: number; op: 'loadAsr' }
  | { id: number; op: 'loadLlm' }
  | { id: number; op: 'transcribe'; audio: Float32Array }
  | { id: number; op: 'generate'; messages: { role: string; content: string }[]; maxTokens: number }

async function handle(req: Req): Promise<unknown> {
  switch (req.op) {
    case 'probe':
      if (req.lowMem && !probe) {
        lowMem = true
        if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1
      }
      return detect()
    case 'loadAsr':
      await loadAsr()
      return null
    case 'loadLlm':
      await loadLlm()
      return null
    case 'transcribe': {
      const p = await loadAsr()
      const out = await p(req.audio, { language: 'english', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 })
      return (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim()
    }
    case 'generate': {
      const p = await loadLlm()
      const render = p.tokenizer.apply_chat_template as unknown as (m: unknown, o: Record<string, unknown>) => string
      let prompt = render.call(p.tokenizer, req.messages, { tokenize: false, add_generation_prompt: true, enable_thinking: false })
      if (!prompt.trimEnd().endsWith('</think>')) prompt += '<think>\n\n</think>\n\n'
      prompt += '{'
      const out = await p(prompt, { max_new_tokens: req.maxTokens, do_sample: false, return_full_text: false, add_special_tokens: false })
      const first = (Array.isArray(out) ? out[0] : out) as { generated_text?: unknown }
      const text = typeof first?.generated_text === 'string' ? first.generated_text : ''
      return `{${text}`
    }
  }
}

self.addEventListener('message', async (event: MessageEvent<Req>) => {
  const req = event.data as Req
  const t0 = performance.now()
  try {
    const result = await handle(req)
    self.postMessage({ id: req.id, ok: true, result, ms: Math.round(performance.now() - t0) })
  } catch (e) {
    self.postMessage({ id: req.id, ok: false, error: e instanceof Error ? e.message : String(e) })
  }
})
