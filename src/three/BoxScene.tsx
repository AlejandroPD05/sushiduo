import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import type { LabelArt } from '../art/compose'
import { prefs } from '../data/prefs'
import { useStore } from '../lib/store'
import css from './BoxScene.module.css'
import type { ShotName } from './layout'
import type { SushiStage } from './SushiStage'

export type Side = 'up' | 'down' | 'left' | 'right'

export interface BoxHandle {
  eat(towards: Side): void
  putBack(): void
  cheer(): void
}

interface Props {
  shot: ShotName
  label: LabelArt
  className?: string
  ref?: Ref<BoxHandle>
}

/** Dispositivos donde la escena no compensa: se quedan con el fotograma. */
function canRun3D(): boolean {
  const { deviceMemory, connection } = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  if (connection?.saveData || (deviceMemory !== undefined && deviceMemory < 2)) return false
  return typeof WebGL2RenderingContext !== 'undefined'
}

/**
 * La caja. Primero se ve el fotograma renderizado en Cycles; la escena se descarga
 * cuando el navegador está libre y lo releva. Si algo falla, el fotograma se queda.
 */
export function BoxScene({ shot, label, className, ref }: Props) {
  const still = useStore(prefs).scene === 'still'
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<SushiStage | null>(null)
  const latest = useRef({ shot, label })
  const [live, setLive] = useState(false)
  const enabled = !still && canRun3D()

  useLayoutEffect(() => {
    latest.current = { shot, label }
  })

  useImperativeHandle(ref, () => ({
    eat: (towards) => stage.current?.eat(towards),
    putBack: () => stage.current?.putBack(),
    cheer: () => stage.current?.cheer(),
  }))

  useEffect(() => {
    if (!enabled) return
    const box = frame.current!
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let cancelled = false
    let instance: SushiStage | null = null
    let resizer: ResizeObserver | null = null

    const giveUp = () => {
      setLive(false)
      resizer?.disconnect()
      stage.current = null
      instance?.dispose()
      instance = null
    }

    const start = async () => {
      try {
        const [{ SushiStage }] = await Promise.all([import('./SushiStage'), document.fonts.ready])
        if (cancelled) return
        instance = new SushiStage(canvas.current!, { shot: latest.current.shot, reducedMotion, onLost: giveUp })
        await instance.load()
        if (cancelled || !instance) return
        instance.setLabel(latest.current.label)
        instance.goTo(latest.current.shot)
        resizer = new ResizeObserver(() => instance?.resize())
        resizer.observe(box)
        stage.current = instance
        setLive(true)
      } catch (error) {
        console.warn('Escena 3D no disponible; se mantiene la imagen.', error)
        giveUp()
      }
    }
    const idle = window.requestIdleCallback?.(() => void start(), { timeout: 1200 })
    const timer = idle === undefined ? window.setTimeout(() => void start(), 300) : 0

    const lean = (event: PointerEvent) => {
      const { left, top, width, height } = box.getBoundingClientRect()
      instance?.lean(((event.clientX - left) / width - 0.5) * 2, ((event.clientY - top) / height - 0.5) * 2)
    }
    const rest = () => instance?.lean(0, 0)
    const poke = () => latest.current.shot !== 'closed' && instance?.cheer()
    box.addEventListener('pointermove', lean)
    box.addEventListener('pointerleave', rest)
    box.addEventListener('pointercancel', rest)
    box.addEventListener('click', poke)

    return () => {
      cancelled = true
      if (idle !== undefined) window.cancelIdleCallback(idle)
      window.clearTimeout(timer)
      box.removeEventListener('pointermove', lean)
      box.removeEventListener('pointerleave', rest)
      box.removeEventListener('pointercancel', rest)
      box.removeEventListener('click', poke)
      giveUp()
    }
  }, [enabled])

  useEffect(() => stage.current?.goTo(shot), [shot, live])
  useEffect(() => stage.current?.setLabel(label), [label, live])

  return (
    <div ref={frame} className={[css.frame, className].filter(Boolean).join(' ')} data-live={live} aria-hidden>
      <img className={css.still} src={`/stills/${shot}.webp`} width={1200} height={750} alt="" decoding="async" />
      {/* Una instancia por canvas: al perder el contexto WebGL no se puede reutilizar. */}
      {enabled && <canvas ref={canvas} className={css.canvas} />}
    </div>
  )
}
