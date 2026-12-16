import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { Timestamp } from 'firebase-admin/firestore'
import { afterAll, describe, expect, it } from 'vitest'
import { INVITE_TTL_MS, MAX_BATCH, RECENT_OPS } from '../../shared/limits'
import { admin, client, closeClients, couple, dec, duel, inc, inviteCode, newId, reasonOf, undo } from './helpers'

afterAll(closeClients)

const profile = { name: 'Eva', avatar: 'ebi' } as const

describe('autenticación', () => {
  it('nada se escribe sin sesión', async () => {
    const guest = await client(false)
    expect(await reasonOf(guest.call('createSpace', profile))).toBe('signed-out')
    expect(await reasonOf(guest.call('applyOps', { competitionId: newId(), ops: [inc('a')] }))).toBe('signed-out')
  })

  it('con sesión pero sin espacio no se puede tocar nada', async () => {
    const loner = await client()
    expect(await reasonOf(loner.call('startCompetition', { id: newId(), restaurant: null }))).toBe('no-space')
    expect(await reasonOf(loner.call('renewInvite', {}))).toBe('no-space')
  })
})

describe('espacio e invitaciones', () => {
  it('crear dos veces devuelve el mismo espacio', async () => {
    const ana = await client()
    const [one, two] = await Promise.all([ana.call('createSpace', profile), ana.call('createSpace', profile)])
    expect(one.spaceId).toBe(two.spaceId)
  })

  it('une a la segunda persona, gasta el código y no admite una tercera', async () => {
    const ana = await client()
    const { spaceId } = await ana.call('createSpace', profile)
    const code = await inviteCode(spaceId)
    expect(await reasonOf(ana.call('joinSpace', { code, ...profile }))).toBe('invite-own')

    const [leo, tercero] = await Promise.all([client(), client()])
    const outcomes = await Promise.all([
      reasonOf(leo.call('joinSpace', { code: code.toLowerCase(), ...profile })),
      reasonOf(tercero.call('joinSpace', { code, ...profile })),
    ])
    expect(outcomes.filter((reason) => reason === null)).toHaveLength(1)

    // Si se perdió la respuesta, quien entró repite y obtiene su espacio.
    const winner = outcomes[0] === null ? leo : tercero
    expect(await winner.call('joinSpace', { code, ...profile })).toEqual({ spaceId })

    const space = (await admin.doc(`spaces/${spaceId}`).get()).data()!
    expect(space.memberUids).toHaveLength(2)
    expect(Object.values(space.members as Record<string, { seat: string }>).map((m) => m.seat).sort()).toEqual(['a', 'b'])
    expect(space.invite).toBeNull()
    expect((await admin.doc(`invites/${code}`).get()).exists).toBe(false)
    expect(await reasonOf(ana.call('renewInvite', {}))).toBe('space-full')
  })

  it('renovar invalida el código anterior y un código caducado no vale', async () => {
    const [ana, leo] = await Promise.all([client(), client()])
    const { spaceId } = await ana.call('createSpace', profile)
    const old = await inviteCode(spaceId)
    const { code } = await ana.call('renewInvite', {})
    expect(await reasonOf(leo.call('joinSpace', { code: old, ...profile }))).toBe('invite-invalid')
    await admin.doc(`spaces/${spaceId}`).update({ 'invite.createdAt': Timestamp.fromMillis(Date.now() - INVITE_TTL_MS - 1000) })
    expect(await reasonOf(leo.call('joinSpace', { code, ...profile }))).toBe('invite-invalid')
  })

  it('si los dos crearon espacio, quien se une abandona el suyo vacío', async () => {
    const [ana, leo] = await Promise.all([client(), client()])
    const mine = await ana.call('createSpace', profile)
    const theirs = await leo.call('createSpace', profile)
    const orphanCode = await inviteCode(theirs.spaceId)
    await leo.call('joinSpace', { code: await inviteCode(mine.spaceId), ...profile })
    expect((await admin.doc(`spaces/${theirs.spaceId}`).get()).exists).toBe(false)
    expect((await admin.doc(`invites/${orphanCode}`).get()).exists).toBe(false)
  })

  it('quien ya tiene pareja no puede irse a otro espacio', async () => {
    const { leo } = await couple()
    const otra = await client()
    const { spaceId } = await otra.call('createSpace', profile)
    expect(await reasonOf(leo.call('joinSpace', { code: await inviteCode(spaceId), ...profile }))).toBe('already-in-space')
  })

  it('valida el perfil y solo cambia el propio', async () => {
    const { ana, leo, spaceId } = await couple()
    expect(await reasonOf(ana.call('updateProfile', { name: '', avatar: 'ebi' }))).toBe('invalid-input')
    expect(await reasonOf(ana.call('updateProfile', { name: 'Ana', avatar: 'pizza' as never }))).toBe('invalid-input')
    await ana.call('updateProfile', { name: 'Anita', avatar: 'tako' })
    const { members } = (await admin.doc(`spaces/${spaceId}`).get()).data()!
    expect(members[ana.uid]).toEqual({ seat: 'a', name: 'Anita', avatar: 'tako' })
    expect(members[leo.uid].name).toBe('Leo')
  })
})

