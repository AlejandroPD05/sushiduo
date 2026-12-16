import { describe, expect, it, vi } from 'vitest'
import type { ApplyOpsResult } from '../../shared/api'
import { reduceOps, type KnownOp } from '../../shared/counter'
import { RECENT_OPS } from '../../shared/limits'
import type { Counts, OpInput } from '../../shared/types'
import { newest, project, type Base } from '../../src/data/optimistic'
import { createQueue, type Clock, type Send } from '../../src/data/queue'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  full = false
  get length() { return this.map.size }
  clear() { this.map.clear() }
  getItem(key: string) { return this.map.get(key) ?? null }
  key(index: number) { return [...this.map.keys()][index] ?? null }
  removeItem(key: string) { this.map.delete(key) }
  setItem(key: string, value: string) {
    if (this.full) throw new DOMException('lleno', 'QuotaExceededError')
    this.map.set(key, value)
  }
}

/** Servidor de mentira con la misma semántica que `applyOps`: guarda ids y reduce. */
function fakeServer() {
  let counts: Counts = { a: 0, b: 0 }
  let rev = 0
  let recentOpIds: string[] = []
  const log = new Map<string, KnownOp & { reason: ApplyOpsResult['outcomes'][number]['reason'] }>()
  return {
    snapshot: (): Base => ({ counts, rev, recentOpIds: [...recentOpIds] }),
    apply(ops: OpInput[], by = 'yo'): ApplyOpsResult {
      const { counts: next, outcomes, undone } = reduceOps(counts, ops, by, log)
      counts = next
      if (outcomes.length) rev++
      for (const o of outcomes) {
        const type = ops.find((op) => op.id === o.id)!.type
        log.set(o.id, { type, seat: o.seat, by, delta: o.delta, status: o.status, reason: o.reason, undoneBy: null })
      }
      for (const [target, undo] of undone) log.set(target, { ...log.get(target)!, undoneBy: undo })
      recentOpIds = [...recentOpIds, ...outcomes.map((o) => o.id)].slice(-RECENT_OPS)
      return { counts, rev, recentOpIds, outcomes: ops.map(({ id }) => ({ id, status: log.get(id)!.status, reason: log.get(id)!.reason })) }
    },
  }
}

const events = () => ({ changed: vi.fn(), acknowledged: vi.fn(), dropped: vi.fn() })
const inc = (id: string, seat: 'a' | 'b' = 'a') => ({ id, type: 'inc' as const, seat, clientAt: 1, competitionId: 'c1' })

