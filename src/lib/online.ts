import { createStore } from './store'

/** `navigator.onLine` solo es fiable cuando dice que no hay red. */
export const online = createStore(navigator.onLine)
window.addEventListener('online', () => online.set(true))
window.addEventListener('offline', () => online.set(false))
