const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
const SHORT = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' })
const ONE_DECIMAL = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const INTEGER = new Intl.NumberFormat('es-ES')

export const formatDay = (ms: number) => DAY.format(ms)
export const formatShort = (ms: number) => SHORT.format(ms).replace('.', '')
export const formatTime = (ms: number) => TIME.format(ms)
export const formatAverage = (value: number) => ONE_DECIMAL.format(value)
export const formatCount = (value: number) => INTEGER.format(value)
export const pieces = (n: number) => `${formatCount(n)} ${n === 1 ? 'pieza' : 'piezas'}`

export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`
}
