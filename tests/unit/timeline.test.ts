import { describe, expect, it } from 'vitest'
import type { OpRecord } from '../../shared/types'
import { buildTimeline } from '../../src/data/timeline'

const op = (seq: number, clientAt: number, change: Partial<OpRecord> = {}): OpRecord => ({
  type: 'inc',
  seat: 'a',
  targetId: null,
  by: 'u1',
  delta: 1,
  status: 'applied',
  reason: null,
  undoneBy: null,
  after: { a: 0, b: 0 },
  seq,
  clientAt,
  at: clientAt,
  ...change,
})

describe('buildTimeline', () => {
  it('sin operaciones es una línea a cero entre el principio y el final', () => {
    expect(buildTimeline([], 10, 20)).toEqual([
      { at: 10, counts: { a: 0, b: 0 } },
      { at: 20, counts: { a: 0, b: 0 } },
    ])
  })

  it('coloca lo contado sin conexión en su hora, no en la de llegada', () => {
    const steps = buildTimeline([op(0, 15), op(1, 12, { seat: 'b' })], 10, 20)
    expect(steps.map(({ counts }) => [counts.a, counts.b])).toEqual([[0, 0], [0, 1], [1, 1], [1, 1]])
  })

  it('omite lo deshecho y lo rechazado', () => {
    const steps = buildTimeline(
      [op(0, 11, { undoneBy: 'x' }), op(1, 12, { type: 'undo', delta: -1 }), op(2, 13, { status: 'rejected', delta: 0 }), op(3, 14)],
      10,
      20,
    )
    expect(steps.at(-1)!.counts).toEqual({ a: 1, b: 0 })
    expect(steps).toHaveLength(3)
  })

  it('un reloj mal puesto no saca la gráfica de la comida', () => {
    const steps = buildTimeline([op(0, 1), op(1, 999)], 10, 20)
    expect(steps.every(({ at }) => at >= 10 && at <= 20)).toBe(true)
  })
})
