import { describe, it, expect, vi } from 'vitest'
import { beginPointerDrag } from '../GestureUtils'

vi.mock('../clipboardUtils', () => ({ copyText: vi.fn() }))

const fire = (type: string, clientX: number, clientY: number) => {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(ev, { pointerId: 1, isPrimary: true, clientX, clientY })
  window.dispatchEvent(ev)
}

const start = (pointerType: string) => {
  const onMove = vi.fn()
  const onEnd = vi.fn()
  beginPointerDrag({ pointerId: 1, pointerType, clientX: 1760, clientY: 146, currentTarget: null }, { onMove, onEnd })
  return { onMove, onEnd }
}

describe('beginPointerDrag', () => {
  it('follows mousemove when pointermove reports a false position', () => {
    const { onMove, onEnd } = start('mouse')
    fire('mousedown', 1760, 146)
    fire('pointermove', 1669, 151)
    fire('mousemove', 1669, 151)
    fire('pointermove', 1743.625, 153)
    fire('mousemove', 1509, 153)
    fire('pointermove', 1864.125, 147)
    fire('mousemove', 691, 147)
    fire('pointerup', 1855.125, 145)
    expect(onMove.mock.calls).toEqual([[1669, 151], [1509, 153], [691, 147]])
    expect(onEnd.mock.calls).toEqual([[691, 147]])
    fire('mousemove', 10, 10)
    expect(onMove).toHaveBeenCalledTimes(3)
  })

  it('follows pointermove when no mouse event arrives', () => {
    const { onMove, onEnd } = start('mouse')
    fire('pointermove', 1700, 150)
    fire('pointerup', 0, 0)
    expect(onMove.mock.calls).toEqual([[1700, 150]])
    expect(onEnd.mock.calls).toEqual([[1700, 150]])
  })

  it('puts the input rate and the frame rate in the trace', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    beginPointerDrag({ pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, currentTarget: null }, { trace: true })
    fire('pointermove', 5, 5)
    fire('mousemove', 5, 5)
    fire('pointerup', 5, 5)
    const lines = String(log.mock.calls[0][0]).split('\n')
    log.mockRestore()
    expect(lines[0]).toMatch(/^rate s [\d.]+ mousemove\/s [\d.]+ frames\/s [\d.]+ maxgap [\d.]+$/)
    const columns = lines.find((l) => l.startsWith('t type'))!.split(' ').length
    const row = lines.find((l) => l.includes(' mousemove '))!
    expect(row.replace('[object Window]', 'window').split(' ')).toHaveLength(columns)
  })

  it('ignores mouse events during a touch drag', () => {
    const { onMove, onEnd } = start('touch')
    fire('pointermove', 1700, 150)
    fire('mousemove', 5, 5)
    fire('pointerup', 0, 0)
    expect(onMove.mock.calls).toEqual([[1700, 150]])
    expect(onEnd.mock.calls).toEqual([[1700, 150]])
  })
})
