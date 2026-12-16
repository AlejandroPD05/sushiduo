import { doc, onSnapshot } from 'firebase/firestore'
import type { ApplyOpsResult } from '../../shared/api'
import { MAX_PIECES } from '../../shared/limits'
import type { Competition, Counts, Seat } from '../../shared/types'
import { ApiError, call } from '../firebase/api'
import { getBackend } from '../firebase/app'
import { createEmitter } from '../lib/emitter'
import { newId } from '../lib/id'
import { online } from '../lib/online'
import { createStore } from '../lib/store'
import { plain } from './convert'
import { newest, project, type Base } from './optimistic'
import { createQueue, type PendingOp, type Queue } from './queue'

/** `connecting`: lo que se ve es la copia de este teléfono y el servidor aún no la ha confirmado. */
export type Sync = 'ok' | 'sending' | 'connecting' | 'waiting'

export interface DuelView {
  id: string
  competition: Competition
  counts: Counts
  unconfirmed: number
  sync: Sync
  /** Hay red, pero el servidor no acepta lo pendiente. */
  refused: ApiError | null
  canUndo: boolean
}

/** `null` sin duelo activo; `loading` mientras llega el primer dato. */
export const duel = createStore<DuelView | 'loading' | null>(null)
/** Duelo que se ha cerrado con la app abierta, lo cerrara quien lo cerrara. */
export const justClosed = createStore<string | null>(null)
/** Hay operaciones sin enviar, de este duelo o de otro. */
export const unsent = createStore(0)

export interface Bump {
  seat: Seat
  delta: number
  /** Marcador de esa persona después del cambio. */
  total: number
  remote: boolean
  /** Lo ha contado la otra persona. */
  byPartner: boolean
}
export const bumps = createEmitter<Bump>()

export type DuelNotice =
  | { kind: 'late'; count: number }
  | { kind: 'rejected' }
  | { kind: 'storage' }
export const duelNotices = createEmitter<DuelNotice>()

interface UndoEntry {
  id: string
  seat: Seat
  delta: 1 | -1
}
const UNDO_LIMIT = 100
/** Por debajo de esto es un rebote del dedo, no una segunda pieza. */
export const BOUNCE_MS = 70

interface Controller {
  watch(competitionId: string | null): void
  tap(seat: Seat, delta: 1 | -1): boolean
  undo(): boolean
  finish(expected: Counts): Promise<{ discarded: boolean }>
  flush(): Promise<void>
  stop(): void
}

let controller: Controller | null = null
export const duelActions = {
  tap: (seat: Seat, delta: 1 | -1) => controller?.tap(seat, delta) ?? false,
  undo: () => controller?.undo() ?? false,
  finish: (expected: Counts) => controller?.finish(expected) ?? Promise.reject(new ApiError('not-found', null)),
  flush: () => controller?.flush() ?? Promise.resolve(),
  watch: (competitionId: string | null) => controller?.watch(competitionId),
}

