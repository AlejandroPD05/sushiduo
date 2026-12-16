import { describe, expect, it } from 'vitest'
import { externalTargets, reduceOps, type KnownOp } from '../../shared/counter'
import { MAX_PIECES } from '../../shared/limits'
import type { OpInput, Seat } from '../../shared/types'

const inc = (id: string, seat: Seat = 'a'): OpInput => ({ id, type: 'inc', seat, clientAt: 1 })
const dec = (id: string, seat: Seat = 'a'): OpInput => ({ id, type: 'dec', seat, clientAt: 1 })
const undo = (id: string, targetId: string): OpInput => ({ id, type: 'undo', targetId, clientAt: 1 })
const zero = { a: 0, b: 0 }

describe('reduceOps', () => {
  it('suma y resta por separado a cada persona', () => {
    const { counts } = reduceOps(zero, [inc('1'), inc('2'), inc('3', 'b'), dec('4')], 'u')
    expect(counts).toEqual({ a: 1, b: 1 })
  })

  it('no modifica el marcador de entrada', () => {
    const start = { a: 2, b: 2 }
    reduceOps(start, [inc('1')], 'u')
    expect(start).toEqual({ a: 2, b: 2 })
  })

  it('rechaza bajar de cero y sigue con el resto del lote', () => {
    const { counts, outcomes } = reduceOps(zero, [dec('1'), inc('2')], 'u')
    expect(counts.a).toBe(1)
    expect(outcomes.map((o) => o.reason)).toEqual(['below-zero', null])
  })

  it('rechaza pasar del máximo', () => {
    const { counts, outcomes } = reduceOps({ a: MAX_PIECES, b: 0 }, [inc('1')], 'u')
    expect(counts.a).toBe(MAX_PIECES)
    expect(outcomes[0]!.reason).toBe('over-limit')
  })

  it('ignora operaciones ya registradas, aplicadas o rechazadas', () => {
    const base: KnownOp = { type: 'inc', seat: 'a', by: 'u', delta: 1, status: 'applied', undoneBy: null }
    const known = new Map([['1', base], ['2', { ...base, type: 'dec', delta: 0, status: 'rejected' } as KnownOp]])
    const { counts, outcomes } = reduceOps({ a: 5, b: 0 }, [inc('1'), dec('2')], 'u', known)
    expect(counts.a).toBe(5)
    expect(outcomes).toHaveLength(0)
  })

  it('deshace sumas y restas del propio lote', () => {
    expect(reduceOps({ a: 3, b: 0 }, [inc('1'), undo('2', '1')], 'u').counts.a).toBe(3)
    expect(reduceOps({ a: 3, b: 0 }, [dec('1'), undo('2', '1')], 'u').counts.a).toBe(3)
  })

  it('no deshace dos veces la misma operación', () => {
    const { counts, outcomes } = reduceOps({ a: 3, b: 0 }, [inc('1'), undo('2', '1'), undo('3', '1')], 'u')
    expect(counts.a).toBe(3)
    expect(outcomes[2]!.reason).toBe('nothing-to-undo')
  })

  it('no deshace operaciones de la otra persona, rechazadas, deshechas o desconocidas', () => {
    const base: KnownOp = { type: 'inc', seat: 'a', by: 'otra', delta: 1, status: 'applied', undoneBy: null }
    const known = new Map<string, KnownOp>([
      ['ajena', base],
      ['rechazada', { ...base, by: 'u', status: 'rejected', delta: 0 }],
      ['deshecha', { ...base, by: 'u', undoneBy: 'x' }],
    ])
    const ops = [undo('1', 'ajena'), undo('2', 'rechazada'), undo('3', 'deshecha'), undo('4', 'nada')]
    const { counts, outcomes } = reduceOps({ a: 4, b: 0 }, ops, 'u', known)
    expect(counts.a).toBe(4)
    expect(outcomes.map((o) => o.reason)).toEqual(['not-yours', 'nothing-to-undo', 'nothing-to-undo', 'nothing-to-undo'])
  })

  it('un deshacer que dejaría el marcador en negativo se rechaza sin marcar el objetivo', () => {
    const base: KnownOp = { type: 'inc', seat: 'a', by: 'u', delta: 1, status: 'applied', undoneBy: null }
    const { counts, outcomes, undone } = reduceOps(zero, [undo('2', '1')], 'u', new Map([['1', base]]))
    expect(counts.a).toBe(0)
    expect(outcomes[0]!.reason).toBe('below-zero')
    expect(undone.size).toBe(0)
  })

  it('lista solo los objetivos que están fuera del lote', () => {
    expect(externalTargets([inc('1'), undo('2', '1'), undo('3', 'fuera')])).toEqual(['fuera'])
  })
})
