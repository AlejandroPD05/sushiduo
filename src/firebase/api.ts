import type { Api } from '../../shared/api'
import { AppError, type AppErrorCode } from '../../shared/errors'
import { WRITE_TIMEOUT_MS } from '../../shared/limits'
import { appCheckReady, getBackend } from './app'
import { createWrites, type Writes } from './writes'

/** `network` agrupa todo lo que merece un reintento: sin red, tiempo agotado, servicio caído. */
export type ApiErrorCode = AppErrorCode | 'network' | 'quota' | 'denied'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  constructor(code: ApiErrorCode, cause: unknown) {
    super(code, { cause })
    this.code = code
  }
}

const FIRESTORE_CODES: Record<string, ApiErrorCode> = {
  unauthenticated: 'signed-out',
  'resource-exhausted': 'quota',
  'permission-denied': 'denied',
}

const toApiError = (error: unknown) =>
  new ApiError(error instanceof AppError ? error.code : (FIRESTORE_CODES[(error as { code?: string }).code ?? ''] ?? 'network'), error)

let writes: Writes | null = null

export async function call<K extends keyof Api>(name: K, input: Api[K][0]): Promise<Api[K][1]> {
  let timer = 0
  try {
    const { auth, db } = getBackend()
    writes ??= createWrites(db, () => auth.currentUser?.uid ?? null)
    await appCheckReady
    // Si vence con el envío ya en camino aún puede guardarse: por eso todas se pueden repetir.
    const late = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('timeout')), WRITE_TIMEOUT_MS)
    })
    return await Promise.race([writes[name](input), late])
  } catch (error) {
    throw toApiError(error)
  } finally {
    window.clearTimeout(timer)
  }
}

const MESSAGES: Record<ApiErrorCode, string> = {
  'signed-out': 'Tu sesión ha caducado. Vuelve a entrar.',
  'invalid-input': 'Hay un dato que no es válido. Revísalo y prueba otra vez.',
  'no-space': 'Tu cuenta todavía no tiene un espacio.',
  'already-in-space': 'Ya compartes un espacio con otra persona. Para unirte a este, usa otra cuenta.',
  'invite-invalid': 'Ese código no existe, ya se usó o ha caducado. Pide uno nuevo.',
  'invite-own': 'Este es el código de tu propio espacio. Tiene que usarlo la otra persona.',
  'space-full': 'Este espacio ya está completo: sois dos.',
  'partner-missing': 'Falta la otra persona. Comparte el código para que se una.',
  'already-active': 'Ya tenéis un duelo en marcha. Terminadlo antes de abrir otro.',
  'not-found': 'Este duelo ya no existe.',
  'counts-changed': 'El marcador ha cambiado mientras confirmabas. Míralo otra vez.',
  'not-reopenable': 'Solo se puede reabrir el último duelo terminado.',
  quota: 'Hoy se ha agotado el cupo gratuito de Firebase. Se renueva cada día; lo que cuentes se guarda en este teléfono.',
  denied: 'El servidor no ha aceptado el cambio. Recarga la app y vuelve a probar.',
  network: 'No hay conexión con el servidor. Comprueba la red y vuelve a probar.',
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? MESSAGES[error.code] : 'Algo ha fallado. Vuelve a probar.'
}
