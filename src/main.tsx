import '@fontsource/dela-gothic-one/latin-400.css'
import '@fontsource/dela-gothic-one/latin-ext-400.css'
import '@fontsource/zen-maru-gothic/latin-500.css'
import '@fontsource/zen-maru-gothic/latin-700.css'
import '@fontsource/zen-maru-gothic/latin-900.css'
import '@fontsource/zen-maru-gothic/latin-ext-500.css'
import '@fontsource/zen-maru-gothic/latin-ext-700.css'
import '@fontsource/zen-maru-gothic/latin-ext-900.css'
import './styles/tokens.css'
import './styles/base.css'
import './data/prefs'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { listenForInstall } from './lib/install'
import { registerServiceWorker } from './lib/sw'

listenForInstall()

// Tras publicar una versión, los fragmentos de la anterior dejan de existir: se recarga una vez.
window.addEventListener('vite:preloadError', () => {
  const KEY = 'sushiduo:reloaded'
  if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return
  // Si lo que falla es la red, recargar dejaría sin la app: solo con el servidor al otro lado.
  void fetch('/', { method: 'HEAD', cache: 'no-store' }).then(({ ok }) => {
    if (!ok) return
    sessionStorage.setItem(KEY, String(Date.now()))
    location.reload()
  }, () => {})
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
registerServiceWorker()
