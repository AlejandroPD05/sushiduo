import {
  arrayUnion,
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Timestamp,
  type Transaction,
} from 'firebase/firestore'
import type { Api, ApplyOpsResult } from '../../shared/api'
import { externalTargets, reduceOps, type KnownOp } from '../../shared/counter'
import { AppError, type AppErrorCode } from '../../shared/errors'
import { INVITE_ALPHABET, INVITE_LENGTH, MAX_PIECES, RECENT_OPS, SAME_MEAL_MS, WRITE_TIMEOUT_MS } from '../../shared/limits'
import { decideResult } from '../../shared/result'
import type { Competition, Counts, OpRecord, Space } from '../../shared/types'
import { parseAvatar, parseId, parseInviteCode, parseName, parseOps, parseRestaurant } from '../../shared/validate'

/**
 * Todas las escrituras de la app. No hay servidor propio: cada una es una
 * transacción de Firestore y `firestore.rules` la acepta o la rechaza. Lo que
 * aquí se comprueba sirve para dar un motivo claro; lo que protege son las reglas.
 */
export type Writes = { [K in keyof Api]: (input: Api[K][0]) => Promise<Api[K][1]> }

type StoredSpace = Space<Timestamp>
type StoredCompetition = Competition<Timestamp>
type StoredOp = OpRecord<Timestamp>

function fail(reason: AppErrorCode): never {
  throw new AppError(reason)
}
function need<T>(value: T | null | undefined): T {
  return value ?? fail('invalid-input')
}

/** Alguien escribió entre la lectura y el envío. Las reglas pueden verlo antes que la propia transacción. */
const CLASHES = new Set(['aborted', 'failed-precondition', 'already-exists', 'permission-denied'])
const MAX_TRIES = 8

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const codeOf = (error: unknown) => (error as { code?: string }).code ?? ''
const read = <T>(snap: DocumentSnapshot) => snap.data() as T | undefined

/** Sin sesgo: se descartan los bytes que no se reparten por igual entre los signos. */
function newCode(): string {
  const limit = 256 - (256 % INVITE_ALPHABET.length)
  let code = ''
  while (code.length < INVITE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < limit && code.length < INVITE_LENGTH) code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length]
    }
  }
  return code
}

function parseCounts(value: unknown): Counts | null {
  const { a, b } = (value ?? {}) as Partial<Counts>
  const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_PIECES
  return ok(a) && ok(b) ? { a, b } : null
}

