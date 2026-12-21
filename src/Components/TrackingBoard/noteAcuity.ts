import { detectEncodedNote } from '../../Utilities/noteDecode'
import { isEncryptedBarcode, decryptBarcode, parseNoteEncoding, findAlgorithmByCode, reconstructCardStates } from '../../Utilities/NoteCodec'
import { moreSevereDisposition } from '../../Utilities/dispositionSeverity'
import { withTimeout } from '../../Utilities/withTimeout'
import { logError } from '../../Utilities/ErrorHandler'
import type { dispositionType } from '../../Types/AlgorithmTypes'
import type { TrackingAcuity, TrackingEditDraft } from './trackingModel'

const ACUITY_OF: Partial<Record<dispositionType['type'], TrackingAcuity>> = { 'CAT I': 1, 'CAT II': 2, 'CAT III': 3 }

async function noteDisposition(text: string): Promise<dispositionType | null> {
  const token = detectEncodedNote(text)?.token
  if (!token) return null
  const ascii = isEncryptedBarcode(token) ? await withTimeout(decryptBarcode(token), 5000, 'noteAcuity.decrypt') : token
  if (!ascii) return null
  const parsed = parseNoteEncoding(ascii)
  if (!parsed) return null
  const walk = parsed.providerAlgorithm ? { ...parsed, ...parsed.providerAlgorithm } : parsed
  if (walk.symptomCode === 'PRV') return null
  const options = findAlgorithmByCode(walk.symptomCode)
  return options?.length ? reconstructCardStates(options, walk).disposition : null
}

export async function draftAcuity(d: TrackingEditDraft): Promise<TrackingAcuity | null> {
  const texts = [...(d.added ?? []).map(a => a.text), d.newComment].filter(t => t.trim())
  if (texts.length === 0) return null
  const found = await Promise.all(texts.map(t => noteDisposition(t).catch(e => { logError('noteAcuity', e); return null })))
  const worst = found.reduce<dispositionType | null>((a, b) => moreSevereDisposition(a, b), null)
  return worst ? ACUITY_OF[worst.type] ?? null : null
}
