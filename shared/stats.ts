import type { Counts, Seat, Winner } from './types'
import { decideResult } from './result'

export interface FinishedLike {
  id: string
  counts: Counts
  finishedAt: number
}

export interface Streak {
  seat: Seat
  length: number
}

export interface Stats {
  total: number
  wins: Counts
  ties: number
  pieces: Counts
  /** Media de piezas por persona y encuentro. */
  average: Counts
  /** Mayor marca individual en un encuentro. */
  best: { seat: Winner; pieces: number; id: string } | null
  bestBySeat: Counts
  widest: { seat: Seat; diff: number; id: string } | null
  currentStreak: Streak | null
  longestStreak: Streak | null
  /** Resultado de cada encuentro, del más antiguo al más reciente. */
  sequence: { id: string; winner: Winner; counts: Counts; finishedAt: number }[]
}

/** Calcula todo a partir de los encuentros terminados. Sin datos, todo es cero o `null`. */
export function computeStats(finished: readonly FinishedLike[]): Stats {
  const ordered = [...finished].sort((x, y) => x.finishedAt - y.finishedAt)
  const stats: Stats = {
    total: ordered.length,
    wins: { a: 0, b: 0 },
    ties: 0,
    pieces: { a: 0, b: 0 },
    average: { a: 0, b: 0 },
    best: null,
    bestBySeat: { a: 0, b: 0 },
    widest: null,
    currentStreak: null,
    longestStreak: null,
    sequence: [],
  }

  let run = null as Streak | null
  for (const { id, counts, finishedAt } of ordered) {
    const { winner, diff } = decideResult(counts)
    stats.sequence.push({ id, winner, counts, finishedAt })
    for (const seat of ['a', 'b'] as const) {
      stats.pieces[seat] += counts[seat]
      stats.bestBySeat[seat] = Math.max(stats.bestBySeat[seat], counts[seat])
    }

    const top = Math.max(counts.a, counts.b)
    if (top > 0 && (!stats.best || top > stats.best.pieces)) stats.best = { seat: winner, pieces: top, id }

    if (winner === 'tie') {
      stats.ties++
      run = null // un empate corta la racha
      continue
    }
    stats.wins[winner]++
    if (!stats.widest || diff > stats.widest.diff) stats.widest = { seat: winner, diff, id }
    const previous: Streak | null = run
    run = { seat: winner, length: previous?.seat === winner ? previous.length + 1 : 1 }
    if (!stats.longestStreak || run.length > stats.longestStreak.length) stats.longestStreak = run
  }

  stats.currentStreak = run
  if (stats.total) {
    stats.average = { a: stats.pieces.a / stats.total, b: stats.pieces.b / stats.total }
  }
  return stats
}
