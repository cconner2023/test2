import { describe, it, expect, beforeEach, vi } from 'vitest'

const { downloaded } = vi.hoisted(() => ({ downloaded: [] as string[] }))

vi.mock('../downloadUtils', () => ({
  downloadCSVString: (csv: string) => { downloaded.push(csv) },
}))

import {
  exportProviderTemplatesCSV,
  exportTemplatesCSV,
  parseNoteBlocksCSV,
  type NoteBlocksCSVKind,
} from '../noteBlocksCSV'
import type { ProviderNoteTemplate, TextExpander } from '../../Data/User'

function parseCsvText(text: string, kind: NoteBlocksCSVKind) {
  return parseNoteBlocksCSV(new File([text], 'import.csv', { type: 'text/csv' }), kind)
}

function toCrlfEverywhere(csv: string): string {
  return csv.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')
}

function lastDownload(): string {
  const csv = downloaded[downloaded.length - 1]
  if (!csv) throw new Error('nothing was exported')
  return csv
}

describe('noteBlocksCSV CRLF round trip', () => {
  beforeEach(() => { downloaded.length = 0 })

  it('exports provider templates with CRLF row endings', () => {
    exportProviderTemplatesCSV([{ id: 'p1', name: 'Sick Call', planText: 'one' }], [])
    expect(lastDownload()).toContain('\r\n')
  })

  it('round-trips provider template text through a CRLF re-save', async () => {
    const source: ProviderNoteTemplate = {
      id: 'p1',
      name: 'Sick Call',
      hpiText: 'HPI line one\nHPI line two',
      peText: 'PE line one\nPE line two',
      assessmentText: 'A line one\nA line two',
      planText: 'Plan line one\nPlan line two',
    }
    exportProviderTemplatesCSV([source], [])

    const parsed = await parseCsvText(toCrlfEverywhere(lastDownload()), 'providerTemplates')

    expect(parsed.errors).toEqual([])
    const t = parsed.providerTemplates?.[0]
    expect(t?.name).toBe('Sick Call')
    expect(t?.hpiText).toBe(source.hpiText)
    expect(t?.peText).toBe(source.peText)
    expect(t?.assessmentText).toBe(source.assessmentText)
    expect(t?.planText).toBe(source.planText)
    expect(JSON.stringify(t)).not.toContain('\\r')
  })

  it('parses a hand-built CRLF provider CSV without stray carriage returns', async () => {
    const csv = [
      'Name,HPI Shortcuts,HPI Text,PE Blocks,PE Text,Assessment Shortcuts,Assessment Text,Plan Order Set,Plan Shortcuts,Plan Text',
      'Ankle Sprain,,"Twisted ankle.\r\nNo fall.",Musculoskeletal,"Swelling.\r\nTTP lateral.",,"Sprain.\r\nGrade II.",,,"RICE.\r\nRTC 72h."',
    ].join('\r\n')

    const parsed = await parseCsvText(csv, 'providerTemplates')

    const t = parsed.providerTemplates?.[0]
    expect(parsed.errors).toEqual([])
    expect(t?.hpiText).toBe('Twisted ankle.\nNo fall.')
    expect(t?.peText).toBe('Swelling.\nTTP lateral.')
    expect(t?.assessmentText).toBe('Sprain.\nGrade II.')
    expect(t?.planText).toBe('RICE.\nRTC 72h.')
    expect(t?.peBlockKeys?.length).toBe(1)
  })

  it('round-trips a multi-line text template body through a CRLF re-save', async () => {
    const source: TextExpander = { abbr: 'sickcall', expansion: 'Line one\nLine two\nLine three' }
    exportTemplatesCSV([source])

    const parsed = await parseCsvText(toCrlfEverywhere(lastDownload()), 'templates')

    expect(parsed.errors).toEqual([])
    const e = parsed.data?.textExpanders?.[0]
    expect(e?.abbr).toBe('sickcall')
    expect(e?.expansion).toBe(source.expansion)
    expect(JSON.stringify(parsed.data)).not.toContain('\\r')
  })

  it('splits a CRLF-separated order set cell into clean tags', async () => {
    const csv = [
      'Name,Medications,Lab,Radiology,Referral,Follow-Up,Instructions',
      'URI,"Acetaminophen 1000mg\r\nIbuprofen 800mg",,,,,"Rest\r\nFluids"',
    ].join('\r\n')

    const parsed = await parseCsvText(csv, 'orderSets')

    expect(parsed.errors).toEqual([])
    expect(parsed.data?.planOrderSets?.[0].presets.meds).toEqual(['Acetaminophen 1000mg', 'Ibuprofen 800mg'])
    expect(parsed.data?.planInstructionTags).toEqual(['Rest', 'Fluids'])
  })
})
