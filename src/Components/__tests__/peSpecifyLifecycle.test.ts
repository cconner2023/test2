import { describe, it, expect } from 'vitest'
import { parsePEText, generatePEText } from '../PhysicalExam'
import { MASTER_BLOCK_LIBRARY, stripSpecify, specifyHint, applySpecify } from '../../Data/PhysicalExamData'
import { encodePEState, decodePEState } from '../../Utilities/peCodec'
import type { PEState } from '../../Types/PETypes'

const abdState = (detail?: string): PEState => ({
  categoryLetter: 'A',
  laterality: 'right',
  spineRegion: 'lumbar',
  items: {
    abd: {
      status: 'abnormal',
      selectedNormals: ['soft'],
      selectedAbnormals: ['ttpSpecifyLocation'],
      specifyDetails: detail === undefined ? {} : { ttpSpecifyLocation: detail },
      findings: '',
    },
  },
  vitals: {},
  additional: '',
  mode: 'template',
  blockKeys: ['abd'],
  blockOrder: ['abd'],
})

describe('specify detail across post -> edit -> re-post', () => {
  it('omits the (specify) parenthetical when no detail was entered', () => {
    const text = generatePEText(abdState())
    expect(text).toContain('TTP')
    expect(text).not.toContain('specify')
  })

  it('reparses a blank-detail abnormal as the abnormal, not free text', () => {
    const text = generatePEText(abdState())
    const back = parsePEText(text, 'A')
    expect(back.items.abd.selectedAbnormals).toContain('ttpSpecifyLocation')
    expect(back.items.abd.findings).toBe('')
    expect(back.items.abd.specifyDetails?.ttpSpecifyLocation).toBeUndefined()
    expect(generatePEText(back)).toBe(text)
  })

  it('round-trips a multi-word detail and stays stable over a second edit', () => {
    const text = generatePEText(abdState('left lower quadrant'))
    expect(text).toContain('TTP: left lower quadrant')
    const back = parsePEText(text, 'A')
    expect(back.items.abd.specifyDetails?.ttpSpecifyLocation).toBe('left lower quadrant')
    expect(back.items.abd.findings).toBe('')
    const reposted = generatePEText(back)
    expect(reposted).toBe(text)
    expect(generatePEText(parsePEText(reposted, 'A'))).toBe(text)
  })

  it('keeps interior spaces and drops only the edges of a detail', () => {
    const text = generatePEText(abdState('  left  lower  quadrant  '))
    expect(text).toContain('TTP: left  lower  quadrant')
    const back = parsePEText(text, 'A')
    expect(back.items.abd.specifyDetails?.ttpSpecifyLocation).toBe('left  lower  quadrant')
  })

  it('treats a detail that is only spaces as blank', () => {
    const text = generatePEText(abdState('   '))
    expect(text).toContain('TTP')
    expect(text).not.toContain('TTP:')
    expect(parsePEText(text, 'A').items.abd.selectedAbnormals).toContain('ttpSpecifyLocation')
  })

  it('derives the input hint from the parenthetical', () => {
    expect(specifyHint('TTP (specify location)')).toBe('Specify location')
    expect(specifyHint('TTP (specify)')).toBe('Specify')
    expect(specifyHint('Rigidity')).toBe('')
    expect(applySpecify('TTP (specify location)')).toBe('TTP')
  })

  it('introduces only the one known ambiguity when labels lose the parenthetical', () => {
    const introduced: string[] = []
    for (const block of Object.values(MASTER_BLOCK_LIBRARY)) {
      if (!block) continue
      const byText = new Map<string, string>()
      for (const f of block.findings) {
        if (f.normal) byText.set(f.normal, f.normal)
        for (const a of f.abnormals) byText.set(a.label, a.label)
      }
      for (const f of block.findings) {
        for (const a of f.abnormals) {
          const base = stripSpecify(a.label)
          const prior = byText.get(base)
          if (base !== a.label && prior !== undefined) introduced.push(`${block.key}: ${base}`)
        }
      }
    }
    expect(introduced).toEqual(['msk: Decreased strength'])
  })

  it('keeps a mixed normal + abnormal line parseable after a repost', () => {
    const text = generatePEText(abdState('left lower quadrant'))
    expect(text).toBe('ABDOMEN: Soft. TTP: left lower quadrant')
    const back = parsePEText(text, 'A')
    expect(back.items.abd.selectedNormals).toContain('soft')
    expect(back.items.abd.selectedAbnormals).toContain('ttpSpecifyLocation')
    expect(back.items.abd.specifyDetails?.ttpSpecifyLocation).toBe('left lower quadrant')
    expect(back.items.abd.findings).toBe('')
    expect(generatePEText(back)).toBe(text)
  })

  it('still resolves legacy text that carries the parenthetical', () => {
    const back = parsePEText('ABDOMEN: Soft. TTP (specify location)', 'A')
    expect(back.items.abd.selectedAbnormals).toContain('ttpSpecifyLocation')
    expect(back.items.abd.findings).toBe('')
    expect(generatePEText(back)).toBe('ABDOMEN: Soft. TTP')
  })

  it('leaves examiner free text in the findings field', () => {
    const back = parsePEText('ABDOMEN: Soft. Guarding on deep palpation', 'A')
    expect(back.items.abd.selectedNormals).toContain('soft')
    expect(back.items.abd.findings).toBe('Guarding on deep palpation')
  })

})

describe('specify detail through the barcode re-encode that runs on every keystroke', () => {
  const roundTrip = (state: PEState) => decodePEState(encodePEState(state, 'A01'), 'A01')

  it('keeps a trailing space so the next word can be typed', () => {
    const back = roundTrip(abdState('left '))
    expect(back?.items.abd.specifyDetails?.ttpSpecifyLocation).toBe('left ')
  })

  it('keeps interior and leading spaces', () => {
    const back = roundTrip(abdState(' left  lower '))
    expect(back?.items.abd.specifyDetails?.ttpSpecifyLocation).toBe(' left  lower ')
  })

  it('keeps a trailing space in block free text', () => {
    const state = abdState()
    state.items.abd.findings = 'guarding '
    const back = roundTrip(state)
    expect(back?.items.abd.findings).toBe('guarding ')
  })

  it('keeps a trailing space in additional findings', () => {
    const state = abdState()
    state.additional = 'rebound '
    expect(roundTrip(state)?.additional).toBe('rebound ')
  })

  it('still renders the note text with the edges trimmed', () => {
    const back = roundTrip(abdState('left lower quadrant '))
    expect(generatePEText(back!)).toContain('TTP: left lower quadrant')
  })
})
