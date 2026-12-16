import { describe, expect, it } from 'vitest'
import { MAX_BATCH } from '../../shared/limits'
import { parseInviteCode, parseName, parseOps, parseRestaurant } from '../../shared/validate'

const id = (n: number) => `op-${String(n).padStart(12, '0')}`

describe('validación', () => {
  it('limpia nombres y rechaza vacíos, largos y tipos raros', () => {
    expect(parseName('  Ana\n  María ')).toBe('Ana María')
    expect(parseName('a‮b')).toBe('a b')
    // Los emojis compuestos se conservan; un nombre hecho solo de invisibles, no.
    expect(parseName('Ana \u{1F469}\u200D\u{1F373}')).toBe('Ana \u{1F469}\u200D\u{1F373}')
    expect(parseName('\u200D\u200D')).toBeNull()
    expect(parseName('a\u200Db')).toBe('ab')
    for (const bad of ['', '   ', 'x'.repeat(19), 3, null, undefined, {}]) expect(parseName(bad)).toBeNull()
  })

  it('distingue sin restaurante de restaurante no válido', () => {
    expect(parseRestaurant(null)).toBeNull()
    expect(parseRestaurant('  ')).toBeNull()
    expect(parseRestaurant(' Kaiten  Río ')).toBe('Kaiten Río')
    expect(parseRestaurant('x'.repeat(49))).toBeUndefined()
    expect(parseRestaurant(4)).toBeUndefined()
  })

  it('acepta el código suelto, con guion o dentro del enlace', () => {
    expect(parseInviteCode('abcd-2345')).toBe('ABCD2345')
    expect(parseInviteCode('https://x.web.app/unirse/ABCD2345?x=1')).toBe('ABCD2345')
    expect(parseInviteCode('https://x.web.app/unirse/ABCD2345')).toBe('ABCD2345')
    expect(parseInviteCode('ABCD234O')).toBeNull()
    expect(parseInviteCode('ABC')).toBeNull()
  })

  it('valida lotes completos: nada de lotes a medias', () => {
    const ok = { id: id(1), type: 'inc', seat: 'a', clientAt: 1 }
    expect(parseOps([ok])).toHaveLength(1)
    expect(parseOps([ok, ok])).toBeNull()
    expect(parseOps([])).toBeNull()
    expect(parseOps([{ ...ok, seat: 'c' }])).toBeNull()
    expect(parseOps([{ ...ok, type: 'set' }])).toBeNull()
    expect(parseOps([{ ...ok, id: '../x' }])).toBeNull()
    expect(parseOps([{ ...ok, clientAt: Number.NaN }])).toBeNull()
    expect(parseOps([{ id: id(2), type: 'undo', targetId: id(2), clientAt: 1 }])).toBeNull()
    expect(parseOps(Array.from({ length: MAX_BATCH + 1 }, (_, n) => ({ ...ok, id: id(n) })))).toBeNull()
  })
})
