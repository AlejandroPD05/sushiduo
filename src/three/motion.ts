/**
 * Movimiento con peso para las piezas: un salto balístico con la misma gravedad
 * para todas, rebotes que pierden energía y un aplastamiento al tocar la bandeja.
 * Funciones puras del tiempo: el mismo instante da siempre la misma pose.
 */

export interface HopSpec {
  /** Altura máxima del primer salto, en unidades de la escena. */
  height: number
  /** Inclinación máxima en el aire, en radianes. */
  tilt: number
  /** Dirección de la inclinación: hacia dónde cabecea la pieza. */
  heading: number
}

/** Gravedad de la escena. Una pieza mide ~1 unidad: es un poco de cámara lenta, a propósito. */
export const GRAVITY = 34
/** Fracción de la velocidad que conserva cada rebote. */
const RESTITUTION = 0.32
const BOUNCES = 2
/** Muelle del aplastamiento: frecuencia (rad/s) y amortiguación por segundo. */
const SQUASH_W = 38
const SQUASH_DECAY = 9

export interface HopPose {
  y: number
  /** Inclinación alrededor del eje horizontal perpendicular a `heading`. */
  tilt: number
  /** Escala vertical: <1 aplastada, >1 estirada. La horizontal la compensa. */
  squash: number
}

const REST: HopPose = { y: 0, tilt: 0, squash: 1 }

/** Duración total de un salto con sus rebotes y el asentamiento. */
export function hopDuration(spec: HopSpec): number {
  return flights(spec).reduce((sum, flight) => sum + flight, 0) + settleTime
}

const settleTime = 0.34

function flights({ height }: HopSpec): number[] {
  let v = Math.sqrt(2 * GRAVITY * Math.max(height, 0))
  const out: number[] = []
  for (let i = 0; i <= BOUNCES; i++) {
    out.push((2 * v) / GRAVITY)
    v *= RESTITUTION
  }
  return out
}

/** Pose de la pieza `t` segundos después de despegar. Antes de 0 y al terminar, en reposo. */
export function hopAt(t: number, spec: HopSpec): HopPose {
  if (t <= 0 || spec.height <= 0) return REST
  const times = flights(spec)
  let v = Math.sqrt(2 * GRAVITY * spec.height)
  let start = 0
  let landing = 0
  let landedAt = 0
  for (const [index, flight] of times.entries()) {
    if (t < start + flight) {
      const local = t - start
      const y = v * local - 0.5 * GRAVITY * local * local
      // Cabecea hacia delante al subir y se endereza al caer; los rebotes, menos.
      const tilt = spec.tilt * Math.sin((Math.PI * local) / flight) * RESTITUTION ** index
      // Se estira un poco con la velocidad, nunca más de un 6 %.
      const speed = Math.abs(v - GRAVITY * local) / Math.sqrt(2 * GRAVITY * spec.height)
      const stretch = 1 + 0.06 * speed * (index === 0 ? 1 : RESTITUTION)
      const after = index === 0 ? 1 : squashAfter(t - start, v)
      return { y, tilt, squash: stretch * after }
    }
    landing = v
    landedAt = start + flight
    start += flight
    v *= RESTITUTION
  }
  const since = t - landedAt
  if (since > settleTime) return REST
  return { y: 0, tilt: 0, squash: squashAfter(since, landing) }
}

/** Oscilación amortiguada tras un impacto con velocidad `speed`. */
function squashAfter(since: number, speed: number): number {
  const amount = Math.min(0.14, speed * 0.022)
  return 1 - amount * Math.exp(-SQUASH_DECAY * since) * Math.cos(SQUASH_W * since)
}

/** Ola de despegues de derecha a izquierda: la funda descubre primero las piezas de ese lado. */
export function waveDelay(x: number, from: number, step: number): number {
  return Math.max(0, (from - x) * step)
}
