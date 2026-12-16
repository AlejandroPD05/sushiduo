export const NAME_MAX = 18
export const RESTAURANT_MAX = 48
export const MAX_PIECES = 999

/**
 * Operaciones por lote; deshacer ocupa el doble. Firestore deja que las reglas hagan
 * 20 consultas por transacción, y cada operación gasta dos, o cuatro si deshace.
 * `firestore.rules` repite este tope y el de abajo.
 */
export const MAX_BATCH = 8
export const RECENT_OPS = 80

/** Lo que espera la pantalla antes de dar una escritura por fallida. */
export const WRITE_TIMEOUT_MS = 20_000

export const INVITE_TTL_MS = 48 * 60 * 60 * 1000
/** Si se reabre pasado este tiempo es una corrección, y la comida conserva su fecha. */
export const SAME_MEAL_MS = 3 * 60 * 60 * 1000
/** Sin I, L, O, 0, 1 ni U: se puede dictar en voz alta. */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const INVITE_LENGTH = 8

export const ID_PATTERN = /^[A-Za-z0-9_-]{12,40}$/
