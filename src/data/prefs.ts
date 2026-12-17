import { createStore } from '../lib/store'
import { ARROZ, NOCHE } from '../art/palette'

/** Preferencias de este teléfono. No viajan al servidor: cada uno tiene las suyas. */
export interface Prefs {
  theme: 'auto' | 'light' | 'dark'
  scene: 'auto' | 'still'
  sound: boolean
  haptics: boolean
  awake: boolean
}

const KEY = 'sushiduo:prefs'
const DEFAULTS: Prefs = { theme: 'auto', scene: 'auto', sound: false, haptics: true, awake: true }

function load(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) }
  } catch {
    return DEFAULTS
  }
}

export const prefs = createStore<Prefs>(load())

const dark = window.matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  const { theme } = prefs.get()
  const resolved = theme === 'auto' ? (dark.matches ? 'dark' : 'light') : theme
  document.documentElement.dataset.theme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' || document.documentElement.hasAttribute('data-night') ? NOCHE : ARROZ)
}
dark.addEventListener('change', applyTheme)
applyTheme()

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs.set((current) => ({ ...current, [key]: value }))
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs.get()))
  } catch {
    // Sin almacenamiento la preferencia dura lo que dure la sesión.
  }
  applyTheme()
}
