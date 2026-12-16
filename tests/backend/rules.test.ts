import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  arrayUnion, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { Timestamp } from 'firebase-admin/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { INVITE_TTL_MS, MAX_BATCH, RECENT_OPS } from '../../shared/limits'
import { admin, client, closeClients, couple, duel, inc, inviteCode, newId, type Client } from './helpers'

/**
 * Ataques directos a Firestore, sin pasar por la app. Cada grupo parte de una
 * escritura válida que sí se acepta: así se sabe que lo rechazado es la trampa.
 */
const now = serverTimestamp
const stored = async (path: string) => (await admin.doc(path).get()).data()!

afterAll(closeClients)

it('los topes de las reglas son los de la app', () => {
  const rules = readFileSync('firestore.rules', 'utf8')
  expect(rules).toContain(`added <= ${MAX_BATCH}`)
  expect(rules).toContain(`added > ${RECENT_OPS} ? ${RECENT_OPS}`)
  expect(rules).toContain(`duration.value(${INVITE_TTL_MS / 3_600_000}, 'h')`)
})

describe('lectura', () => {
  let ana: Client, leo: Client, intrusa: Client, anonima: Client, space: string, meal: string
  beforeAll(async () => {
    const pair = await duel()
    ;({ ana, leo } = pair)
    space = `spaces/${pair.spaceId}`
    meal = `${space}/competitions/${pair.competitionId}`
    await ana.call('applyOps', { competitionId: pair.competitionId, ops: [inc('a')] })
    intrusa = await client()
    anonima = await client(false)
  })

  it('los dos miembros leen su espacio, sus duelos y sus operaciones', async () => {
    for (const { db, uid } of [ana, leo]) {
      await assertSucceeds(getDoc(doc(db, space)))
      await assertSucceeds(getDocs(collection(db, `${space}/competitions`)))
      expect((await getDocs(collection(db, `${meal}/ops`))).size).toBe(1)
      await assertSucceeds(getDoc(doc(db, `users/${uid}`)))
    }
  })

  it('terceras personas y visitantes no leen nada', async () => {
    const op = (await admin.collection(`${meal}/ops`).get()).docs[0]!.ref.path
    for (const { db } of [intrusa, anonima]) {
      for (const path of [`users/${ana.uid}`, space, meal, op]) await assertFails(getDoc(doc(db, path)))
      await assertFails(getDocs(collection(db, `${space}/competitions`)))
      await assertFails(getDocs(collection(db, `${meal}/ops`)))
    }
    await assertFails(getDoc(doc(leo.db, `users/${ana.uid}`)))
  })

  it('nadie enumera espacios, invitaciones ni duelos ajenos', async () => {
    for (const { db, uid } of [ana, intrusa]) {
      await assertFails(getDocs(collection(db, 'spaces')))
      await assertFails(getDocs(query(collection(db, 'spaces'), where('memberUids', 'array-contains', uid))))
      await assertFails(getDocs(collectionGroup(db, 'competitions')))
      await assertFails(getDocs(collection(db, 'invites')))
      await assertFails(getDocs(collection(db, 'users')))
    }
    await assertFails(getDoc(doc(anonima.db, 'invites/ABCD2345')))
  })
})

