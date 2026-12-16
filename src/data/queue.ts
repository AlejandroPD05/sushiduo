import type { ApplyOpsResult } from '../../shared/api'
import { nextBatch } from '../../shared/counter'
import type { OpInput, Seat } from '../../shared/types'

/**
 * Cola de operaciones pendientes. Cada operación vive en su propia clave de
 * localStorage, escrita antes de pintar nada: si la app se cierra, no se pierde,
 * y dos pestañas no se pisan. Reenviar es seguro porque el servidor reconoce el id.
 */

export type PendingOp = OpInput & {
  competitionId: string
  /** Orden local estrictamente creciente. */
  n: number
  /** Para `undo`: qué se deshace, y así pintarlo sin consultar el registro. */
  target?: { seat: Seat; delta: -1 | 1 }
}

type WithoutOrder<T> = T extends unknown ? Omit<T, 'n'> : never
export type NewOp = WithoutOrder<PendingOp>

export interface QueueEvents {
  changed(): void
  acknowledged(competitionId: string, result: ApplyOpsResult, sent: readonly PendingOp[]): void
  /** El servidor no aceptará nunca este lote. */
  dropped(competitionId: string, sent: readonly PendingOp[]): void
}

export type SendOutcome = { ok: true; result: ApplyOpsResult } | { ok: false; permanent: boolean }
export type Send = (competitionId: string, ops: OpInput[]) => Promise<SendOutcome>

export interface Clock {
  now(): number
  setTimeout(run: () => void, ms: number): number
  clearTimeout(id: number): void
}

const RETRY_STEPS = [1000, 2000, 4000, 8000, 15_000]

function parse(raw: string | null): PendingOp | null {
  try {
    const op = JSON.parse(raw ?? 'null') as PendingOp | null
    return op?.id && op.competitionId && Number.isFinite(op.n) ? op : null
  } catch {
    return null
  }
}

export function createQueue(
  uid: string,
  storage: Storage,
  send: Send,
  events: QueueEvents,
  clock: Clock = {
    now: () => Date.now(),
    setTimeout: (run, ms) => globalThis.setTimeout(run, ms) as unknown as number,
    clearTimeout: (id) => globalThis.clearTimeout(id),
  },
) {
  const prefix = `sushiduo:op:${uid}:`
  let ops: PendingOp[] = read()
  let running: Promise<void> | null = null
  let failures = 0
  let timer = 0
  let disposed = false

  function read(): PendingOp[] {
    const found: PendingOp[] = []
    const corrupt: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (!key?.startsWith(prefix)) continue
      const op = parse(storage.getItem(key))
      if (op) found.push(op)
      else corrupt.push(key)
    }
    // No se pueden enviar ni interpretar.
    corrupt.forEach((key) => storage.removeItem(key))
    return found.sort((x, y) => x.n - y.n)
  }

  function remove(done: readonly PendingOp[]) {
    const ids = new Set(done.map((op) => op.id))
    for (const id of ids) storage.removeItem(prefix + id)
    ops = ops.filter((op) => !ids.has(op.id))
  }

  function toInput(op: PendingOp): OpInput {
    const { id, clientAt } = op
    return op.type === 'undo'
      ? { id, clientAt, type: 'undo', targetId: op.targetId }
      : { id, clientAt, type: op.type, seat: op.seat }
  }

  async function drain() {
    while (ops.length && !disposed) {
      const { competitionId } = ops[0]!
      const batch = nextBatch(ops.filter((op) => op.competitionId === competitionId))
      const outcome = await send(competitionId, batch.map(toInput)).catch((): SendOutcome => ({ ok: false, permanent: false }))
      if (disposed) return
      if (!outcome.ok && !outcome.permanent) {
        const wait = RETRY_STEPS[Math.min(failures, RETRY_STEPS.length - 1)]!
        failures++
        timer = clock.setTimeout(() => void flush(), wait)
        events.changed()
        return
      }
      failures = 0
      remove(batch)
      if (outcome.ok) events.acknowledged(competitionId, outcome.result, batch)
      else events.dropped(competitionId, batch)
      events.changed()
    }
    if (!ops.length) failures = 0
  }

  /** Envía todo lo pendiente. Nunca hay dos lotes en vuelo: el orden se conserva. */
  function flush(): Promise<void> {
    clock.clearTimeout(timer)
    running ??= drain().finally(() => {
      running = null
    })
    return running
  }

  return {
    pending: (competitionId: string) => ops.filter((op) => op.competitionId === competitionId),
    size: () => ops.length,
    failing: () => failures > 0 && ops.length > 0,
    /** Devuelve `false` si el almacenamiento está lleno o bloqueado: entonces no se cuenta nada. */
    add(op: NewOp): boolean {
      const n = Math.max(clock.now(), (ops.at(-1)?.n ?? 0) + 1)
      const full = { ...op, n } as PendingOp
      try {
        storage.setItem(prefix + op.id, JSON.stringify(full))
      } catch {
        return false
      }
      ops = [...ops, full]
      events.changed()
      void flush()
      return true
    },
    flush,
    /**
     * Otra pestaña ha tocado la cola. Lo que desaparece ya está confirmado allí, pero
     * aquí aún no: se conserva y se reenvía, y la respuesta trae el marcador nuevo.
     * `added` cubre lo que entró y salió antes de que llegara el aviso.
     */
    reload(added: string | null = null) {
      const merged = new Map(ops.map((op) => [op.id, op]))
      for (const op of read()) merged.set(op.id, op)
      const late = parse(added)
      if (late) merged.set(late.id, late)
      ops = [...merged.values()].sort((x, y) => x.n - y.n)
      events.changed()
      void flush()
    },
    ownsKey: (key: string | null) => key === null || key.startsWith(prefix),
    clear() {
      remove(ops)
      events.changed()
    },
    dispose() {
      disposed = true
      clock.clearTimeout(timer)
    },
  }
}

export type Queue = ReturnType<typeof createQueue>
