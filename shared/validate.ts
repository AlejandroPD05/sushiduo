import { nextBatch } from './counter'
import { AVATARS, type AvatarId, type OpInput, type Seat } from './types'
import { ID_PATTERN, INVITE_ALPHABET, INVITE_LENGTH, MAX_BATCH, NAME_MAX, RESTAURANT_MAX } from './limits'

/** Quita caracteres de control y de dirección de texto, y colapsa espacios. */
function cleanText(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400) return null
  return value
    .normalize('NFC')
    .replace(/[\p{Cc}\u200B\u200C\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu, ' ')
    // El U+200D solo vale entre dos emojis, que es como se forman los compuestos.
    .replace(/(?<![\p{Extended_Pictographic}\uFE0F\p{Emoji_Modifier}])\u200D|\u200D(?!\p{Extended_Pictographic})/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const length = (text: string) => [...text].length

export function parseName(value: unknown): string | null {
  const text = cleanText(value)
  return text && length(text) <= NAME_MAX ? text : null
}

/** `null` es «sin restaurante»; `undefined` es «no válido». */
export function parseRestaurant(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null
  const text = cleanText(value)
  if (text === null || length(text) > RESTAURANT_MAX) return undefined
  return text || null
}

export function parseAvatar(value: unknown): AvatarId | null {
  return AVATARS.includes(value as AvatarId) ? (value as AvatarId) : null
}

export function parseId(value: unknown): string | null {
  return typeof value === 'string' && ID_PATTERN.test(value) ? value : null
}

/** Acepta el código en minúsculas, con espacios o guiones, o dentro del enlace. */
export function parseInviteCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  const tail = value.trim().split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? ''
  const code = tail.toUpperCase().replace(/[\s-]/g, '')
  if (code.length !== INVITE_LENGTH) return null
  return [...code].every((char) => INVITE_ALPHABET.includes(char)) ? code : null
}

const isSeat = (value: unknown): value is Seat => value === 'a' || value === 'b'

export function parseOps(value: unknown): OpInput[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BATCH) return null
  const ops: OpInput[] = []
  const ids = new Set<string>()
  for (const raw of value as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') return null
    const id = parseId(raw.id)
    const clientAt = raw.clientAt
    if (!id || ids.has(id)) return null
    if (typeof clientAt !== 'number' || !Number.isFinite(clientAt) || clientAt < 0 || clientAt > 8.64e15) return null
    ids.add(id)
    if (raw.type === 'undo') {
      const targetId = parseId(raw.targetId)
      if (!targetId || targetId === id) return null
      ops.push({ id, type: 'undo', targetId, clientAt })
    } else if ((raw.type === 'inc' || raw.type === 'dec') && isSeat(raw.seat)) {
      ops.push({ id, type: raw.type, seat: raw.seat, clientAt })
    } else {
      return null
    }
  }
  return nextBatch(ops).length === ops.length ? ops : null
}
