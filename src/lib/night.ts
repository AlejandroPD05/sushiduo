/**
 * La portada vive de noche, sea cual sea el tema del teléfono. `public/boot.js`
 * lo decide antes de pintar; esto lo mantiene al día desde React.
 */
import { ARROZ, NOCHE } from '../art/palette'

const ACCOUNT = 'sushiduo:cuenta'
const SEEN = 'sushiduo:entrada'
const root = document.documentElement

/** ¿Hubo una sesión abierta en este teléfono? Solo es una pista para el primer fotograma. */
export function rememberAccount(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(ACCOUNT, '1')
    else localStorage.removeItem(ACCOUNT)
  } catch {
    // Sin almacenamiento, cada visita empieza de noche: tampoco pasa nada.
  }
}

export const isNight = () => root.hasAttribute('data-night')

export function setNight(on: boolean) {
  root.toggleAttribute('data-night', on)
  const dark = on || root.dataset.theme === 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? NOCHE : ARROZ)
}

/**
 * Hay sesión abierta: la noche y la entrada eran solo para la portada. Pasa con quien ya
 * tenía cuenta antes de que existiera la pista de `rememberAccount`.
 */
export function leaveNight() {
  root.removeAttribute('data-intro')
  root.style.removeProperty('background-color')
  setNight(false)
}

/** La entrada larga se ve una vez por sesión; después la portada aparece ya montada. */
export function introPending(): boolean {
  return root.hasAttribute('data-intro')
}

export function introDone() {
  root.removeAttribute('data-intro')
  root.style.removeProperty('background-color')
  try {
    sessionStorage.setItem(SEEN, '1')
  } catch {
    // Se repetiría en la próxima carga de esta pestaña, nada más.
  }
}