function manualClock() {
  const timers: (() => void)[] = []
  const clock: Clock = { now: () => 1000, setTimeout: (run) => timers.push(run), clearTimeout: (id) => void (timers[id - 1] = () => {}) }
  return { clock, fire: () => timers.splice(0).forEach((run) => run()) }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('cola de operaciones', () => {
  it('agrupa lo que se pulsa mientras hay un lote en vuelo y conserva el orden', async () => {
    const sent: string[][] = []
    const server = fakeServer()
    const send: Send = async (_id, ops) => {
      sent.push(ops.map((op) => op.id))
      await settle()
      return { ok: true, result: server.apply(ops) }
    }
    const queue = createQueue('yo', new MemoryStorage(), send, events())
    for (const id of ['1', '2', '3', '4']) queue.add(inc(id))
    await queue.flush()
    expect(sent).toEqual([['1'], ['2', '3', '4']])
    expect(queue.size()).toBe(0)
    expect(server.snapshot().counts.a).toBe(4)
  })

  it('si se pierde la respuesta, reintenta y no cuenta dos veces', async () => {
    const server = fakeServer()
    const { clock, fire } = manualClock()
    let calls = 0
    const send: Send = async (_id, ops) => {
      const result = server.apply(ops)
      return ++calls === 1 ? { ok: false, permanent: false } : { ok: true, result }
    }
    const queue = createQueue('yo', new MemoryStorage(), send, events(), clock)
    queue.add(inc('1'))
    await settle()
    expect(queue.failing()).toBe(true)
    expect(queue.size()).toBe(1)
    fire()
    await settle()
    expect(calls).toBe(2)
    expect(queue.size()).toBe(0)
    expect(server.snapshot().counts.a).toBe(1)
  })

  it('sobrevive a cerrar la app y solo recupera lo de su usuario', async () => {
    const storage = new MemoryStorage()
    const offline: Send = async () => ({ ok: false, permanent: false })
    const { clock } = manualClock()
    const first = createQueue('yo', storage, offline, events(), clock)
    first.add(inc('1'))
    first.add(inc('2'))
    first.dispose()
    storage.setItem('sushiduo:op:yo:rota', '{')
    const again = createQueue('yo', storage, offline, events(), clock)
    expect(again.pending('c1').map((op) => op.id)).toEqual(['1', '2'])
    expect(createQueue('otra', storage, offline, events(), clock).size()).toBe(0)
  })

  it('descarta un rechazo definitivo y avisa', async () => {
    const log = events()
    const queue = createQueue('yo', new MemoryStorage(), async () => ({ ok: false, permanent: true }), log)
    queue.add(inc('1'))
    await queue.flush()
    expect(log.dropped).toHaveBeenCalledOnce()
    expect(queue.size()).toBe(0)
  })

  it('lo que confirma otra pestaña no desaparece hasta tener aquí su marcador', async () => {
    const storage = new MemoryStorage()
    const server = fakeServer()
    const { clock } = manualClock()
    let up = false
    const send: Send = async (_id, ops) => (up ? { ok: true, result: server.apply(ops) } : { ok: false, permanent: false })
    const log = events()
    const here = createQueue('yo', storage, send, log, clock)
    here.add(inc('1'))
    await settle()
    expect(here.failing()).toBe(true)

    // La otra pestaña lo envía y borra la clave.
    server.apply([{ id: '1', type: 'inc', seat: 'a', clientAt: 1 }])
    storage.removeItem('sushiduo:op:yo:1')
    up = true
    here.reload(null)
    expect(here.pending('c1')).toHaveLength(1)
    await here.flush()
    expect(log.acknowledged).toHaveBeenLastCalledWith('c1', expect.objectContaining({ counts: { a: 1, b: 0 } }), expect.anything())
    expect(here.size()).toBe(0)
    expect(here.failing()).toBe(false)
  })

  it('se entera de lo que otra pestaña añadió y envió antes del aviso', () => {
    const { clock } = manualClock()
    const queue = createQueue('yo', new MemoryStorage(), async () => ({ ok: false, permanent: false }), events(), clock)
    queue.reload(JSON.stringify({ ...inc('9'), n: 5 }))
    expect(queue.pending('c1').map((op) => op.id)).toEqual(['9'])
    queue.reload('{')
    expect(queue.size()).toBe(1)
  })

  it('si no puede guardar, no finge haber contado', () => {
    const storage = new MemoryStorage()
    storage.full = true
    const queue = createQueue('yo', storage, async () => ({ ok: false, permanent: false }), events())
    expect(queue.add(inc('1'))).toBe(false)
    expect(queue.size()).toBe(0)
  })
})

describe('marcador optimista', () => {
  const pending = (op: object) => ({ competitionId: 'c1', n: 1, clientAt: 1, ...op }) as never

  it('no cuenta dos veces si el snapshot llega antes que la respuesta', () => {
    const base: Base = { counts: { a: 1, b: 0 }, rev: 1, recentOpIds: ['1'] }
    expect(project(base, [pending(inc('1')), pending(inc('2'))], 'yo')).toEqual({ counts: { a: 2, b: 0 }, unconfirmed: 1 })
  })

  it('la respuesta también reconoce lo que envió otra pestaña', () => {
    const server = fakeServer()
    server.apply([inc('otra-pestaña')])
    const base = newest(null, server.apply([inc('mia')]))
    expect(project(base, [pending(inc('otra-pestaña'))], 'yo')).toEqual({ counts: { a: 2, b: 0 }, unconfirmed: 0 })
  })

  it('una revisión antigua no pisa a una nueva', () => {
    const fresh: Base = { counts: { a: 5, b: 0 }, rev: 6, recentOpIds: ['x'] }
    expect(newest(fresh, { counts: { a: 4, b: 0 }, rev: 5, recentOpIds: ['a', 'b'] })).toBe(fresh)
  })

  it('pinta el deshacer de algo ya confirmado', () => {
    const base: Base = { counts: { a: 3, b: 0 }, rev: 3, recentOpIds: ['1'] }
    const undo = pending({ id: '2', type: 'undo', targetId: '1', target: { seat: 'a', delta: 1 } })
    expect(project(base, [undo], 'yo').counts.a).toBe(2)
  })

  it('con cualquier orden de llegada, el marcador nunca retrocede ni se adelanta', () => {
    // Dos teléfonos, entregas desordenadas: propiedad comprobada con muchas semillas.
    for (let seed = 1; seed <= 300; seed++) {
      let state = seed
      const random = () => ((state = (state * 48271) % 2147483647) / 2147483647)
      const server = fakeServer()
      let base: Base = server.snapshot()
      let queue: ReturnType<typeof inc>[] = []
      const inbox: (() => void)[] = []
      let mine = 0
      let seen = 0
      for (let step = 0; step < 40; step++) {
        const roll = random()
        if (roll < 0.4) {
          queue = [...queue, inc(`m${step}`)]
          mine++
        } else if (roll < 0.6 && queue.length) {
          const batch = queue
          const result = server.apply(batch)
          const snap = server.snapshot()
          inbox.push(() => {
            base = newest(base, result)
            queue = queue.filter((op) => !batch.includes(op))
          })
          inbox.push(() => void (base = newest(base, snap)))
        } else if (roll < 0.75) {
          server.apply([{ id: `o${step}`, type: 'inc', seat: 'b', clientAt: 1 }], 'otra')
          const snap = server.snapshot()
          inbox.push(() => void (base = newest(base, snap)))
        } else if (inbox.length) {
          inbox.splice(Math.floor(random() * inbox.length), 1)[0]!()
        }
        const now = project(base, queue.map((op, n) => ({ ...op, n })), 'yo').counts.a
        expect(now).toBe(mine)
        expect(now).toBeGreaterThanOrEqual(seen)
        seen = now
      }
    }
  })
})
