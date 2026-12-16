import type { Counts, OpRecord } from '../../shared/types'

export interface Step {
  at: number
  counts: Counts
}

/**
 * Cómo fue la comida, pieza a pieza. Se ordena por la hora del teléfono, porque lo
 * contado sin conexión llega junto al servidor; los errores deshechos no aparecen.
 */
export function buildTimeline(ops: readonly OpRecord[], startedAt: number, finishedAt: number): Step[] {
  const counts: Counts = { a: 0, b: 0 }
  const steps: Step[] = [{ at: startedAt, counts: { ...counts } }]
  const real = ops
    .filter((op) => op.status === 'applied' && op.type !== 'undo' && !op.undoneBy)
    .map((op) => ({ ...op, when: Math.min(finishedAt, Math.max(startedAt, op.clientAt)) }))
    .sort((x, y) => x.when - y.when || x.seq - y.seq)
  for (const op of real) {
    counts[op.seat!] += op.delta
    steps.push({ at: op.when, counts: { ...counts } })
  }
  steps.push({ at: finishedAt, counts: { ...counts } })
  return steps
}
