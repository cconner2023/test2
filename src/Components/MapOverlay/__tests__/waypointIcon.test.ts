/**
 * Tests for WaypointIcon SVG string generator used by Leaflet divIcon.
 */

import { describe, it, expect } from 'vitest'
import { waypointIconSvg } from '../WaypointIcon'
import { WAYPOINT_LABELS, WAYPOINT_CATEGORIES } from '../../../Types/MapOverlayTypes'
import type { WaypointType } from '../../../Types/MapOverlayTypes'

describe('expanded waypoint glyph set', () => {
  const ALL: WaypointType[] = [
    'circle', 'cross', 'triangle',
    'friendly', 'enemy', 'neutral',
    'lz', 'pz', 'dz',
    'ccp', 'axp', 'obj', 'rally',
    'hazard', 'target', 'supply', 'vehicle', 'medic', 'comms',
  ]

  it('every glyph has a human-readable label', () => {
    for (const g of ALL) expect(WAYPOINT_LABELS[g]).toBeTruthy()
  })

  it('every glyph appears in exactly one category', () => {
    const seen = new Set<string>()
    for (const cat of WAYPOINT_CATEGORIES) {
      for (const t of cat.types) {
        expect(seen.has(t)).toBe(false)
        seen.add(t)
      }
    }
    for (const g of ALL) expect(seen.has(g)).toBe(true)
  })

  it('every glyph renders to a valid SVG fragment', () => {
    for (const g of ALL) {
      const svg = waypointIconSvg(g, '#3b82f6')
      expect(svg).toContain('<svg')
      expect(svg).toContain('</svg>')
      expect(svg.length).toBeGreaterThan(50)
    }
  })

  it('falls back to circle for unknown legacy types', () => {
    const svg = waypointIconSvg('not-a-real-type', '#3b82f6')
    expect(svg).toContain('<svg')
    expect(svg).toContain('<circle')
  })
})


describe('waypointIconSvg', () => {
  it('returns valid SVG markup', () => {
    const svg = waypointIconSvg('circle', '#3B82F6')
    expect(svg).toContain('<svg')
    expect(svg).toContain('</svg>')
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
  })

  it('uses the provided color as stroke (inline style so CSS vars resolve)', () => {
    const svg = waypointIconSvg('circle', 'var(--color-themeblue2)')
    expect(svg).toContain('stroke: var(--color-themeblue2)')
  })

  it('respects custom size', () => {
    const svg = waypointIconSvg('circle', '#000', 40)
    expect(svg).toContain('width="40"')
    expect(svg).toContain('height="40"')
  })

  it('renders one frame circle and an outline glyph for circle', () => {
    const svg = waypointIconSvg('circle', '#000', 28)
    expect((svg.match(/<circle /g) ?? []).length).toBe(1)
    expect((svg.match(/<path /g) ?? []).length).toBe(1)
    expect(svg).not.toContain('<text')
  })

  it('renders letter glyphs for landing zones', () => {
    const svg = waypointIconSvg('lz', '#000', 28)
    expect(svg).toContain('>H</text>')
  })

  it('renders a single glyph path inside the frame for triangle', () => {
    const svg = waypointIconSvg('triangle', '#000', 28)
    expect((svg.match(/<path /g) ?? []).length).toBe(1)
    expect((svg.match(/<circle /g) ?? []).length).toBe(1)
  })

  it('adds a selection ring when selected', () => {
    const normal = waypointIconSvg('circle', '#000', 28, false)
    const selected = waypointIconSvg('circle', '#000', 28, true)
    expect((selected.match(/<circle /g) ?? []).length).toBe(
      (normal.match(/<circle /g) ?? []).length + 1,
    )
  })

  it('falls back to circle for unknown legacy waypoint types', () => {
    const legacy = waypointIconSvg('hlz', '#000', 28)
    const circle = waypointIconSvg('circle', '#000', 28)
    expect(legacy).toBe(circle)
  })
})
