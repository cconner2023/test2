import { describe, it, expect } from 'vitest'
import { parsePEText } from '../PhysicalExam'

describe('parsePEText with CRLF input', () => {
  it('recognizes a legacy Vital Signs header and parses the vitals under it', () => {
    const text = ['Vital Signs', 'HR: 70 bpm', 'RR: 16 /min', '', 'GENERAL: Normal'].join('\r\n')

    const state = parsePEText(text, 'A')

    expect(state.vitals?.hr).toBe('70')
    expect(state.vitals?.rr).toBe('16')
    expect(state.additional).toBe('')
    expect(JSON.stringify(state)).not.toContain('\\r')
  })

  it('skips a HEENT category header instead of dumping it into additional findings', () => {
    const text = ['HEENT', 'GENERAL: Normal'].join('\r\n')

    const state = parsePEText(text, 'A')

    expect(state.additional).toBe('')
    expect(Object.keys(state.items)).toContain('gen')
  })

  it('keeps additional findings free of carriage returns', () => {
    const text = ['GENERAL: Normal', '', 'Additional Findings: first', 'second'].join('\r\n')

    const state = parsePEText(text, 'A')

    expect(state.additional).toBe('first\nsecond')
  })

  it('still parses an LF-only note', () => {
    const text = ['Vital Signs', 'HR: 70 bpm', '', 'HEENT', 'GENERAL: Normal'].join('\n')

    const state = parsePEText(text, 'A')

    expect(state.vitals?.hr).toBe('70')
    expect(state.additional).toBe('')
  })
})
