import { describe, expect, it } from 'vitest'
import { GRAVITY, hopAt, hopDuration, waveDelay, type HopSpec } from '../../src/three/motion'

const spec: HopSpec = { height: 0.6, tilt: 0.2, heading: 0 }
const samples = (s: HopSpec, step = 1 / 240) => Array.from({ length: Math.ceil(hopDuration(s) / step) + 2 }, (_, i) => i * step)

describe('hopAt', () => {
  it('empieza y termina en reposo', () => {
    expect(hopAt(0, spec)).toEqual({ y: 0, tilt: 0, squash: 1 })
    expect(hopAt(-1, spec)).toEqual({ y: 0, tilt: 0, squash: 1 })
    expect(hopAt(hopDuration(spec) + 0.01, spec)).toEqual({ y: 0, tilt: 0, squash: 1 })
  })

  it('alcanza la altura pedida y nunca atraviesa la bandeja', () => {
    const heights = samples(spec).map((t) => hopAt(t, spec).y)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(-1e-9)
    expect(Math.max(...heights)).toBeCloseTo(spec.height, 2)
  })

  it('tarda lo que dicta la gravedad en el primer vuelo', () => {
    const flight = 2 * Math.sqrt((2 * spec.height) / GRAVITY)
    expect(hopAt(flight * 0.5, spec).y).toBeCloseTo(spec.height, 3)
    expect(hopAt(flight - 1e-4, spec).y).toBeLessThan(0.01)
  })

  it('cada rebote es más bajo que el anterior', () => {
    const peaks: number[] = []
    const ys = samples(spec).map((t) => hopAt(t, spec).y)
    for (let i = 1; i < ys.length - 1; i++) if (ys[i]! > ys[i - 1]! && ys[i]! >= ys[i + 1]! && ys[i]! > 1e-4) peaks.push(ys[i]!)
    expect(peaks.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]!).toBeLessThan(peaks[i - 1]! * 0.2)
  })

  it('se mueve sin saltos: la altura es continua', () => {
    const ys = samples(spec).map((t) => hopAt(t, spec).y)
    for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i]! - ys[i - 1]!)).toBeLessThan(0.05)
  })

  it('el aplastamiento y la inclinación quedan acotados', () => {
    for (const t of samples(spec)) {
      const pose = hopAt(t, spec)
      expect(pose.squash).toBeGreaterThan(0.85)
      expect(pose.squash).toBeLessThan(1.07)
      expect(Math.abs(pose.tilt)).toBeLessThanOrEqual(spec.tilt + 1e-9)
    }
  })

  it('una altura de cero no mueve la pieza', () => {
    expect(hopAt(0.2, { ...spec, height: 0 })).toEqual({ y: 0, tilt: 0, squash: 1 })
  })
})

describe('waveDelay', () => {
  it('sale antes la pieza más a la derecha y nunca antes de empezar', () => {
    expect(waveDelay(2.6, 2.8, 0.05)).toBeLessThan(waveDelay(-2.6, 2.8, 0.05))
    expect(waveDelay(4, 2.8, 0.05)).toBe(0)
  })
})
