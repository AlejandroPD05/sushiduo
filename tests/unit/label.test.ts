import { describe, expect, it } from 'vitest'
import { composeLabel, LABEL_H, LABEL_W, SEAT_INK, type LabelInput } from '../../src/art/compose'

const input = (id: string, a: number, b: number): LabelInput => ({
  id, counts: { a, b }, winner: a === b ? 'tie' : a > b ? 'a' : 'b', restaurant: null, date: '1 ene 2026', names: { a: 'Ana', b: 'Leo' },
})

describe('composeLabel', () => {
  it('imprime exactamente una pieza por pieza comida, en la tinta de cada uno', () => {
    for (let i = 0; i < 60; i++) {
      const [a, b] = [(i * 7) % 43, 1 + ((i * 13) % 37)]
      const { strokes } = composeLabel(input(`duelo-${i}`, a, b))
      // La tinta de cada pieza es el único trazo relleno con desplazamiento de registro y sin contorno propio.
      const printed = (ink: string) => strokes.slice(4).filter((s) => s.fill === ink && !s.stroke && !s.d.startsWith('M-2.4')).length
      expect([printed(SEAT_INK.a), printed(SEAT_INK.b)], `duelo-${i}`).toEqual([a, b])
    }
  })

  it('es estable para un mismo encuentro y no se sale de la etiqueta', () => {
    for (let i = 0; i < 80; i++) {
      const data = input(`x${i}`, (i * 11) % 90, (i * 5) % 90)
      const art = composeLabel(data)
      expect(composeLabel(data)).toEqual(art)
      for (const { x = 0, y = 0 } of art.strokes.slice(4)) {
        expect(x, `x${i}`).toBeGreaterThan(14)
        expect(x, `x${i}`).toBeLessThan(LABEL_W - 14)
        expect(y, `x${i}`).toBeGreaterThan(45)
        expect(y, `x${i}`).toBeLessThan(160)
      }
      expect(art.letters.every((l) => l.y < LABEL_H)).toBe(true)
    }
  })
})
