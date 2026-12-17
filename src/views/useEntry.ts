import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { BRAND } from '../art/compose'
import { SLEEVE } from '../lib/eases'
import { introDone, introPending, setNight } from '../lib/night'
import { FRAME_RATIO } from '../three/layout'
import { canRun3D } from '../three/preload'
import type { Rect, SushiStage } from '../three/SushiStage'

gsap.registerPlugin(SplitText)

export interface EntryParts {
  root: RefObject<HTMLDivElement | null>
  veil: RefObject<HTMLDivElement | null>
  canvas: RefObject<HTMLCanvasElement | null>
  slot: RefObject<HTMLDivElement | null>
  still: RefObject<HTMLImageElement | null>
  wordmark: RefObject<HTMLParagraphElement | null>
  title: RefObject<HTMLHeadingElement | null>
  lead: RefObject<HTMLParagraphElement | null>
  form: RefObject<HTMLFormElement | null>
}

/**
 * Mientras se prepara la escena, la pantalla está quieta y casi negra: el trabajo pesado
 * (compilar sombreadores, subir texturas) no se nota si no hay nada moviéndose. Si tarda
 * más que esto, la entrada empieza con el fotograma de Cycles y la escena lo releva al final.
 */
const PATIENCE_MS = 1100
/** Lo que ya está hecho en la caja cuando empieza cada pista del texto (segundos desde que arranca la caja). */
const BEAT = { title: 1.2, emphasis: 1.55, lead: 2.0, form: 1.95 }

const wait = (ms: number) => new Promise<'late'>((resolve) => window.setTimeout(() => resolve('late'), ms))

/**
 * La entrada de la portada. La primera visita de la sesión ve la secuencia completa
 * (unos 2,8 s); después, con movimiento reducido o si algo falla, la portada aparece
 * ya montada. El formulario funciona desde el primer instante: tocar, teclear o
 * enfocar cualquier cosa termina la secuencia.
 */
