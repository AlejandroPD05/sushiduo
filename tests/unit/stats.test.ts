import { describe, expect, it } from 'vitest'
import { decideResult } from '../../shared/result'
import { computeStats } from '../../shared/stats'

const game = (id: string, a: number, b: number, finishedAt: number) => ({ id, counts: { a, b }, finishedAt })

describe('decideResult', () => {
  it('decide ganador, diferencia y empate', () => {
    expect(decideResult({ a: 20, b: 17 })).toEqual({ winner: 'a', diff: 3 })
    expect(decideResult({ a: 1, b: 9 })).toEqual({ winner: 'b', diff: 8 })
    expect(decideResult({ a: 12, b: 12 })).toEqual({ winner: 'tie', diff: 0 })
  })
})

describe('computeStats', () => {
  it('sin encuentros no inventa nada', () => {
    const stats = computeStats([])
    expect(stats).toMatchObject({ total: 0, ties: 0, best: null, widest: null, currentStreak: null, longestStreak: null })
    expect(stats.average).toEqual({ a: 0, b: 0 })
  })

  it('calcula totales, medias y marcas con independencia del orden de llegada', () => {
    const stats = computeStats([game('3', 10, 10, 3), game('1', 20, 15, 1), game('2', 12, 24, 2)])
    expect(stats.total).toBe(3)
    expect(stats.wins).toEqual({ a: 1, b: 1 })
    expect(stats.ties).toBe(1)
    expect(stats.pieces).toEqual({ a: 42, b: 49 })
    expect(stats.average.a).toBeCloseTo(14)
    expect(stats.average.b).toBeCloseTo(49 / 3)
    expect(stats.best).toEqual({ seat: 'b', pieces: 24, id: '2' })
    expect(stats.widest).toEqual({ seat: 'b', diff: 12, id: '2' })
    expect(stats.sequence.map((s) => s.id)).toEqual(['1', '2', '3'])
  })

  it('un empate corta la racha y se recuerda la más larga', () => {
    const stats = computeStats([
      game('1', 2, 1, 1), game('2', 2, 1, 2), game('3', 2, 1, 3), game('4', 1, 1, 4), game('5', 1, 2, 5),
    ])
    expect(stats.longestStreak).toEqual({ seat: 'a', length: 3 })
    expect(stats.currentStreak).toEqual({ seat: 'b', length: 1 })
    expect(computeStats([game('1', 2, 1, 1), game('2', 1, 1, 2)]).currentStreak).toBeNull()
  })
})
