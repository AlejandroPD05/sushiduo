import { useEffect, useState, type RefObject } from 'react'
import { useStore } from './store'
import { prefs } from '../data/prefs'

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Mantiene la pantalla encendida durante la comida. El sistema lo suelta al ocultar la app. */
export function useWakeLock(active: boolean) {
  const { awake } = useStore(prefs)
  useEffect(() => {
    if (!active || !awake || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let done = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (done) void next.release()
        else lock = next
      } catch {
        // Batería baja o permiso denegado: la pantalla se apagará como siempre.
      }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [active, awake])
}

/** Lenis solo con ratón o trackpad: en el móvil el desplazamiento nativo es mejor. */
export function useSmoothScroll(wrapper: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const element = wrapper.current
    if (!enabled || !element || reducedMotion() || !window.matchMedia('(pointer: fine)').matches) return
    // `naiveDimensions`: el contenido cambia con cada sección y el límite se lee al momento.
    let stop = () => {}
    let cancelled = false
    void import('lenis').then(({ default: Lenis }) => {
      if (cancelled) return
      const lenis = new Lenis({ wrapper: element, content: element.firstElementChild as HTMLElement, autoRaf: true, lerp: 0.14, naiveDimensions: true })
      stop = () => lenis.destroy()
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [wrapper, enabled])
}

let arrived = false
/**
 * Al pasar de una pantalla a otra sin cambiar de dirección, el foco se queda en
 * ninguna parte. Esto lo lleva a la nueva, salvo en la primera, que no lo necesita.
 */
export function useArrival(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (arrived && document.activeElement === document.body) target.current?.focus({ preventScroll: true })
    arrived = true
  }, [target])
}

export function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(timer)
  }, [everyMs])
  return now
}