describe('duelos', () => {
  it('hace falta la pareja y solo hay uno activo', async () => {
    const sola = await client()
    await sola.call('createSpace', profile)
    expect(await reasonOf(sola.call('startCompetition', { id: newId('duelo'), restaurant: null }))).toBe('partner-missing')

    const { ana, leo, spaceId } = await couple()
    const outcomes = await Promise.all([
      reasonOf(ana.call('startCompetition', { id: newId('duelo'), restaurant: 'Kaiten' })),
      reasonOf(leo.call('startCompetition', { id: newId('duelo'), restaurant: null })),
    ])
    expect(outcomes.sort()).toEqual(['already-active', null])
    expect((await admin.collection(`spaces/${spaceId}/competitions`).get()).size).toBe(1)
  })

  it('repetir el inicio con el mismo id no crea otro', async () => {
    const { ana } = await couple()
    const input = { id: newId('duelo'), restaurant: null }
    expect(await ana.call('startCompetition', input)).toEqual(await ana.call('startCompetition', input))
    await ana.call('finishCompetition', { competitionId: input.id, expected: { a: 0, b: 0 } })
    expect(await reasonOf(ana.call('startCompetition', input))).toBe('not-found')
  })

  it('suma, resta y no baja de cero', async () => {
    const { ana, leo, competitionId } = await duel()
    const first = await ana.call('applyOps', { competitionId, ops: [inc('a'), inc('a'), inc('b')] })
    expect(first.counts).toEqual({ a: 2, b: 1 })
    const second = await leo.call('applyOps', { competitionId, ops: [dec('b'), dec('b'), dec('a')] })
    expect(second.counts).toEqual({ a: 1, b: 0 })
    expect(second.outcomes.map((o) => o.reason)).toEqual([null, 'below-zero', null])
    expect(second.rev).toBe(2)
  })

  it('reenviar un lote no vuelve a contar, ni siquiera en paralelo', async () => {
    const { ana, competitionId, spaceId } = await duel()
    const ops = [inc('a'), inc('a'), dec('b')]
    const answers = await Promise.all(Array.from({ length: 5 }, () => ana.call('applyOps', { competitionId, ops })))
    for (const answer of answers) {
      expect(answer.counts).toEqual({ a: 2, b: 0 })
      expect(answer.outcomes.map((o) => o.status)).toEqual(['applied', 'applied', 'rejected'])
    }
    expect((await admin.collection(`spaces/${spaceId}/competitions/${competitionId}/ops`).get()).size).toBe(3)
  })

  it('una resta rechazada sigue rechazada aunque luego haya piezas', async () => {
    const { ana, competitionId } = await duel()
    const late = dec('a')
    await ana.call('applyOps', { competitionId, ops: [late] })
    await ana.call('applyOps', { competitionId, ops: [inc('a')] })
    expect((await ana.call('applyOps', { competitionId, ops: [late] })).counts.a).toBe(1)
  })

  it('cuenta bien las pulsaciones simultáneas de los dos', async () => {
    const { ana, leo, competitionId, spaceId } = await duel()
    // Como la app: cada dispositivo envía un lote cada vez y, si falla, repite el mismo.
    const device = async (who: typeof ana, seat: 'a' | 'b') => {
      for (let i = 0; i < 5; i++) {
        const ops = [inc(seat), inc('a')]
        for (let attempt = 1; ; attempt++) {
          try {
            await who.call('applyOps', { competitionId, ops })
            break
          } catch (error) {
            if (attempt === 5) throw error
          }
        }
      }
    }
    await Promise.all([device(ana, 'a'), device(ana, 'a'), device(leo, 'b'), device(leo, 'b')])
    const competition = (await admin.doc(`spaces/${spaceId}/competitions/${competitionId}`).get()).data()!
    expect(competition.counts).toEqual({ a: 30, b: 10 })
    expect(competition.opCount).toBe(40)
    const log = await admin.collection(`spaces/${spaceId}/competitions/${competitionId}/ops`).orderBy('seq').get()
    expect(log.docs.map((d) => d.data().seq)).toEqual(Array.from({ length: 40 }, (_, n) => n + 1))
    expect(log.docs.at(-1)!.data().after).toEqual({ a: 30, b: 10 })
  })

  it('deshace la operación indicada, una vez y solo si es propia', async () => {
    const { ana, leo, competitionId, spaceId } = await duel()
    const piece = inc('a')
    await ana.call('applyOps', { competitionId, ops: [piece] })
    await leo.call('applyOps', { competitionId, ops: [inc('a')] })
    expect((await leo.call('applyOps', { competitionId, ops: [undo(piece.id)] })).outcomes[0]!.reason).toBe('not-yours')

    const twice = await Promise.all([
      ana.call('applyOps', { competitionId, ops: [undo(piece.id)] }),
      ana.call('applyOps', { competitionId, ops: [undo(piece.id)] }),
    ])
    expect(twice.map((t) => t.outcomes[0]!.status).sort()).toEqual(['applied', 'rejected'])
    const base = admin.doc(`spaces/${spaceId}/competitions/${competitionId}`)
    expect((await base.get()).data()!.counts.a).toBe(1)
    expect((await base.collection('ops').doc(piece.id).get()).data()!.undoneBy).toBeTruthy()
  })

  it('acepta un lote con deshacer de piezas propias, de antes y del mismo lote', async () => {
    const { ana, competitionId, spaceId } = await duel()
    const before = [inc('a'), inc('b'), inc('a'), inc('b')]
    await ana.call('applyOps', { competitionId, ops: before })
    const full = await ana.call('applyOps', { competitionId, ops: before.map((op) => undo(op.id)) })
    expect(full.counts).toEqual({ a: 0, b: 0 })
    const again = inc('b')
    const mixed = await ana.call('applyOps', { competitionId, ops: [again, undo(again.id), inc('a'), dec('a'), dec('a'), undo(before[0]!.id)] })
    expect(mixed.counts).toEqual({ a: 0, b: 0 })
    expect(mixed.outcomes.map((o) => o.reason)).toEqual([null, null, null, null, 'below-zero', 'nothing-to-undo'])
    const log = await admin.collection(`spaces/${spaceId}/competitions/${competitionId}/ops`).orderBy('seq').get()
    expect(log.docs.map((d) => d.data().seq)).toEqual(Array.from({ length: 14 }, (_, n) => n + 1))
  })

  it('recorta la lista de identificadores recientes', async () => {
    const { ana, competitionId, spaceId } = await duel()
    const batches = RECENT_OPS / MAX_BATCH + 2
    for (let i = 0; i < batches; i++) {
      await ana.call('applyOps', { competitionId, ops: Array.from({ length: MAX_BATCH }, () => inc('a')) })
    }
    const data = (await admin.doc(`spaces/${spaceId}/competitions/${competitionId}`).get()).data()!
    expect(data.counts.a).toBe(batches * MAX_BATCH)
    expect(data.recentOpIds).toHaveLength(RECENT_OPS)
  })

  it('rechaza lotes mal formados', async () => {
    const { ana, competitionId } = await duel()
    expect(await reasonOf(ana.call('applyOps', { competitionId, ops: Array.from({ length: 5 }, () => undo(newId())) }))).toBe('invalid-input')
    const bad = [{ ...inc('a'), seat: 'c' }] as never
    expect(await reasonOf(ana.call('applyOps', { competitionId, ops: bad }))).toBe('invalid-input')
    expect(await reasonOf(ana.call('applyOps', { competitionId: '../../x', ops: [inc('a')] }))).toBe('invalid-input')
  })

  it('otra pareja no puede tocar un duelo ajeno', async () => {
    const { competitionId } = await duel()
    const other = await couple()
    expect(await reasonOf(other.ana.call('applyOps', { competitionId, ops: [inc('a')] }))).toBe('not-found')
    expect(await reasonOf(other.ana.call('finishCompetition', { competitionId, expected: { a: 0, b: 0 } }))).toBe('not-found')
  })
})

