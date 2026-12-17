import { prefs } from '../data/prefs'

export const MODEL = '/models/sushi.glb'

/** Dispositivos donde la escena no compensa: se quedan con el fotograma. */
export function canRun3D(): boolean {
  if (prefs.get().scene === 'still') return false
  const { deviceMemory, connection } = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  if (connection?.saveData || (deviceMemory !== undefined && deviceMemory < 2)) return false
  return typeof WebGL2RenderingContext !== 'undefined'
}

let bytes: Promise<ArrayBuffer> | null = null

/** El modelo se pide una sola vez por carga de página, lo use quien lo use. */
export function modelBytes(): Promise<ArrayBuffer> {
  bytes ??= fetch(MODEL).then((response) => {
    if (!response.ok) throw new Error(`Modelo: HTTP ${response.status}`)
    return response.arrayBuffer()
  })
  // Un fallo no se queda guardado: el siguiente intento vuelve a pedirlo.
  bytes.catch(() => (bytes = null))
  return bytes
}

/** Adelanta el código de la escena y el modelo mientras se comprueba la sesión. */
export function preloadScene() {
  if (!canRun3D()) return
  void import('./SushiStage').catch(() => {})
  modelBytes().catch(() => {})
}
