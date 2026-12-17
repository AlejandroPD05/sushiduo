import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import type { Competition } from '../../shared/types'
import { FAROL, PINO } from '../art/palette'
import { useCouple } from '../data/context'
import { justClosed } from '../data/duel'
import { mealLabel, seatNames } from '../data/mealLabel'
import { pieces } from '../lib/format'
import { BoxScene } from '../three/BoxScene'
import { Button } from '../ui/controls'
import css from './Duel.module.css'

gsap.registerPlugin(useGSAP)

const SPARKS = 18

/** La caja se cierra y queda impresa la etiqueta de esta comida. */
export function Result({ id, competition }: { id: string; competition: Competition }) {
  const couple = useCouple()
  const { me, bySeat } = couple
  const { winner, diff } = competition.result!
  const root = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [, navigate] = useLocation()
  const [closed, setClosed] = useState(false)
  const label = useMemo(
    () => mealLabel({ ...competition, id, finishedAt: competition.finishedAt! }, seatNames(couple)),
    [competition, couple, id],
  )

  useEffect(() => {
    heading.current?.focus()
    const timer = window.setTimeout(() => setClosed(true), 500)
    return () => window.clearTimeout(timer)
  }, [])

  useGSAP(
    () => {
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-rise]', { y: 26, duration: 0.7, stagger: 0.07, ease: 'expo.out' })
        if (winner === 'tie') return
        // Se enciende la caja: salen cerillas en abanico cuando termina de cerrarse.
        gsap.utils.toArray<HTMLElement>('[data-spark]').forEach((spark, i) => {
          const angle = (-165 + (150 / (SPARKS - 1)) * i) * (Math.PI / 180)
          const reach = gsap.utils.random(170, 330)
          gsap
            .timeline({ delay: 1.55 + (i % 4) * 0.05 })
            .set(spark, { opacity: 1, rotation: (angle * 180) / Math.PI + 90 })
            .to(spark, { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, duration: 0.75, ease: 'power3.out' })
            .to(spark, { y: '+=420', rotation: `+=${gsap.utils.random(-220, 220)}`, duration: 1.1, ease: 'power2.in' }, '-=0.12')
            .to(spark, { opacity: 0, duration: 0.2 }, '-=0.2')
        })
      })
    },
    { scope: root },
  )

  const title = winner === 'tie' ? 'Empate' : winner === me.seat ? '¡Has ganado!' : `Gana ${bySeat[winner]!.name}`
  const note =
    winner === 'tie' ? 'Ninguno cede. Habrá que repetir.' : winner === me.seat ? `Por ${pieces(diff)}. Que conste.` : `Por ${pieces(diff)}. Pide la revancha.`

  return (
    <div ref={root} className={css.result} data-winner={winner}>
      <BoxScene shot={closed ? 'closed' : 'open'} label={label} />
      <div className={css.sparks} aria-hidden>
        {winner !== 'tie' &&
          Array.from({ length: SPARKS }, (_, i) => (
            <i key={i} data-spark style={{ '--tip': i % 2 ? FAROL : PINO } as React.CSSProperties} />
          ))}
      </div>
      <div className={css.resultPanel}>
        <h1 ref={heading} tabIndex={-1} data-rise style={{ outline: 'none' }}>
          {title}
        </h1>
        <p className={css.final} data-rise role="img" aria-label={`${bySeat.a!.name} ${competition.counts.a}, ${bySeat.b!.name} ${competition.counts.b}`}>
          <span>{competition.counts.a}</span>
          <i />
          <span>{competition.counts.b}</span>
        </p>
        <p data-rise>{note}</p>
        <div className={css.resultActions} data-rise>
          <Button
            look="ink"
            wide
            onClick={() => {
              justClosed.set(null)
              navigate(`/recuerdos/${id}`)
            }}
          >
            Ver el recuerdo
          </Button>
          <Button look="text" onClick={() => justClosed.set(null)}>
            Volver al inicio
          </Button>
        </div>
      </div>
    </div>
  )
}