describe('final del duelo', () => {
  it('exige el marcador que se vio, decide y es idempotente', async () => {
    const { ana, leo, competitionId, spaceId } = await duel()
    await ana.call('applyOps', { competitionId, ops: [inc('a'), inc('a'), inc('b')] })
    expect(await reasonOf(leo.call('finishCompetition', { competitionId, expected: { a: 1, b: 1 } }))).toBe('counts-changed')
    const input = { competitionId, expected: { a: 2, b: 1 } }
    const done = await Promise.all([ana.call('finishCompetition', input), leo.call('finishCompetition', input)])
    for (const answer of done) expect(answer).toEqual({ discarded: false, result: { winner: 'a', diff: 1 } })
    expect((await admin.doc(`spaces/${spaceId}`).get()).data()!.activeCompetitionId).toBeNull()
  })

  it('una pieza que llega tarde se rechaza y lo ya registrado sigue reconocido', async () => {
    const { ana, leo, competitionId } = await duel()
    const counted = inc('a')
    await ana.call('applyOps', { competitionId, ops: [counted] })
    await leo.call('finishCompetition', { competitionId, expected: { a: 1, b: 0 } })
    const answer = await ana.call('applyOps', { competitionId, ops: [counted, inc('a')] })
    expect(answer.counts).toEqual({ a: 1, b: 0 })
    expect(answer.outcomes.map((o) => [o.status, o.reason])).toEqual([['applied', null], ['rejected', 'closed']])
  })

  it('detecta el empate', async () => {
    const { ana, competitionId } = await duel()
    await ana.call('applyOps', { competitionId, ops: [inc('a'), inc('b')] })
    const { result } = await ana.call('finishCompetition', { competitionId, expected: { a: 1, b: 1 } })
    expect(result).toEqual({ winner: 'tie', diff: 0 })
  })

  it('a cero se descarta y no entra en el historial', async () => {
    const { ana, competitionId, spaceId } = await duel()
    expect(await ana.call('finishCompetition', { competitionId, expected: { a: 0, b: 0 } })).toEqual({ discarded: true, result: null })
    const data = (await admin.doc(`spaces/${spaceId}/competitions/${competitionId}`).get()).data()!
    expect(data.status).toBe('discarded')
  })

  it('solo se reabre el último y sin otro en marcha', async () => {
    const { ana, leo, competitionId } = await duel()
    await ana.call('applyOps', { competitionId, ops: [inc('a')] })
    await ana.call('finishCompetition', { competitionId, expected: { a: 1, b: 0 } })
    const second = newId('duelo')
    await leo.call('startCompetition', { id: second, restaurant: null })
    expect(await reasonOf(ana.call('reopenCompetition', { competitionId }))).toBe('already-active')
    await ana.call('applyOps', { competitionId: second, ops: [inc('b')] })
    await ana.call('finishCompetition', { competitionId: second, expected: { a: 0, b: 1 } })
    expect(await reasonOf(ana.call('reopenCompetition', { competitionId }))).toBe('not-reopenable')
    await ana.call('reopenCompetition', { competitionId: second })
    expect((await ana.call('applyOps', { competitionId: second, ops: [inc('b')] })).counts).toEqual({ a: 0, b: 2 })
  })
})

