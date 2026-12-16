import { registerSW } from 'virtual:pwa-register'
import { session } from '../data/session'
import { dismiss, notify } from '../ui/toast'

/** Mientras no se sabe si hay un duelo, cuenta como que lo hay. */
function inDuel(): boolean {
  const state = session.get()
  if (state.status === 'loading' || state.status === 'unreachable') return true
  return state.status === 'ready' && state.space.activeCompetitionId !== null
}

/** Registra el service worker. La versión nueva se ofrece; nunca en mitad de un duelo. */
export function registerServiceWorker() {
  const update = registerSW({
    onNeedRefresh() {
      let toast: number | null = null
      const check = () => {
        if (inDuel()) {
          if (toast !== null) dismiss(toast)
          toast = null
        } else toast ??= notify('Hay una versión nueva.', { action: { label: 'Actualizar', run: () => void update(true) }, ms: Infinity })
      }
      check()
      session.subscribe(check)
    },
  })
}
