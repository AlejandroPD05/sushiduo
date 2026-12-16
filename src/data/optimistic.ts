import { reduceOps, type KnownOp } from '../../shared/counter'
import type { Counts } from '../../shared/types'
import type { PendingOp } from './queue'

/** Último estado confirmado por el servidor, venga del listener o de una respuesta. */
export interface Base {
  counts: Counts
  rev: number
  recentOpIds: readonly string[]
}

/** Se queda con la revisión más alta: las respuestas y los snapshots llegan en cualquier orden. */
export function newest(current: Base | null, next: Base): Base {
  if (!current || next.rev > current.rev) return next
  if (next.rev === current.rev && next.recentOpIds.length > current.recentOpIds.length) return next
  return current
}

/**
 * Marcador visible = confirmado + pendiente. Descarta lo pendiente que el
 * servidor ya incluyó, que es lo que evita que el número salte dos veces.
 */
export function project(base: Base, pending: readonly PendingOp[], uid: string): { counts: Counts; unconfirmed: number } {
  const included = new Set(base.recentOpIds)
  const waiting = pending.filter((op) => !included.has(op.id))
  const inQueue = new Set(waiting.map((op) => op.id))
  const known = new Map<string, KnownOp>()
  for (const op of waiting) {
    if (op.type === 'undo' && op.target && !inQueue.has(op.targetId)) {
      const { seat, delta } = op.target
      known.set(op.targetId, { type: delta === 1 ? 'inc' : 'dec', seat, delta, by: uid, status: 'applied', undoneBy: null })
    }
  }
  return { counts: reduceOps(base.counts, waiting, uid, known).counts, unconfirmed: waiting.length }
}
