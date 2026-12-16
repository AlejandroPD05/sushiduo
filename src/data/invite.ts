import { INVITE_TTL_MS } from '../../shared/limits'
import { parseInviteCode } from '../../shared/validate'
import { createStore } from '../lib/store'

const KEY = 'sushiduo:invite'

const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/** Código del enlace con el que se abrió la app. Sobrevive al registro y a una recarga. */
export const pendingInvite = createStore<string | null>(read())

export function setPendingInvite(raw: string | null) {
  const code = raw === null ? null : parseInviteCode(raw)
  pendingInvite.set(code)
  try {
    if (code) localStorage.setItem(KEY, code)
    else localStorage.removeItem(KEY)
  } catch {
    // Sin almacenamiento, el código dura hasta recargar.
  }
}

/** Código con el que se está entrando: el espacio puede llegar antes que la respuesta. */
export const accepting = { code: null as string | null }

export const inviteExpiry = (invite: { createdAt: number }) => invite.createdAt + INVITE_TTL_MS
export const inviteUrl = (code: string) => `${location.origin}/unirse/${code}`
export const spaced = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`
