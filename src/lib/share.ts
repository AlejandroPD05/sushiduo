import { notify } from '../ui/toast'

export async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(done)
  } catch {
    notify('No se ha podido copiar. Mantén pulsado el código para seleccionarlo.')
  }
}

/** Menú de compartir del sistema; donde no existe, copia el enlace. */
export async function share(data: { title: string; text: string; url: string }) {
  if (!navigator.share) return copy(data.url, 'Enlace copiado.')
  try {
    await navigator.share(data)
  } catch (error) {
    if ((error as DOMException).name !== 'AbortError') await copy(data.url, 'Enlace copiado.')
  }
}
