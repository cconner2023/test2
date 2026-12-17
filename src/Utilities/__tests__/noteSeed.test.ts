import { describe, it, expect } from 'vitest'
import {
  EMPTY_SEED, applyDdxSeed, applyHpiSeed, applyPeSeed, applyPlanSeed, linkedFindings, planSeedMarks, remapMarks,
  type MarkedNote, type NoteSeed,
} from '../noteSeed'
import type { SeedClause } from '../algorithmNoteRouting'
import { generatePlanText, parsePlanState } from '../../Components/Plan'
import { makeTemplatePEState } from '../../Components/Provider/ProviderPESections'
import { MASTER_BLOCKS } from '../../Data/PhysicalExamData'

const clauses = (reports: string[], denies: string[], cc = 'sore throat'): SeedClause[] => [
  { intro: 'Presents with ', sep: ' and ', items: [{ id: 'cc', text: cc }] },
  { intro: 'Reports ', sep: ', ', items: reports.map(t => ({ id: `reports:${t}`, text: t })) },
  { intro: 'Denies ', sep: ', ', items: denies.map(t => ({ id: `denies:${t}`, text: t })) },
].filter(c => c.items.length > 0)

const empty: MarkedNote = { text: '', marks: [] }
const type = (doc: MarkedNote, text: string): MarkedNote => ({ text, marks: remapMarks(doc.text, text, doc.marks) })
const labels = (doc: MarkedNote) => doc.marks.map(m => doc.text.slice(m.start, m.end))

describe('applyHpiSeed', () => {
  const first = clauses(['cough', 'fever'], ['rash'])

  it('builds the sentence from an empty note', () => {
    const doc = applyHpiSeed(empty, [], first)
    expect(doc.text).toBe('Presents with sore throat. Reports cough, fever. Denies rash.')
    expect(labels(doc)).toEqual(['sore throat', 'cough', 'fever', 'rash'])
  })

  it('moves a changed answer and keeps typed text', () => {
    const doc = applyHpiSeed(empty, [], first)
    const typed = type(doc, `${doc.text} Onset after a field exercise.`)
    const next = applyHpiSeed(typed, first, clauses(['fever'], ['cough', 'rash'], 'sore throat for 3 days'))
    expect(next.text).toBe('Presents with sore throat for 3 days. Reports fever. Denies cough, rash. Onset after a field exercise.')
    expect(labels(next)).toEqual(['sore throat for 3 days', 'fever', 'cough', 'rash'])
  })

  it('removes and restores a whole clause in order', () => {
    const doc = applyHpiSeed(empty, [], first)
    const none = clauses([], ['rash'])
    const gone = applyHpiSeed(doc, first, none)
    expect(gone.text).toBe('Presents with sore throat. Denies rash.')
    expect(applyHpiSeed(gone, none, first).text).toBe(doc.text)
  })

  it('does not restore a deleted variable or overwrite an edited one', () => {
    const doc = applyHpiSeed(empty, [], first)
    const typed = type(type(doc, doc.text.replace('cough, ', '')), 'Presents with sore throat. Reports feverish. Denies rash.')
    expect(labels(typed)).toEqual(['sore throat', 'rash'])
    expect(applyHpiSeed(typed, first, first).text).toBe(typed.text)
    expect(applyHpiSeed(typed, first, clauses(['cough', 'fever'], [])).text).toBe('Presents with sore throat. Reports feverish.')
  })

  it('keeps a cleared note clear when the algorithm does not change', () => {
    expect(applyHpiSeed(type(applyHpiSeed(empty, [], first), ''), first, first).text).toBe('')
  })
})

describe('applyPeSeed', () => {
  const block = MASTER_BLOCKS.find(b => b.findings.filter(f => f.normal && f.abnormals.length > 0).length >= 2)!
  const [a, b] = block.findings.filter(f => f.normal && f.abnormals.length > 0)
  const seed = (normals: string[], abnormals: string[]): NoteSeed => ({
    ...EMPTY_SEED, peBlockKeys: [block.key],
    peItems: { [block.key]: { status: 'normal', selectedNormals: normals, selectedAbnormals: abnormals, findings: '' } },
  })
  const one = seed([a.key], [])
  const two = seed([], [a.abnormals[0].key])

  it('flips a linked finding and keeps a manual finding', () => {
    const start = applyPeSeed(makeTemplatePEState([], {}), [], EMPTY_SEED, one, [])
    expect(start.blockKeys).toEqual([block.key])
    const item = start.state.items[block.key]
    const manual = { ...start.state, items: { [block.key]: { ...item, selectedNormals: [a.key, b.key], findings: 'scar' } } }
    const next = applyPeSeed(manual, start.blockKeys, one, two, []).state.items[block.key]
    expect(next).toMatchObject({ status: 'abnormal', selectedNormals: [b.key], selectedAbnormals: [a.abnormals[0].key], findings: 'scar' })
    expect(linkedFindings({ [block.key]: next }, two)[block.key]).toEqual([a.key])
  })

  it('keeps a finding that the medic overrode', () => {
    const state = makeTemplatePEState([block.key], { [block.key]: { status: 'not-examined', selectedNormals: [], selectedAbnormals: [], findings: '' } })
    expect(applyPeSeed(state, [block.key], one, two, []).state).toBe(state)
  })

  it('drops an empty seeded system but not a template system', () => {
    const start = applyPeSeed(makeTemplatePEState([], {}), [], EMPTY_SEED, one, [])
    expect(applyPeSeed(start.state, start.blockKeys, one, EMPTY_SEED, []).blockKeys).toEqual([])
    expect(applyPeSeed(start.state, start.blockKeys, one, EMPTY_SEED, [block.key]).blockKeys).toEqual([block.key])
  })
})

describe('applyPlanSeed', () => {
  const tags = { referral: [], meds: [], radiology: [], lab: [], followUp: [] }
  const parse = (text: string) => parsePlanState(text, tags, [])

  it('swaps seeded orders and keeps typed orders', () => {
    const one = parse('Lab: CBC; Strep')
    const two = parse('Lab: Strep; Mono')
    const typed = parse('Lab: CBC; Strep; CMP')
    typed.additional = 'Call if worse'
    const next = applyPlanSeed(typed, one, two)
    expect(next.states.lab.selectedTags).toEqual(['Strep', 'CMP', 'Mono'])
    expect(generatePlanText(next)).toContain('Call if worse')
    expect(applyPlanSeed(next, two, two)).toBe(next)
  })

  it('marks only seeded segments', () => {
    const text = 'Lab: CBC; CMP\nInstructions: Rest'
    const marks = planSeedMarks(text, 'Lab: CBC\nInstructions: Rest')
    expect(marks.map(m => text.slice(m.start, m.end))).toEqual(['CBC', 'Rest'])
  })
})

describe('applyDdxSeed', () => {
  it('follows the algorithm until the medic adds one', () => {
    expect(applyDdxSeed([], [], ['URI'])).toEqual(['URI'])
    expect(applyDdxSeed(['URI'], ['URI'], ['Strep'])).toEqual(['Strep'])
    expect(applyDdxSeed(['URI', 'Flu'], ['URI'], ['Strep'])).toEqual(['Flu'])
    expect(applyDdxSeed([], ['URI'], ['URI'])).toEqual([])
  })
})