export function startDuel(uid: string, spaceId: string): () => void {
  const { db } = getBackend()
  let id: string | null = null
  let competition: Competition | null = null
  let base: Base | null = null
  let undoStack: UndoEntry[] = []
  let live = false
  let stopListener = () => {}
  const lastTap = { key: '', at: 0 }

  const undoKey = (competitionId: string) => `sushiduo:undo:${uid}:${competitionId}`
  const loadUndo = (competitionId: string): UndoEntry[] => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(undoKey(competitionId)) ?? '[]')
      return Array.isArray(value) ? (value as UndoEntry[]) : []
    } catch {
      return []
    }
  }
  const saveUndo = (next: UndoEntry[], competitionId = id!) => {
    const stack = next.slice(-UNDO_LIMIT)
    if (competitionId === id) undoStack = stack
    try {
      localStorage.setItem(undoKey(competitionId), JSON.stringify(stack))
    } catch {
      // Solo se pierde poder deshacer tras recargar.
    }
  }
  /** Lo que el servidor no aceptó no se puede deshacer, aunque el duelo ya no sea el que se ve. */
  const forget = (competitionId: string, ids: ReadonlySet<string>) =>
    saveUndo(loadUndo(competitionId).filter((entry) => !ids.has(entry.id)), competitionId)

  let refused: ApiError | null = null
  const queue: Queue = createQueue(
    uid,
    localStorage,
    async (competitionId, ops) => {
      try {
        const result = await call('applyOps', { competitionId, ops })
        refused = null
        return { ok: true, result }
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'network'
        refused = error instanceof ApiError && (code === 'quota' || code === 'denied') ? error : null
        return { ok: false, permanent: code === 'invalid-input' || code === 'not-found' || code === 'no-space' }
      }
    },
    { changed: render, acknowledged, dropped },
  )

  function render() {
    unsent.set(queue.size())
    if (!id) return duel.set(null)
    if (!competition || !base) return duel.set('loading')
    const { counts, unconfirmed } = project(base, queue.pending(id), uid)
    const sync: Sync = !online.get() || queue.failing() ? 'waiting' : !live ? 'connecting' : unconfirmed ? 'sending' : 'ok'
    duel.set({ id, competition, counts, unconfirmed, sync, refused: sync === 'waiting' && online.get() ? refused : null, canUndo: undoStack.length > 0 })
  }

  const visible = (): Counts | null => (id && base ? project(base, queue.pending(id), uid).counts : null)

  function acknowledged(competitionId: string, result: ApplyOpsResult, _sent: readonly PendingOp[]) {
    const rejected = result.outcomes.filter((outcome) => outcome.status === 'rejected')
    const late = rejected.filter((outcome) => outcome.reason === 'closed').length
    if (late) duelNotices.emit({ kind: 'late', count: late })
    else if (rejected.length) duelNotices.emit({ kind: 'rejected' })
    if (rejected.length) forget(competitionId, new Set(rejected.map((outcome) => outcome.id)))
    if (competitionId !== id) return
    base = newest(base, { counts: result.counts, rev: result.rev, recentOpIds: [...result.recentOpIds, ...result.outcomes.map((outcome) => outcome.id)] })
  }

  function dropped(competitionId: string, sent: readonly PendingOp[]) {
    forget(competitionId, new Set(sent.map((op) => op.id)))
    duelNotices.emit({ kind: 'late', count: sent.length })
  }

  function watch(next: string | null) {
    if (next === id) return
    stopListener()
    if (id) justClosed.set(id)
    if (next) justClosed.set(null)
    id = next
    competition = null
    base = null
    live = false
    undoStack = id ? loadUndo(id) : []
    if (id) {
      stopListener = onSnapshot(
        doc(db, 'spaces', spaceId, 'competitions', id),
        // Sin los metadatos, un marcador guardado pasaría por confirmado.
        { includeMetadataChanges: true },
        (snap) => {
          live = !snap.metadata.fromCache
          const data = snap.data()
          if (!data) return render()
          const before = visible()
          competition = plain<Competition>(data)
          base = newest(base, competition)
          const after = visible()
          if (before && after) {
            for (const seat of ['a', 'b'] as const) {
              const delta = after[seat] - before[seat]
              if (delta) bumps.emit({ seat, delta, total: after[seat], remote: true, byPartner: competition.lastBy !== uid })
            }
          }
          render()
        },
        // Sin permiso o borrado: el espacio dirá enseguida que ya no está activo.
        () => render(),
      )
    }
    render()
  }

  function tap(seat: Seat, delta: 1 | -1): boolean {
    const counts = visible()
    if (!id || !counts || competition?.status !== 'active') return false
    const next = counts[seat] + delta
    if (next < 0 || next > MAX_PIECES) return false
    const key = `${seat}${delta}`
    const at = performance.now()
    if (lastTap.key === key && at - lastTap.at < BOUNCE_MS) return false
    lastTap.key = key
    lastTap.at = at

    const op = { id: newId(), type: delta === 1 ? 'inc' : 'dec', seat, clientAt: Date.now(), competitionId: id } as const
    saveUndo([...undoStack, { id: op.id, seat, delta }])
    if (!queue.add(op)) {
      saveUndo(undoStack.filter((entry) => entry.id !== op.id))
      duelNotices.emit({ kind: 'storage' })
      return false
    }
    bumps.emit({ seat, delta, total: next, remote: false, byPartner: false })
    return true
  }

  function undo(): boolean {
    const last = undoStack.at(-1)
    const counts = visible()
    if (!id || !last || !counts || competition?.status !== 'active') return false
    if (counts[last.seat] - last.delta < 0) return false
    saveUndo(undoStack.slice(0, -1))
    const added = queue.add({
      id: newId(),
      type: 'undo',
      targetId: last.id,
      target: { seat: last.seat, delta: last.delta },
      clientAt: Date.now(),
      competitionId: id,
    })
    if (!added) {
      duelNotices.emit({ kind: 'storage' })
      return false
    }
    bumps.emit({ seat: last.seat, delta: -last.delta, total: counts[last.seat] - last.delta, remote: false, byPartner: false })
    return true
  }

  /** `expected` es el marcador que se leyó al confirmar, no el que haya cuando termine el envío. */
  async function finish(expected: Counts) {
    const competitionId = id
    if (!competitionId) throw new ApiError('not-found', null)
    await queue.flush()
    const now = visible()
    if (queue.pending(competitionId).length || !online.get() || !now) throw (online.get() && refused) || new ApiError('network', null)
    if (now.a !== expected.a || now.b !== expected.b) throw new ApiError('counts-changed', null)
    const { discarded } = await call('finishCompetition', { competitionId, expected })
    return { discarded }
  }

  const wake = () => {
    render()
    if (online.get() && document.visibilityState === 'visible') void queue.flush()
  }
  const onStorage = (event: StorageEvent) => {
    if (queue.ownsKey(event.key)) queue.reload(event.newValue)
  }
  const stopOnline = online.subscribe(wake)
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('storage', onStorage)
  void queue.flush()

  const stop = () => {
    stopListener()
    stopOnline()
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('storage', onStorage)
    queue.dispose()
    controller = null
    duel.set(null)
    justClosed.set(null)
  }
  controller = { watch, tap, undo, finish, flush: queue.flush, stop }
  render()
  return stop
}
