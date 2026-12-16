import { MAX_BATCH, MAX_PIECES } from './limits'
import type { Counts, OpInput, OpRecord, RejectReason, Seat } from './types'

/**
 * Reductor puro del contador. Es la única definición de qué hace una operación:
 * lo ejecuta la transacción que guarda el lote y se reutiliza para pintar lo
 * pendiente.
 */

export type KnownOp = Pick<OpRecord, 'type' | 'seat' | 'by' | 'delta' | 'status' | 'undoneBy'>

export interface Outcome {
  id: string
  seat: Seat | null
  delta: -1 | 0 | 1
  status: 'applied' | 'rejected'
  reason: RejectReason | null
  after: Counts
}

export interface Reduction {
  counts: Counts
  outcomes: Outcome[]
  /** id de la operación deshecha → id del `undo` que la deshizo. */
  undone: Map<string, string>
}

export function reduceOps(
  start: Counts,
  ops: readonly OpInput[],
  by: string,
  known: ReadonlyMap<string, KnownOp> = new Map(),
): Reduction {
  const counts: Counts = { ...start }
  const seen = new Map<string, KnownOp>(known)
  const undone = new Map<string, string>()
  const outcomes: Outcome[] = []

  for (const op of ops) {
    // Reintento de algo ya registrado: no produce ningún efecto nuevo.
    if (seen.has(op.id)) continue

    let seat: Seat | null = null
    let delta: -1 | 0 | 1 = 0
    let reason: RejectReason | null = null

    if (op.type === 'undo') {
      const target = seen.get(op.targetId)
      if (!target || target.status !== 'applied' || target.type === 'undo' || target.undoneBy) {
        reason = 'nothing-to-undo'
      } else if (target.by !== by) {
        reason = 'not-yours'
      } else {
        seat = target.seat
        delta = target.delta === 1 ? -1 : 1
      }
    } else {
      seat = op.seat
      delta = op.type === 'inc' ? 1 : -1
    }

    if (!reason && seat) {
      const next = counts[seat] + delta
      if (next < 0) reason = 'below-zero'
      else if (next > MAX_PIECES) reason = 'over-limit'
      else counts[seat] = next
    }
    if (reason) delta = 0

    const status = reason ? 'rejected' : 'applied'
    if (op.type === 'undo' && !reason) {
      const target = seen.get(op.targetId)!
      seen.set(op.targetId, { ...target, undoneBy: op.id })
      undone.set(op.targetId, op.id)
    }
    seen.set(op.id, { type: op.type, seat, by, delta, status, undoneBy: null })
    outcomes.push({ id: op.id, seat, delta, status, reason, after: { ...counts } })
  }

  return { counts, outcomes, undone }
}

/** Las primeras operaciones, en orden, que caben en una transacción. */
export function nextBatch<T extends Pick<OpInput, 'type'>>(ops: readonly T[]): T[] {
  let room = MAX_BATCH
  const end = ops.findIndex((op) => (room -= op.type === 'undo' ? 2 : 1) < 0)
  return end < 0 ? [...ops] : ops.slice(0, end)
}

/** Objetivos de `undo` que no vienen en el propio lote y hay que leer. */
export function externalTargets(ops: readonly OpInput[]): string[] {
  const own = new Set(ops.map((op) => op.id))
  const out = new Set<string>()
  for (const op of ops) if (op.type === 'undo' && !own.has(op.targetId)) out.add(op.targetId)
  return [...out]
}
