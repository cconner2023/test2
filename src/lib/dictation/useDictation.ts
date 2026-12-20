import { useCallback, useEffect, useRef, useState } from 'react'
import { startPcmRecording, type PcmRecorder } from './pcmRecorder'
import { dictationEngine, onLoadProgress, storageUsedMB, type LoadProgress } from './engine'
import { ruleExtract } from './ruleExtract'
import { llmMessages, parseLlmOutput } from './llmPrompt'
import { buildProposals } from './proposals'
import { applyProposals } from './applyProposals'
import type { DictationMetrics, ExtractEngine, Proposal } from './types'
import { emitErrorToast } from '../errorFeedback'

export type DictationStatus = 'idle' | 'recording' | 'transcribing' | 'extracting' | 'review'

type Recorder = PcmRecorder

type Stage = 'mic' | 'record' | 'asr' | 'llm' | 'extract'

const STAGE_TITLE: Record<Stage, string> = {
  mic: 'Microphone not available',
  record: 'Recording failed',
  asr: 'Speech model failed',
  llm: 'Language model failed',
  extract: 'Extraction failed',
}

function explain(stage: Stage, e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  const name = e instanceof Error ? e.name : ''
  if (stage === 'mic') {
    if (name === 'NotAllowedError') return 'Allow microphone access for this site, then try again.'
    if (name === 'NotFoundError') return 'No microphone was found on this device.'
    return raw
  }
  if (/Could not locate file|404|not_found/i.test(raw)) return 'The model files are not in storage. Run the model upload script for this bucket.'
  if (stage === 'record' && (name === 'EncodingError' || /decode/i.test(raw))) return `The recording could not be decoded. Record again. ${raw}`
  return raw
}

const EMPTY_METRICS: DictationMetrics = {
  device: '', audioSec: 0, asrLoadMs: 0, asrMs: 0, llmLoadMs: 0, llmMs: 0, extractMs: 0, storageMB: 0,
  deviceMemoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0,
}

export function useDictation() {
  const [engine, setEngine] = useState<ExtractEngine>('rules')
  const [status, setStatus] = useState<DictationStatus>('idle')
  const [transcript, setTranscript] = useState('')
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [metrics, setMetrics] = useState<DictationMetrics>(EMPTY_METRICS)
  const [rawOutput, setRawOutput] = useState('')
  const [load, setLoad] = useState<LoadProgress | null>(null)
  const recorder = useRef<Recorder | null>(null)
  const asrReady = useRef<Promise<void> | null>(null)
  const llmReady = useRef<Promise<void> | null>(null)
  const run = useRef(0)

  useEffect(() => onLoadProgress((p) => setLoad(p.total > 0 && p.loaded >= p.total ? null : p)), [])

  const patch = (m: Partial<DictationMetrics>) => setMetrics((prev) => ({ ...prev, ...m }))

  const probe = useCallback(async () => {
    const { result } = await dictationEngine.probe()
    patch({ device: result.device === 'webgpu' ? `WebGPU${result.f16 ? ' f16' : ''}` : 'WASM' })
  }, [])

  const ensureAsr = useCallback(() => {
    asrReady.current ??= (async () => {
      await probe()
      const { ms } = await dictationEngine.loadAsr()
      patch({ asrLoadMs: ms, storageMB: await storageUsedMB() })
    })().catch((e) => {
      asrReady.current = null
      throw e
    })
    return asrReady.current
  }, [probe])

  const ensureLlm = useCallback(() => {
    llmReady.current ??= (async () => {
      await probe()
      const { ms } = await dictationEngine.loadLlm()
      patch({ llmLoadMs: ms, storageMB: await storageUsedMB() })
    })().catch((e) => {
      llmReady.current = null
      throw e
    })
    return llmReady.current
  }, [probe])

  const fail = (stage: Stage, e: unknown, token: number) => {
    if (token !== run.current) return
    emitErrorToast(STAGE_TITLE[stage], explain(stage, e))
    setStatus('idle')
  }

  const extract = useCallback(async (text: string, which: ExtractEngine = engine) => {
    if (!text.trim()) return
    const token = run.current
    setStatus('extracting')
    setRawOutput('')
    let stage: Stage = which === 'llm' ? 'llm' : 'extract'
    try {
      const t0 = performance.now()
      let extraction
      if (which === 'llm') {
        await ensureLlm()
        const { result, ms } = await dictationEngine.generate(llmMessages(text))
        if (token !== run.current) return
        setRawOutput(result)
        const parsed = parseLlmOutput(result)
        if (parsed.error) emitErrorToast('Language model output', parsed.error)
        extraction = parsed.extraction
        stage = 'extract'
        patch({ llmMs: ms })
      } else {
        extraction = ruleExtract(text)
      }
      if (token !== run.current) return
      const list = buildProposals(extraction, text)
      patch({ extractMs: Math.round(performance.now() - t0) })
      setProposals(list)
      if (list.length === 0) emitErrorToast('Nothing found for the card', `Heard: "${text.trim()}"`)
      setChecked(new Set(list.filter((p) => p.placeable).map((p) => p.id)))
      setStatus('review')
    } catch (e) {
      fail(stage, e, token)
    }
  }, [engine, ensureLlm])

  const start = useCallback(async () => {
    setProposals([])
    setTranscript('')
    try {
      recorder.current = await startPcmRecording()
      setStatus('recording')
      void ensureAsr().catch(() => undefined)
      if (engine === 'llm') void ensureLlm().catch(() => undefined)
    } catch (e) {
      fail('mic', e, run.current)
    }
  }, [engine, ensureAsr, ensureLlm])

  const stop = useCallback(async () => {
    const rec = recorder.current
    recorder.current = null
    if (!rec) return
    const token = run.current
    setStatus('transcribing')
    let stage: Stage = 'record'
    try {
      const { audio, duration } = await rec.stop()
      patch({ audioSec: Math.round(duration * 10) / 10 })
      if (audio.length === 0) throw new Error('No audio was recorded. Hold the mic open longer.')
      stage = 'asr'
      await ensureAsr()
      const { result, ms } = await dictationEngine.transcribe(audio)
      if (token !== run.current) return
      patch({ asrMs: ms })
      setTranscript(result)
      if (!result.trim()) {
        emitErrorToast('Nothing heard', 'The speech model heard no words. Speak closer to the mic.')
        setStatus('idle')
        return
      }
      await extract(result)
    } catch (e) {
      fail(stage, e, token)
    }
  }, [ensureAsr, extract])

  const cancel = useCallback(() => {
    recorder.current?.cancel()
    recorder.current = null
    setStatus('idle')
  }, [])

  const toggle = useCallback((id: string) => {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const apply = useCallback(() => {
    const chosen = proposals.filter((p) => checked.has(p.id) && p.placeable)
    const n = applyProposals(chosen)
    setProposals([])
    setChecked(new Set())
    setStatus('idle')
    return n
  }, [proposals, checked])

  const reset = useCallback(() => {
    run.current++
    recorder.current?.cancel()
    recorder.current = null
    setProposals([])
    setChecked(new Set())
    setTranscript('')
    setRawOutput('')
    setStatus('idle')
  }, [])

  return {
    engine, setEngine, status, transcript, setTranscript, proposals, checked, metrics, rawOutput, load,
    start, stop, cancel, extract, toggle, apply, reset,
  }
}
