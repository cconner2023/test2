import { describe, it, expect } from 'vitest'
import { resolveExact } from '../searchResolver'

describe('resolveExact mgrs', () => {
  it('accepts spaced army form', () => {
    const r = resolveExact('18S UJ 23371 06519')
    expect(r).not.toBeNull()
    expect(r!.lat).toBeCloseTo(38.89, 1)
  })
  it('accepts 100m precision', () => {
    expect(resolveExact('18S UJ 233 065')).not.toBeNull()
  })
  it('accepts compact', () => {
    expect(resolveExact('18SUJ2337106519')).not.toBeNull()
  })
  it('rejects odd digits', () => {
    expect(resolveExact('18S UJ 2337 065')).toBeNull()
  })
  it('still resolves utm and latlng', () => {
    expect(resolveExact('18N 323371 4306519')).not.toBeNull()
    expect(resolveExact('38.89767, -77.03655')).not.toBeNull()
  })
})
