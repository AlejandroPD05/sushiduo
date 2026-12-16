import { Timestamp, type DocumentData } from 'firebase/firestore'

/** Pasa los `Timestamp` de primer y segundo nivel a milisegundos. */
export function plain<T>(data: DocumentData): T {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (value instanceof Timestamp) out[key] = value.toMillis()
    else if (value && typeof value === 'object' && !Array.isArray(value)) out[key] = plain(value as DocumentData)
    else out[key] = value
  }
  return out as T
}