describe('reabrir conserva la comida', () => {
  it('una corrección días después no cambia la fecha; un cierre por error sí alarga', async () => {
    const { ana, competitionId, spaceId } = await duel()
    await ana.call('applyOps', { competitionId, ops: [inc('a')] })
    await ana.call('finishCompetition', { competitionId, expected: { a: 1, b: 0 } })
    const ref = doc(ana.db, `spaces/${spaceId}/competitions/${competitionId}`)
    const first = (await getDoc(ref)).data()!.finishedAt.toMillis()

    await ana.call('reopenCompetition', { competitionId })
    await ana.call('finishCompetition', { competitionId, expected: { a: 1, b: 0 } })
    expect((await getDoc(ref)).data()!.finishedAt.toMillis()).toBeGreaterThan(first)

    const saturday = Timestamp.fromMillis(Date.now() - 2 * 24 * 3600 * 1000)
    await admin.doc(ref.path).update({ finishedAt: saturday })
    await ana.call('reopenCompetition', { competitionId })
    await ana.call('applyOps', { competitionId, ops: [inc('a')] })
    await ana.call('finishCompetition', { competitionId, expected: { a: 2, b: 0 } })
    const meal = (await getDoc(ref)).data()!
    expect(meal.finishedAt.toMillis()).toBe(saturday.toMillis())
    expect(meal.lastBy).toBe(ana.uid)
  })
})

describe('tiempo real', () => {
  it('el otro teléfono recibe la pieza por su listener', async () => {
    const { ana, leo, competitionId, spaceId } = await duel()
    let seen = -1
    const arrived = new Promise<number>((resolve) => {
      const started = Date.now()
      const stop = onSnapshot(doc(leo.db, `spaces/${spaceId}/competitions/${competitionId}`), (snap) => {
        seen = snap.data()!.counts.a
        if (seen === 1) {
          stop()
          resolve(Date.now() - started)
        }
      })
    })
    await ana.call('applyOps', { competitionId, ops: [inc('a')] })
    expect(await arrived).toBeLessThan(5000)
  })
})