describe('crear un espacio', () => {
  type Draft = { space: DocumentData; user: DocumentData; invite: DocumentData; code: string }
  async function create(change: (draft: Draft, uid: string) => void, who?: Client) {
    const me = who ?? (await client())
    const id = newId('space')
    const code = Array.from({ length: 8 }, () => '23456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(Math.random() * 30)]).join('')
    const draft: Draft = {
      code,
      space: {
        memberUids: [me.uid],
        members: { [me.uid]: { seat: 'a', name: 'Eva', avatar: 'ebi' } },
        activeCompetitionId: null,
        lastFinishedId: null,
        invite: { code, createdAt: now() },
        createdAt: now(),
      },
      user: { spaceId: id, createdAt: now() },
      invite: { spaceId: id, createdAt: now() },
    }
    change(draft, me.uid)
    const batch = writeBatch(me.db)
    batch.set(doc(me.db, 'spaces', id), draft.space)
    batch.set(doc(me.db, 'users', me.uid), draft.user)
    batch.set(doc(me.db, 'invites', draft.code), draft.invite)
    return batch.commit()
  }

  it('solo con una persona, la propia, y datos válidos', async () => {
    await assertSucceeds(create(() => {}))
    const otra = await client()
    const bad: ((draft: Draft, uid: string) => void)[] = [
      (d) => d.space.memberUids.push(otra.uid),
      (d) => (d.space.memberUids = [otra.uid]),
      (d) => (d.space.members[otra.uid] = { seat: 'b', name: 'Otra', avatar: 'ebi' }),
      (d, uid) => (d.space.members[uid].seat = 'b'),
      (d, uid) => (d.space.members[uid].avatar = 'pizza'),
      (d, uid) => (d.space.members[uid].name = ''),
      (d, uid) => (d.space.members[uid].name = 'x'.repeat(200)),
      (d, uid) => (d.space.members[uid].admin = true),
      (d) => (d.space.activeCompetitionId = 'inventado'),
      (d) => (d.space.extra = 1),
      (d) => (d.space.createdAt = new Date(0)),
      (d) => (d.space.invite.createdAt = new Date(Date.now() + 1e10)),
      (d) => (d.space.invite.code = 'ABCD2345'),
      (d) => (d.code = d.space.invite.code = 'corto'),
      (d) => (d.user.spaceId = 'otro'),
      (d) => (d.invite.spaceId = 'otro'),
    ]
    for (const change of bad) await assertFails(create(change))
  })

  it('no se puede tener dos ni abandonar el de pareja', async () => {
    const { ana } = await couple()
    await assertFails(create(() => {}, ana))
    const sola = await client()
    await sola.call('createSpace', { name: 'Eva', avatar: 'ebi' })
    await assertFails(create(() => {}, sola))
  })

  it('no se puede pisar la invitación de otra pareja', async () => {
    const otra = await client()
    const { spaceId } = await otra.call('createSpace', { name: 'Eva', avatar: 'ebi' })
    const code = await inviteCode(spaceId)
    await assertFails(create((d) => (d.code = d.space.invite.code = code)))
    expect((await stored(`invites/${code}`)).spaceId).toBe(spaceId)
  })
})

describe('entrar en un espacio', () => {
  async function open() {
    const ana = await client()
    const { spaceId } = await ana.call('createSpace', { name: 'Ana', avatar: 'nigiri' })
    return { ana, spaceId, code: await inviteCode(spaceId) }
  }
  interface Entry { spaceId: string; code: string | null; member?: DocumentData; extra?: DocumentData; user?: boolean }
  function enter(me: Client, { spaceId, code, member, extra, user = true }: Entry) {
    const batch = writeBatch(me.db)
    batch.update(doc(me.db, 'spaces', spaceId), {
      memberUids: arrayUnion(me.uid),
      [`members.${me.uid}`]: { seat: 'b', name: 'Leo', avatar: 'maki', ...member },
      invite: null,
      ...extra,
    })
    if (user) batch.set(doc(me.db, 'users', me.uid), { spaceId, createdAt: now() })
    if (code) batch.delete(doc(me.db, 'invites', code))
    return batch.commit()
  }

  it('hace falta gastar el código, y solo entra quien lo usa', async () => {
    const { ana, spaceId, code } = await open()
    const [leo, otra] = await Promise.all([client(), client()])
    await assertFails(enter(leo, { spaceId, code: null }))
    await assertFails(enter(leo, { spaceId, code: 'ABCD2345' }))
    await assertFails(enter(leo, { spaceId, code, user: false }))
    await assertFails(enter(leo, { spaceId, code, member: { seat: 'a' } }))
    await assertFails(enter(leo, { spaceId, code, member: { avatar: 'pizza' } }))
    await assertFails(enter(leo, { spaceId, code, extra: { [`members.${ana.uid}.name`]: 'Nadie' } }))
    await assertFails(enter(leo, { spaceId, code, extra: { memberUids: [leo.uid] } }))
    await assertFails(enter(leo, { spaceId, code, extra: { memberUids: arrayUnion(leo.uid, otra.uid) } }))
    await assertFails(enter(leo, { spaceId, code, extra: { activeCompetitionId: 'x' } }))
    await assertFails(deleteDoc(doc(leo.db, 'invites', code)))
    await assertSucceeds(enter(leo, { spaceId, code }))
    await assertFails(enter(otra, { spaceId, code }))
    await assertFails(enter(otra, { spaceId, code: null }))
  })

  it('un código caducado no sirve aunque el documento siga ahí', async () => {
    const { spaceId, code } = await open()
    const leo = await client()
    await admin.doc(`spaces/${spaceId}`).update({ 'invite.createdAt': Timestamp.fromMillis(Date.now() - INVITE_TTL_MS - 1000) })
    await assertFails(enter(leo, { spaceId, code }))
  })

  it('quien tiene pareja no entra en otro espacio', async () => {
    const { leo } = await couple()
    const { spaceId, code } = await open()
    await assertFails(enter(leo, { spaceId, code }))
  })

  it('con pareja no se crean invitaciones ni se borra el espacio', async () => {
    const { ana, spaceId } = await couple()
    const batch = writeBatch(ana.db)
    batch.set(doc(ana.db, 'invites/ZZZZ2345'), { spaceId, createdAt: now() })
    batch.update(doc(ana.db, 'spaces', spaceId), { invite: { code: 'ZZZZ2345', createdAt: now() } })
    await assertFails(batch.commit())
    await assertFails(setDoc(doc(ana.db, 'invites/ZZZZ2345'), { spaceId, createdAt: now() }))
    await assertFails(deleteDoc(doc(ana.db, 'spaces', spaceId)))
  })
})

describe('un miembro tampoco hace trampas', () => {
  it('no edita el perfil del otro, los asientos ni los miembros', async () => {
    const { ana, leo, spaceId } = await couple()
    const ref = doc(ana.db, 'spaces', spaceId)
    await assertSucceeds(updateDoc(ref, { [`members.${ana.uid}`]: { seat: 'a', name: 'Anita', avatar: 'tako' } }))
    await assertFails(updateDoc(ref, { [`members.${leo.uid}.name`]: 'Perdedor' }))
    await assertFails(updateDoc(ref, { [`members.${ana.uid}.seat`]: 'b' }))
    await assertFails(updateDoc(ref, { memberUids: [ana.uid] }))
    await assertFails(updateDoc(ref, { memberUids: arrayUnion('tercera') }))
    await assertFails(updateDoc(ref, { activeCompetitionId: 'inventado-12345' }))
    await assertFails(updateDoc(ref, { lastFinishedId: 'inventado-12345' }))
  })

  it('no crea un duelo con marcador, en nombre de otro o sin anunciarlo', async () => {
    const { ana, leo, spaceId } = await couple()
    const create = (change: DocumentData, announce = true) => {
      const id = newId('duelo')
      const batch = writeBatch(ana.db)
      batch.set(doc(ana.db, `spaces/${spaceId}/competitions/${id}`), {
        memberUids: [ana.uid, leo.uid], status: 'active', restaurant: null, counts: { a: 0, b: 0 }, rev: 0, opCount: 0, batch: null,
        recentOpIds: [], result: null, startedAt: now(), startedBy: ana.uid, finishedAt: null, finishedBy: null, closedAt: null, lastBy: null,
        ...change,
      })
      if (announce) batch.update(doc(ana.db, 'spaces', spaceId), { activeCompetitionId: id })
      return batch.commit()
    }
    await assertFails(create({ counts: { a: 50, b: 0 } }))
    await assertFails(create({ status: 'finished', result: { winner: 'a', diff: 5 } }))
    await assertFails(create({ startedBy: leo.uid }))
    await assertFails(create({ startedAt: new Date(0) }))
    await assertFails(create({ memberUids: [ana.uid] }))
    await assertFails(create({ restaurant: 'x'.repeat(500) }))
    await assertFails(create({ extra: true }))
    await assertFails(create({}, false))
    await assertSucceeds(create({}))
    await assertFails(create({}))
  })

  describe('marcador', () => {
    let ana: Client, leo: Client, meal: string, space: string, competitionId: string
    beforeAll(async () => {
      const pair = await duel()
      ;({ ana, leo, competitionId } = pair)
      space = `spaces/${pair.spaceId}`
      meal = `${space}/competitions/${competitionId}`
    })

    type Draft = { ids: string[]; ops: DocumentData[]; duel: DocumentData; also: [string, DocumentData][] }
    /** Dos piezas para `a` escritas a mano, como las escribiría la app. */
    async function write(change: (draft: Draft) => void, who = ana) {
      const before = await stored(meal)
      const ids = [newId(), newId()]
      const op = (n: number): DocumentData => ({
        type: 'inc', seat: 'a', targetId: null, by: who.uid, delta: 1, status: 'applied', reason: null, undoneBy: null,
        after: { a: before.counts.a + n, b: before.counts.b }, seq: before.opCount + n, clientAt: Date.now(), at: now(),
      })
      const draft: Draft = {
        ids,
        ops: [op(1), op(2)],
        duel: {
          counts: { a: before.counts.a + 2, b: before.counts.b }, rev: before.rev + 1, opCount: before.opCount + 2, lastBy: who.uid,
          batch: { seq: before.opCount, counts: before.counts, at: now() },
          recentOpIds: [...before.recentOpIds, ...ids].slice(-RECENT_OPS),
        },
        also: [],
      }
      change(draft)
      const batch = writeBatch(who.db)
      draft.ops.forEach((data, n) => batch.set(doc(who.db, `${meal}/ops/${draft.ids[n]}`), data))
      if (Object.keys(draft.duel).length) batch.update(doc(who.db, meal), draft.duel)
      for (const [path, data] of draft.also) batch.update(doc(who.db, path), data)
      return batch.commit()
    }

    it('cada cambio del marcador necesita sus operaciones, y encajan una tras otra', async () => {
      await assertSucceeds(write(() => {}))
      await assertSucceeds(write(() => {}, leo))
      const old = (await stored(meal)).recentOpIds[0] as string
      const bad: Record<string, (draft: Draft) => void> = {
        'marcador sin operaciones': (d) => (d.ops = []),
        'operaciones sin marcador': (d) => (d.duel = {}),
        'más de lo que suman': (d) => (d.duel.counts.a += 10),
        'última operación inflada': (d) => { d.ops[1]!.after.a += 10; d.duel.counts.a += 10 },
        'primera operación inflada': (d) => { d.ops[0]!.after.a += 10; d.ops[1]!.after.a += 10; d.duel.counts.a += 10 },
        'partida falsa': (d) => { d.duel.batch.counts = { a: 500, b: 0 }; d.ops[0]!.after.a = 501; d.ops[1]!.after.a = d.duel.counts.a = 502 },
        'una pieza vale cinco': (d) => { d.ops[1]!.delta = 5; d.ops[1]!.after.a += 4; d.duel.counts.a += 4 },
        'tocar el otro marcador': (d) => { d.ops[1]!.after.b += 1; d.duel.counts.b += 1 },
        'salto de número': (d) => { d.ops[1]!.seq += 1; d.duel.opCount += 1 },
        'dos con el mismo número': (d) => (d.ops[1]!.seq = d.ops[0]!.seq),
        'fuera de la lista': (d) => (d.duel.recentOpIds[d.duel.recentOpIds.length - 2] = newId()),
        'reescribe la lista': (d) => (d.duel.recentOpIds[0] = newId()),
        'vacía la lista': (d) => (d.duel.recentOpIds = d.ids),
        'repite una ya contada': (d) => { d.ids[0] = old; d.duel.recentOpIds[d.duel.recentOpIds.length - 2] = old },
        'en nombre del otro': (d) => (d.ops[1]!.by = leo.uid),
        'culpa al otro del lote': (d) => (d.duel.lastBy = leo.uid),
        'salta la revisión': (d) => (d.duel.rev += 5),
        'fecha inventada': (d) => (d.ops[1]!.at = new Date(0)),
        'lote con fecha vieja': (d) => (d.duel.batch.at = new Date(0)),
        'campo de más': (d) => (d.ops[1]!.extra = 1),
        'tipo inventado': (d) => (d.ops[1]!.type = 'bonus'),
        'motivo en una aceptada': (d) => (d.ops[1]!.reason = 'below-zero'),
        'marcador no entero': (d) => { d.ops[1]!.after.a += 0.5; d.duel.counts.a += 0.5 },
        'nace deshecha por nadie': (d) => (d.ops[1]!.undoneBy = newId()),
        'termina de paso': (d) => (d.duel.status = 'finished'),
        'se apoya en sí misma': (d) => {
          d.ids[0] = d.ids[1]!
          d.ops = [{ ...d.ops[1]!, delta: 0, status: 'rejected', reason: 'below-zero', after: { a: 999, b: 0 } }]
          d.duel.recentOpIds.splice(-2, 2, d.ids[0], d.ids[0])
          d.duel.counts = { a: 999, b: 0 }
        },
        'vuelve a un marcador viejo': (d) => {
          d.ids = [d.ids[1]!]
          d.ops = [{ ...d.ops[1]!, after: { a: 2, b: 0 } }]
          d.duel.recentOpIds.splice(-2, 2, old, d.ids[0])
          d.duel.counts = { a: 2, b: 0 }
        },
        'rellena con identificadores vacíos': (d) => {
          d.ops.shift()
          d.duel.recentOpIds.splice(-2, 1, 'x'.repeat(5000))
          d.ids.shift()
        },
        'identificador raro': (d) => { d.ids[1] = 'corto'; d.duel.recentOpIds[d.duel.recentOpIds.length - 1] = 'corto' },
      }
      for (const [name, change] of Object.entries(bad)) {
        await assertFails(write(change)).catch(() => expect.fail(`se ha aceptado: ${name}`))
      }
      await assertSucceeds(write(() => {}))
    })

    it('no se deshace lo del otro, ni dos veces, ni por más de lo que valía', async () => {
      const [mine, his] = [inc('a'), inc('b')]
      await ana.call('applyOps', { competitionId, ops: [mine] })
      await leo.call('applyOps', { competitionId, ops: [his] })
      const undoing = (targetId: string, seat: 'a' | 'b', delta: number, mark = true) => (d: Draft) => {
        const last = d.ops[1]!
        Object.assign(last, { type: 'undo', targetId, seat, delta })
        last.after = { ...d.ops[0]!.after }
        last.after[seat] += delta
        d.duel.counts = last.after
        if (mark) d.also = [[`${meal}/ops/${targetId}`, { undoneBy: d.ids[1] }]]
      }
      await assertFails(write(undoing(his.id, 'b', -1)))
      await assertFails(write(undoing(mine.id, 'a', -1, false)))
      await assertFails(write(undoing(mine.id, 'a', -3)))
      await assertFails(write(undoing(mine.id, 'b', -1)))
      await assertSucceeds(write(undoing(mine.id, 'a', -1)))
      await assertFails(write(undoing(mine.id, 'a', -1)))
      await assertFails(updateDoc(doc(ana.db, `${meal}/ops/${mine.id}`), { undoneBy: null }))
      await assertFails(updateDoc(doc(leo.db, `${meal}/ops/${his.id}`), { undoneBy: mine.id }))
    })

    it('ni reescribe ni borra el historial', async () => {
      const id = (await stored(meal)).recentOpIds[0] as string
      await assertFails(updateDoc(doc(ana.db, `${meal}/ops/${id}`), { 'after.a': 99 }))
      await assertFails(updateDoc(doc(ana.db, `${meal}/ops/${id}`), { clientAt: 1 }))
      await assertFails(deleteDoc(doc(ana.db, `${meal}/ops/${id}`)))
      await assertFails(deleteDoc(doc(ana.db, meal)))
      await assertFails(updateDoc(doc(ana.db, meal), { startedAt: new Date(0) }))
    })

    it('el final lo decide el marcador', async () => {
      const { counts, rev } = await stored(meal)
      const diff = Math.abs(counts.a - counts.b)
      const winner = counts.a > counts.b ? 'a' : 'b'
      const close = (change: DocumentData, ofSpace: DocumentData | null = {}) => {
        const batch = writeBatch(ana.db)
        batch.update(doc(ana.db, meal), { status: 'finished', result: { winner, diff }, finishedAt: now(), finishedBy: ana.uid, rev: rev + 1, ...change })
        if (ofSpace) batch.update(doc(ana.db, space), { activeCompetitionId: null, lastFinishedId: competitionId, ...ofSpace })
        return batch.commit()
      }
      expect(diff).toBeGreaterThan(0)
      await assertFails(close({ result: { winner: winner === 'a' ? 'b' : 'a', diff } }))
      await assertFails(close({ result: { winner, diff: diff + 1 } }))
      await assertFails(close({ result: { winner: 'tie', diff: 0 } }))
      await assertFails(close({ status: 'discarded', result: null }))
      await assertFails(close({ status: 'discarded', result: null }, { lastFinishedId: null }))
      await assertFails(close({ finishedAt: new Date(0) }))
      await assertFails(close({ finishedBy: leo.uid }))
      await assertFails(close({ counts: { a: 999, b: 0 } }))
      await assertFails(close({}, null))
      await assertFails(close({}, { lastFinishedId: null }))
      await assertFails(updateDoc(doc(ana.db, space), { activeCompetitionId: null }))
      await assertSucceeds(close({}))
      await assertFails(write(() => {}))
      await assertFails(updateDoc(doc(ana.db, meal), { status: 'active' }))
    })
  })

  it('otra pareja no escribe en un duelo ajeno', async () => {
    const { spaceId, competitionId } = await duel()
    const { ana: ajena } = await couple()
    await assertFails(updateDoc(doc(ajena.db, `spaces/${spaceId}/competitions/${competitionId}`), { restaurant: 'Aquí' }))
    await assertFails(updateDoc(doc(ajena.db, `spaces/${spaceId}`), { activeCompetitionId: null }))
  })
})
