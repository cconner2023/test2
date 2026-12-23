import { describe, expect, it, vi } from 'vitest'
import { ruleExtract } from '../ruleExtract'
import { buildProposals } from '../proposals'
import { parseLlmOutput } from '../llmPrompt'
import { resolveRegion } from '../vocab'
import { applyProposals } from '../applyProposals'
import { useTC3Store } from '../../../stores/useTC3Store'

vi.mock('../../tc3Db')

const REPORT = 'GSW left thigh, CAT tourniquet left thigh at 1420. IV right forearm, TXA 2 grams IV at 1425. Ketamine 50 mg IV. Whole blood one unit. Pulse 110, BP 90 over 60, respirations 22, sat 94, alert. Urgent.'

describe('dictation rules', () => {
  it('extracts a full report', () => {
    const props = buildProposals(ruleExtract(REPORT), REPORT)
    const by = (g: string) => props.filter((p) => p.group === g)
    expect(by('Injury')[0]).toMatchObject({ label: 'Gunshot wound', detail: 'L Thigh (Front)', grounded: true })
    expect(by('Treatment')[0]).toMatchObject({ label: 'Tourniquet', grounded: true })
    expect(by('Treatment')[0].detail).toContain('14:20')
    expect(by('Access')).toHaveLength(1)
    expect(by('Medication').map((p) => p.detail)).toEqual(['2g · IV · 14:25', '50mg · IV'])
    expect(by('Fluid')[0].detail).toBe('1 unit')
    expect(by('Vitals')[0].detail).toBe('HR 110 · BP 90/60 · RR 22 · SpO2 94 · AVPU A')
    expect(by('Evac')[0].label).toBe('Urgent')
    expect(by('Mechanism').map((p) => p.label)).toEqual(['GSW'])
    expect(props.every((p) => p.grounded)).toBe(true)
  })

  it('places a tourniquet on an extremity phrase', () => {
    for (const t of ['Tourniquet left lower extremity', 'Tourniquet, left lower extremity.', 'tourniquet LLE']) {
      const [p] = buildProposals(ruleExtract(t), t)
      expect(p).toMatchObject({ label: 'Tourniquet', detail: 'L Thigh (Front)', placeable: true })
    }
    const t = 'TQ to the RUE at 1400'
    expect(buildProposals(ruleExtract(t), t)[0].detail).toBe('R Upper Arm (Front) · 14:00')
  })

  it('reads a pulse with a site and a short resp', () => {
    const t = 'TQ left leg, GSW right arm, pulse carotid 84, resp 18'
    const v = buildProposals(ruleExtract(t), t).find((p) => p.group === 'Vitals')
    expect(v).toMatchObject({ detail: 'HR 84 · RR 18', grounded: true })
    const u = 'radial pulse 90, resps 22'
    expect(buildProposals(ruleExtract(u), u)[0].detail).toBe('HR 90 · RR 22')
  })

  it('reads the casualty blood type apart from the unit type', () => {
    const t = 'Blood type O+, TQ left leg, left lower leg amputation, GSW right arm, 1 unit whole blood O- right arm IV, 2g TXA right tibia IO, pulse carotid 84'
    const props = buildProposals(ruleExtract(t), t)
    expect(props.map((p) => [p.group, p.label, p.detail].join('|'))).toEqual([
      'Casualty|Blood type|O+',
      'Mechanism|GSW|',
      'Injury|Amputation|L Lower Leg (Front)',
      'Injury|Gunshot wound|R Upper Arm (Front)',
      'Treatment|Tourniquet|L Thigh (Front)',
      'Access|IV access|R Upper Arm (Front)',
      'Access|IO access|R Lower Leg (Front)',
      'Medication|TXA|2g · IO',
      'Fluid|Whole Blood|1 unit · O- · IV',
      'Vitals|Vital signs|HR 84',
    ])
    expect(props.every((p) => p.grounded)).toBe(true)
    useTC3Store.getState().resetCard()
    applyProposals(props)
    const { casualty, markers, march } = useTC3Store.getState().card
    const line = (code: string) => markers.find((m) => m.id === markers.find((x) => x.code === code)?.accessId)?.code
    expect(casualty.bloodType).toBe('O+')
    expect([line('Whole Blood'), line('TXA')]).toEqual(['IV', 'IO'])
    expect(march.circulation.bloodProducts[0].type).toBe('Whole Blood O-')
    expect(markers.filter((m) => m.kind === 'intervention')).toHaveLength(2)
    expect(markers.some((m) => m.code === 'tourniquet')).toBe(true)
  })

  it('reads spoken blood types and ignores a unit type for the casualty', () => {
    for (const [t, v] of [['blood type O positive', 'O+'], ['Blood type is AB neg.', 'AB-'], ['blood group, A plus', 'A+'], ['1 unit whole blood O negative', ''], ['whole blood type O neg', ''], ['blood type O', '']]) {
      expect(ruleExtract(t).bloodType).toBe(v)
    }
    expect(ruleExtract('whole blood type O neg').fluids[0].bloodType).toBe('O-')
    expect(ruleExtract('blood type A positive 1 unit whole blood O negative')).toMatchObject({ bloodType: 'A+', fluids: [{ bloodType: 'O-' }] })
  })

  it('inherits the wound region for a following treatment', () => {
    const t = 'Gunshot wound right upper arm, tourniquet applied'
    const props = buildProposals(ruleExtract(t), t)
    expect(props.find((p) => p.group === 'Treatment')?.detail).toBe('R Upper Arm (Front)')
  })

  it('places a sided wound with no side at a default side', () => {
    const t = 'laceration to the thigh'
    const p = buildProposals(ruleExtract(t), t).find((x) => x.group === 'Injury')
    expect(p).toMatchObject({ placeable: true, detail: 'L Thigh (Front)' })
    expect(p?.issues).toContain('Default site L Thigh (Front)')
  })
})

describe('grounding of model output', () => {
  it('flags a dose the medic did not say', () => {
    const t = 'Ketamine 50 mg IV'
    const { extraction } = parseLlmOutput('{"meds":[{"name":"Ketamine","dose":"500mg","route":"IV","time":""}]}')
    const p = buildProposals(extraction, t)[0]
    expect(p.grounded).toBe(false)
    expect(p.issues.join(' ')).toContain('500')
  })

  it('flags a swapped side', () => {
    const t = 'tourniquet left thigh'
    const { extraction } = parseLlmOutput('{"treatments":[{"code":"tourniquet","region":"right thigh","time":""}]}')
    expect(buildProposals(extraction, t)[0].grounded).toBe(false)
  })

  it('reads JSON after a think block', () => {
    const { extraction, error } = parseLlmOutput('<think>x</think>{"triage":"Immediate"} trailing')
    expect(error).toBe('')
    expect(extraction.triage).toBe('Immediate')
  })

  it('resolves regions', () => {
    expect(resolveRegion('back of the left calf').region).toBe('lower-leg-left-back')
    expect(resolveRegion('right chest').region).toBe('chest-right')
    expect(resolveRegion('belly').region).toBe('abdomen')
  })
})