export function createWrites(db: Firestore, currentUid: () => string | null): Writes {
  const userRef = (uid: string) => doc(db, 'users', uid)
  const spaceRef = (id: string) => doc(db, 'spaces', id)
  const inviteRef = (code: string) => doc(db, 'invites', code)
  const competitionRef = (spaceId: string, id: string) => doc(db, 'spaces', spaceId, 'competitions', id)

  const signedIn = () => currentUid() ?? fail('signed-out')

  /**
   * Pasado el plazo la pantalla ya ha dicho que no se pudo: no se guarda nada a
   * destiempo, que podría pisar un cambio más nuevo o cerrar un duelo que sigue.
   */
  async function atomic<T>(body: (tx: Transaction) => Promise<T>, { tries = MAX_TRIES, limit = WRITE_TIMEOUT_MS } = {}): Promise<T> {
    const deadline = Date.now() + limit
    const inTime = async (tx: Transaction) => {
      const result = await body(tx)
      if (Date.now() >= deadline) throw new Error('timeout')
      return result
    }
    for (let attempt = 1; ; attempt++) {
      try {
        return await runTransaction(db, inTime, { maxAttempts: 1 })
      } catch (error) {
        if (Date.now() >= deadline || error instanceof AppError || !CLASHES.has(codeOf(error)) || attempt === tries) throw error
        await pause(Math.random() * 60 * 2 ** Math.min(attempt, 4))
      }
    }
  }

  /** El espacio sale siempre de `users/{uid}`, nunca de un identificador que llegue de la pantalla. */
  async function readSpace(tx: Transaction, uid: string) {
    const user = read<{ spaceId: string }>(await tx.get(userRef(uid)))
    if (!user) fail('no-space')
    const ref = spaceRef(user.spaceId)
    const space = read<StoredSpace>(await tx.get(ref))
    const me = space?.members[uid]
    if (!space || !me) fail('no-space')
    return { ref, space, me, spaceId: user.spaceId }
  }

  /** De un espacio de dos no se sale, así que no hace falta volver a leerlo en cada toque. */
  let home: { uid: string; spaceId: string } | null = null
  async function homeOf(tx: Transaction, uid: string): Promise<string> {
    if (home?.uid === uid) return home.spaceId
    const { space, spaceId } = await readSpace(tx, uid)
    if (space.memberUids.length === 2) home = { uid, spaceId }
    return spaceId
  }

  function issueInvite(tx: Transaction, spaceId: string) {
    const code = newCode()
    tx.set(inviteRef(code), { spaceId, createdAt: serverTimestamp() })
    return { code, createdAt: serverTimestamp() }
  }

  return {
    async createSpace(input) {
      const uid = signedIn()
      const name = need(parseName(input.name))
      const avatar = need(parseAvatar(input.avatar))
      return atomic(async (tx) => {
        const existing = read<{ spaceId: string }>(await tx.get(userRef(uid)))
        // Un reintento tras perder la respuesta no debe crear un segundo espacio.
        if (existing) return { spaceId: existing.spaceId }
        const ref = doc(collection(db, 'spaces'))
        tx.set(ref, {
          memberUids: [uid],
          members: { [uid]: { seat: 'a', name, avatar } },
          activeCompetitionId: null,
          lastFinishedId: null,
          invite: issueInvite(tx, ref.id),
          createdAt: serverTimestamp(),
        })
        tx.set(userRef(uid), { spaceId: ref.id, createdAt: serverTimestamp() })
        return { spaceId: ref.id }
      })
    },

    async joinSpace(input) {
      const uid = signedIn()
      const name = need(parseName(input.name))
      const avatar = need(parseAvatar(input.avatar))
      // Un código mal formado responde igual que uno inexistente.
      const code = parseInviteCode(input.code) ?? fail('invite-invalid')
      try {
        return await atomic(async (tx) => {
          const invite = read<{ spaceId: string }>(await tx.get(inviteRef(code)))
          const user = read<{ spaceId: string }>(await tx.get(userRef(uid)))
          if (!invite) {
            // Reintento tras perder la respuesta: el código ya se gastó, y fue aquí.
            const current = user && read<StoredSpace>(await tx.get(spaceRef(user.spaceId)))
            if (user && current?.memberUids.length === 2) return { spaceId: user.spaceId }
            fail('invite-invalid')
          }
          if (user?.spaceId === invite.spaceId) fail('invite-own')

          // Si los dos pulsaron «crear», quien se une abandona su espacio vacío. Para
          // empezar un duelo hacen falta dos, así que un espacio de uno nunca tiene historial.
          if (user) {
            const previousRef = spaceRef(user.spaceId)
            const previous = read<StoredSpace>(await tx.get(previousRef))
            if (!previous) fail('no-space')
            if (previous.memberUids.length > 1) fail('already-in-space')
            if (previous.invite) tx.delete(inviteRef(previous.invite.code))
            tx.delete(previousRef)
          }

          // El espacio ajeno no se puede leer: las reglas comprueban plazas y caducidad.
          tx.update(spaceRef(invite.spaceId), {
            memberUids: arrayUnion(uid),
            [`members.${uid}`]: { seat: 'b', name, avatar },
            invite: null,
          })
          tx.set(userRef(uid), { spaceId: invite.spaceId, createdAt: serverTimestamp() })
          tx.delete(inviteRef(code))
          return { spaceId: invite.spaceId }
        }, { tries: 3 })
      } catch (error) {
        if (codeOf(error) === 'permission-denied' || codeOf(error) === 'not-found') fail('invite-invalid')
        throw error
      }
    },

    async renewInvite() {
      const uid = signedIn()
      return atomic(async (tx) => {
        const { ref, space, spaceId } = await readSpace(tx, uid)
        if (space.memberUids.length >= 2) fail('space-full')
        if (space.invite) tx.delete(inviteRef(space.invite.code))
        const invite = issueInvite(tx, spaceId)
        tx.update(ref, { invite })
        return { code: invite.code }
      })
    },

    async updateProfile(input) {
      const uid = signedIn()
      const name = need(parseName(input.name))
      const avatar = need(parseAvatar(input.avatar))
      return atomic(async (tx) => {
        const { ref, me } = await readSpace(tx, uid)
        tx.update(ref, { [`members.${uid}`]: { seat: me.seat, name, avatar } })
        return { ok: true as const }
      })
    },

    async startCompetition(input) {
      const uid = signedIn()
      const id = need(parseId(input.id))
      const restaurant = parseRestaurant(input.restaurant)
      if (restaurant === undefined) fail('invalid-input')
      return atomic(async (tx) => {
        const { ref: ofSpace, space, spaceId } = await readSpace(tx, uid)
        const ref = competitionRef(spaceId, id)
        const existing = read<StoredCompetition>(await tx.get(ref))
        if (existing) return existing.status === 'active' ? { competitionId: id } : fail('not-found')
        if (space.memberUids.length < 2) fail('partner-missing')
        if (space.activeCompetitionId) fail('already-active')
        tx.set(ref, {
          memberUids: space.memberUids,
          status: 'active',
          restaurant,
          counts: { a: 0, b: 0 },
          rev: 0,
          opCount: 0,
          batch: null,
          recentOpIds: [],
          result: null,
          startedAt: serverTimestamp(),
          startedBy: uid,
          finishedAt: null,
          finishedBy: null,
          closedAt: null,
          lastBy: null,
        })
        tx.update(ofSpace, { activeCompetitionId: id })
        return { competitionId: id }
      })
    },

    async setRestaurant(input) {
      const uid = signedIn()
      const id = need(parseId(input.competitionId))
      const restaurant = parseRestaurant(input.restaurant)
      if (restaurant === undefined) fail('invalid-input')
      return atomic(async (tx) => {
        const ref = competitionRef(await homeOf(tx, uid), id)
        if (!(await tx.get(ref)).exists()) fail('not-found')
        tx.update(ref, { restaurant })
        return { ok: true as const }
      })
    },

    /**
     * Aplica un lote de forma atómica. Cada operación se guarda en `ops/{id}` con el
     * identificador que generó el teléfono: si el lote llega dos veces, la segunda
     * encuentra los documentos y no vuelve a contar.
     */
    async applyOps(input): Promise<ApplyOpsResult> {
      const uid = signedIn()
      const id = need(parseId(input.competitionId))
      const ops = need(parseOps(input.ops))
      return atomic(async (tx) => {
        const ref = competitionRef(await homeOf(tx, uid), id)
        const opRef = (opId: string): DocumentReference => doc(ref, 'ops', opId)
        const ids = [...ops.map((op) => op.id), ...externalTargets(ops)]
        const [competitionSnap, ...opSnaps] = await Promise.all([tx.get(ref), ...ids.map((opId) => tx.get(opRef(opId)))])
        const competition = read<StoredCompetition>(competitionSnap!)
        if (!competition) fail('not-found')

        const stored = new Map<string, StoredOp>()
        for (const snap of opSnaps) {
          const record = read<StoredOp>(snap)
          if (record) stored.set(snap.id, record)
        }

        const { counts, outcomes, undone } =
          competition.status === 'active'
            ? reduceOps(competition.counts, ops, uid, new Map<string, KnownOp>(stored))
            : { counts: competition.counts, outcomes: [], undone: new Map<string, string>() }
        const recentOpIds = [...competition.recentOpIds, ...outcomes.map((outcome) => outcome.id)].slice(-RECENT_OPS)

        if (outcomes.length) {
          const byId = new Map(ops.map((op) => [op.id, op]))
          outcomes.forEach((outcome, index) => {
            const op = byId.get(outcome.id)!
            tx.set(opRef(outcome.id), {
              type: op.type,
              seat: outcome.seat,
              targetId: op.type === 'undo' ? op.targetId : null,
              by: uid,
              delta: outcome.delta,
              status: outcome.status,
              reason: outcome.reason,
              undoneBy: undone.get(outcome.id) ?? null,
              after: outcome.after,
              seq: competition.opCount + index + 1,
              clientAt: op.clientAt,
              at: serverTimestamp(),
            })
          })
          for (const [targetId, undoId] of undone) {
            if (stored.has(targetId)) tx.update(opRef(targetId), { undoneBy: undoId })
          }
          tx.update(ref, {
            counts,
            rev: competition.rev + 1,
            opCount: competition.opCount + outcomes.length,
            batch: { seq: competition.opCount, counts: competition.counts, at: serverTimestamp() },
            recentOpIds,
            lastBy: uid,
          })
        }

        const fresh = new Map(outcomes.map((outcome) => [outcome.id, outcome]))
        return {
          counts,
          rev: competition.rev + (outcomes.length ? 1 : 0),
          recentOpIds,
          outcomes: ops.map(({ id: opId }) => {
            const done = fresh.get(opId) ?? stored.get(opId)
            return done
              ? { id: opId, status: done.status, reason: done.reason }
              : { id: opId, status: 'rejected' as const, reason: 'closed' as const }
          }),
        }
        // Sin plazo: cada pieza lleva su identificador y llegar tarde no la duplica.
      }, { limit: Infinity })
    },

    /**
     * Termina el duelo solo si el marcador es el que vio quien confirma. Si entró
     * una pieza mientras tanto, falla con `counts-changed` y se vuelve a preguntar.
     */
    async finishCompetition(input) {
      const uid = signedIn()
      const id = need(parseId(input.competitionId))
      const expected = need(parseCounts(input.expected))
      return atomic(async (tx) => {
        const { ref: ofSpace, space, spaceId } = await readSpace(tx, uid)
        const ref = competitionRef(spaceId, id)
        const competition = read<StoredCompetition>(await tx.get(ref))
        if (!competition) fail('not-found')
        if (competition.status !== 'active') {
          return { discarded: competition.status === 'discarded', result: competition.result }
        }
        const { counts, closedAt } = competition
        if (counts.a !== expected.a || counts.b !== expected.b) fail('counts-changed')

        const discarded = counts.a === 0 && counts.b === 0
        const result = discarded ? null : decideResult(counts)
        // Cerrado por error y se sigue comiendo: la comida se alarga. Corregido otro día: conserva su fecha.
        const corrected = closedAt && Date.now() - closedAt.toMillis() > SAME_MEAL_MS
        tx.update(ref, {
          status: discarded ? 'discarded' : 'finished',
          result,
          finishedAt: corrected ? closedAt : serverTimestamp(),
          finishedBy: uid,
          rev: competition.rev + 1,
        })
        const kept = space.lastFinishedId === id ? null : space.lastFinishedId
        tx.update(ofSpace, { activeCompetitionId: null, lastFinishedId: discarded ? kept : id })
        return { discarded, result }
      })
    },

    /** Solo se reabre el último encuentro terminado y si no hay otro en marcha. */
    async reopenCompetition(input) {
      const uid = signedIn()
      const id = need(parseId(input.competitionId))
      return atomic(async (tx) => {
        const { ref: ofSpace, space, spaceId } = await readSpace(tx, uid)
        if (space.activeCompetitionId === id) return { ok: true as const }
        if (space.activeCompetitionId) fail('already-active')
        if (space.lastFinishedId !== id) fail('not-reopenable')
        const ref = competitionRef(spaceId, id)
        const competition = read<StoredCompetition>(await tx.get(ref))
        if (competition?.status !== 'finished') fail('not-reopenable')
        tx.update(ref, {
          status: 'active',
          result: null,
          finishedAt: null,
          finishedBy: null,
          closedAt: competition.finishedAt,
          rev: competition.rev + 1,
        })
        tx.update(ofSpace, { activeCompetitionId: id })
        return { ok: true as const }
      })
    },
  }
}