export function useEntry(refs: EntryParts) {
  // Las referencias no cambian entre renders: basta con el primer objeto.
  const [parts] = useState(refs)
  const [intro] = useState(introPending)
  const [enabled] = useState(canRun3D)
  const [playing, setPlaying] = useState(intro)
  const [live, setLive] = useState(false)
  const skip = useRef<() => void>(() => {})

  // Antes de pintar: noche, y lo que va a aparecer, escondido.
  useLayoutEffect(() => {
    setNight(true)
    if (intro) {
      const { veil, wordmark, title, lead, form, still } = current(parts)
      gsap.set(veil, { autoAlpha: 1 })
      gsap.set(wordmark, { clipPath: 'inset(0% 100% 0% 0%)' })
      gsap.set([title, lead, still], { autoAlpha: 0 })
      gsap.set(form.children, { autoAlpha: 0 })
    }
    return () => setNight(false)
  }, [intro, parts])

  useEffect(() => {
    const { root, veil, canvas, slot, still, wordmark, title, lead, form } = current(parts)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const context = gsap.context(() => {}, root)
    let stage: SushiStage | null = null
    let cancelled = false
    let master: gsap.core.Timeline | null = null
    let splits: SplitText[] = []
    let running = intro
    let timer = 0
    // Si la entrada empezó sin la escena, el resto de su preparación espera a que termine.
    let late = false
    let settle = () => {}
    const settled = new Promise<void>((resolve) => (settle = resolve))
    const quiet = () => (late && running ? settled : undefined)

    const slotRect = (): Rect => {
      const s = slot.getBoundingClientRect()
      const c = canvas?.getBoundingClientRect() ?? { left: 0, top: 0 }
      return { x: s.left - c.left, y: s.top - c.top, w: s.width, h: s.height }
    }
    /** La caja aparece en el centro de la pantalla, grande, y luego viaja a su sitio. */
    const heroRect = (): Rect => {
      const width = canvas?.clientWidth || innerWidth
      // El lienzo mide lo que la pantalla con la barra del navegador oculta; se centra en lo que se ve.
      const height = window.visualViewport?.height ?? innerHeight
      const wide = width >= 900
      // Móvil apaisado: el titular ocupa la izquierda y el hueco de la caja queda bajo el pliegue.
      // La caja se presenta en la mitad derecha, que el formulario aún no ocupa.
      if (height < 500 && width > height) {
        const w = Math.min(width * 0.44, height * FRAME_RATIO * 0.78)
        return { x: width * 0.74 - w / 2, y: (height - w / FRAME_RATIO) / 2, w, h: w / FRAME_RATIO }
      }
      const w = Math.min(width * (wide ? 0.6 : 0.94), height * FRAME_RATIO * (wide ? 0.82 : 0.62))
      const h = w / FRAME_RATIO
      return { x: (width - w) / 2, y: (height - h) / 2 + (wide ? 0 : height * 0.04), w, h }
    }

    const ready: Promise<SushiStage | null> = !enabled || !canvas
      ? Promise.resolve(null)
      : new Promise((resolve) => {
          // En diferido: el primer montaje de StrictMode se desmonta antes de crear nada.
          timer = window.setTimeout(async () => {
            let instance: SushiStage | null = null
            try {
              const [{ SushiStage }] = await Promise.all([import('../three/SushiStage'), document.fonts.ready])
              await quiet()
              if (cancelled) return resolve(null)
              instance = new SushiStage(canvas, { shot: 'entry', night: true, reducedMotion, onLost: () => giveUp() })
              await instance.load(BRAND)
              await quiet()
              if (cancelled) {
                instance.dispose()
                return resolve(null)
              }
              instance.measure()
              stage = instance
              resolve(instance)
            } catch (error) {
              console.warn('Escena 3D no disponible; se mantiene la imagen.', error)
              instance?.dispose()
              resolve(null)
            }
          }, 0)
        })

    function giveUp() {
      setLive(false)
      stage?.dispose()
      stage = null
    }

    /** La escena releva al fotograma: los dos muestran el mismo plano en el mismo sitio. */
    const goLive = (instance: SushiStage, rect = slotRect()) => {
      if (cancelled || stage !== instance) return
      instance.finishIntro(rect)
      setLive(true)
    }

    const revert = () => {
      for (const split of splits) split.revert()
      splits = []
    }

    /** Estado final, sin animación. Sirve para saltar, para terminar y para quien llega con la entrada vista. */
    const finish = () => {
      if (!running) return
      running = false
      settle()
      master?.kill()
      revert()
      gsap.set([veil], { autoAlpha: 0 })
      gsap.set([wordmark, title, lead, still, ...form.children], { clearProps: 'all' })
      introDone()
      if (stage) goLive(stage)
      setPlaying(false)
      // Si el foco estaba en «Saltar», que no se pierda al desaparecer el botón (sin abrir el teclado).
      if (document.activeElement instanceof HTMLElement && document.activeElement.dataset.skip !== undefined) {
        root.querySelector('main')?.focus({ preventScroll: true })
      }
    }
    skip.current = finish

    /** El titular sale de su funda palabra a palabra, como el cajón; el texto sube de su línea. */
    const buildType = (timeline: gsap.core.Timeline) => {
      gsap.set(title, { autoAlpha: 1 })
      gsap.set(lead, { autoAlpha: 1 })
      const head = SplitText.create(title, { type: 'words', mask: 'words' })
      const body = SplitText.create(lead, { type: 'words', mask: 'words' })
      splits = [head, body]
      // La máscara recorta con overflow: un poco de margen para que el desenfoque y los rasgos no choquen con el borde.
      // El frente del barrido es un degradado, no un corte: la palabra se destapa como bajo una luz que pasa.
      for (const mask of head.masks as HTMLElement[]) {
        Object.assign(mask.style, { padding: '0.14em 0.18em', margin: '-0.14em -0.18em' })
        mask.style.setProperty('--wipe', '0%')
        mask.style.maskImage = mask.style.webkitMaskImage = 'linear-gradient(90deg, #000 calc(var(--wipe) - 40%), transparent var(--wipe))'
      }
      const words = head.words as HTMLElement[]
      const blur = !reducedMotion && (navigator.hardwareConcurrency ?? 4) > 4
      words.forEach((word, index) => {
        const at = BEAT.title + index * 0.065
        const mask = head.masks[index] as HTMLElement
        timeline
          .fromTo(mask, { '--wipe': '0%' }, { '--wipe': '140%', duration: 0.6, ease: SLEEVE }, at)
          .fromTo(word, { xPercent: -16 }, { xPercent: 0, duration: 0.8, ease: 'expo.out' }, at)
          .fromTo(word, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: 'none' }, at)
        if (blur) timeline.fromTo(word, { filter: 'blur(8px)' }, { filter: 'blur(0px)', duration: 0.6, ease: 'power2.out' }, at)
      })
      // «duelo» llega con un pequeño golpe, a la vez que el cajón hace tope.
      const duel = words.find((word) => /^duelo/i.test(word.textContent ?? ''))
      if (duel) timeline.fromTo(duel, { scale: 1.08, transformOrigin: '0% 70%' }, { scale: 1, duration: 0.6, ease: 'power3.out' }, BEAT.emphasis)
      timeline.fromTo(body.words, { yPercent: 105 }, { yPercent: 0, duration: 0.55, ease: 'power3.out', stagger: { amount: 0.35 } }, BEAT.lead)
      // El formulario continúa el movimiento del cajón: de izquierda a derecha.
      timeline.fromTo(form.children, { x: -18, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.6, ease: 'expo.out', stagger: 0.05 }, BEAT.form)
    }

    const start = async () => {
      introDone()
      const [result] = await Promise.all([Promise.race([ready, wait(PATIENCE_MS)]), document.fonts.ready])
      if (cancelled || !running) return
      const instance = result === 'late' ? null : result
      late = !instance
      context.add(() => {
        master = gsap.timeline({ onComplete: finish })
        // Atmósfera: casi negro → noche, y el logotipo entra a registro como una etiqueta impresa.
        master
          .to(veil, { autoAlpha: 0, duration: 1.5, ease: 'sine.inOut' }, 0.05)
          .to(wordmark, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.55, ease: 'power3.inOut' }, 0.15)
          .fromTo(wordmark, { textShadow: '3px 0 #ff7a59, -3px 0 #ffb340' }, { textShadow: '0px 0 rgba(255,122,89,0), 0px 0 rgba(255,179,64,0)', duration: 0.6, ease: 'expo.out' }, 0.3)
        if (instance) {
          instance.prepareIntro(heroRect())
          setLive(true)
          instance.buildIntro(master, 0, slotRect())
        } else {
          // Sin escena (todavía): el fotograma de Cycles sale de la penumbra en su sitio.
          master.fromTo(still, { autoAlpha: 0, scale: 0.94, filter: 'blur(10px) brightness(0.4)' }, { autoAlpha: 1, scale: 1, filter: 'blur(0px) brightness(1)', duration: 1.3, ease: 'power3.out' }, 0.2)
        }
        buildType(master)
        master.to({}, { duration: 0.01 }, 2.8)
      })
      // Solo en desarrollo: permite congelar la entrada en cualquier instante para revisarla fotograma a fotograma.
      if (import.meta.env.DEV) {
        const at = (time: number) => {
          master?.pause().seek(time, false)
          stage?.redraw()
        }
        Object.assign(window, { __entry: { master, at, stage: () => stage, slot: slotRect } })
        if (localStorage.getItem('sushiduo:hold')) at(0)
      }
    }

    if (intro) {
      void start()
      // Si la escena llega cuando la entrada ya terminó (o se saltó), releva al fotograma.
      void ready.then((instance) => instance && !running && goLive(instance))
    }
    else void ready.then((instance) => instance && goLive(instance))

    // Cualquier gesto acelera o termina la entrada: nunca hace esperar.
    const hurry = () => {
      if (!running) return
      if (master) gsap.to(master, { timeScale: 6, duration: 0.2, overwrite: true })
      else finish()
    }
    const listen: [string, EventListener][] = [
      ['pointerdown', hurry],
      ['wheel', hurry],
      ['touchstart', hurry],
      ['keydown', finish],
      ['focusin', finish],
    ]
    for (const [type, handler] of listen) window.addEventListener(type, handler, { passive: true, capture: true })

    // Después de la entrada: inclinación hacia el puntero, piezas que se levantan y saltan.
    const toCanvas = (event: PointerEvent) => {
      const c = canvas!.getBoundingClientRect()
      return [event.clientX - c.left, event.clientY - c.top] as const
    }
    const fine = window.matchMedia('(pointer: fine)')
    const lean = (event: PointerEvent) => {
      if (fine.matches) stage?.lean((event.clientX / innerWidth - 0.5) * 2, (event.clientY / innerHeight - 0.5) * 2)
    }
    const hover = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') slot.style.cursor = stage?.hover(...toCanvas(event)) ? 'pointer' : ''
    }
    const leave = () => {
      stage?.hover(null)
      slot.style.cursor = ''
    }
    const tap = (event: PointerEvent) => {
      if (!running) stage?.tap(...toCanvas(event))
    }
    window.addEventListener('pointermove', lean, { passive: true })
    slot.addEventListener('pointermove', hover)
    slot.addEventListener('pointerleave', leave)
    slot.addEventListener('pointerup', tap)

    // El lienzo es fijo y la página se desplaza: el encuadre sigue a su hueco.
    let queued = 0
    const follow = () => {
      if (queued) return
      queued = requestAnimationFrame(() => {
        queued = 0
        if (!running) stage?.setFrame(slotRect())
      })
    }
    let size = ''
    const resizer = new ResizeObserver(() => {
      const next = `${innerWidth}x${canvas?.clientWidth}x${canvas?.clientHeight}x${slot.clientWidth}x${slot.clientHeight}`
      if (next === size) return follow()
      // La primera medida no cuenta como cambio.
      if (size && running && master) finish()
      size = next
      stage?.resize()
      follow()
    })
    resizer.observe(root)
    resizer.observe(slot)
    if (canvas) resizer.observe(canvas)
    // Desplazarse durante la entrada la termina: la caja no puede aterrizar en un hueco que se ha movido.
    const scrolled = () => (running && master ? finish() : follow())
    window.addEventListener('scroll', scrolled, { passive: true })

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      cancelAnimationFrame(queued)
      for (const [type, handler] of listen) window.removeEventListener(type, handler, { capture: true })
      window.removeEventListener('pointermove', lean)
      window.removeEventListener('scroll', scrolled)
      slot.removeEventListener('pointermove', hover)
      slot.removeEventListener('pointerleave', leave)
      slot.removeEventListener('pointerup', tap)
      resizer.disconnect()
      revert()
      context.revert()
      stage?.dispose()
      stage = null
    }
  }, [intro, enabled, parts])

  return { enabled, live, playing, skip: () => skip.current() }
}

function current(parts: EntryParts) {
  return {
    root: parts.root.current!,
    veil: parts.veil.current!,
    canvas: parts.canvas.current,
    slot: parts.slot.current!,
    still: parts.still.current!,
    wordmark: parts.wordmark.current!,
    title: parts.title.current!,
    lead: parts.lead.current!,
    form: parts.form.current!,
  }
}
