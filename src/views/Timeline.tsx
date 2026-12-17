import { useEffect, useMemo, useRef, useState } from 'react'
import { SEATS, type Counts, type Seat } from '../../shared/types'
import app from '../app.module.css'
import { SEAT_INK } from '../art/compose'
import { PAPEL, PINO } from '../art/palette'
import { useCouple } from '../data/context'
import { useOps } from '../data/history'
import { buildTimeline, type Step } from '../data/timeline'
import { formatTime } from '../lib/format'
import css from './Pages.module.css'

const H = 220
const PAD = { top: 12, right: 10, bottom: 26, left: 30 }

interface Props {
  competitionId: string
  startedAt: number
  finishedAt: number
  counts: Counts
  names: Record<Seat, string>
}

export function Timeline({ competitionId, startedAt, finishedAt, counts, names }: Props) {
  const { spaceId } = useCouple()
  const ops = useOps(spaceId, competitionId)
  const steps = useMemo(() => (ops.status === 'ready' ? buildTimeline(ops.data, startedAt, finishedAt) : []), [ops, startedAt, finishedAt])
  const last = steps.at(-1)

  return (
    <section className={css.block}>
      <h2>Pieza a pieza</h2>
      {ops.status === 'loading' && <div className={`${app.skeleton} ${css.chartGhost}`} role="status" aria-label="Cargando la comida" />}
      {ops.status === 'error' && <p>No se ha podido leer el registro de esta comida.</p>}
      {last &&
        // Una caché incompleta daría una gráfica falsa: solo se dibuja si cuadra con el resultado.
        (last.counts.a === counts.a && last.counts.b === counts.b ? (
          <StepChart steps={steps} names={names} />
        ) : (
          <p>El registro completo de esta comida no está en este teléfono. Aparecerá cuando haya conexión.</p>
        ))}
    </section>
  )
}

function StepChart({ steps, names }: { steps: Step[]; names: Record<Seat, string> }) {
  const [picked, setPicked] = useState(steps.length - 1)
  const box = useRef<SVGSVGElement>(null)
  // Se dibuja a tamaño real: las letras miden lo mismo en el móvil y en el escritorio.
  const [W, setW] = useState(330)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry!.contentRect.width))))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const INNER = W - PAD.left - PAD.right
  const start = steps[0]!.at
  const end = steps.at(-1)!.at
  const span = Math.max(1, end - start)
  const top = Math.max(1, ...steps.flatMap(({ counts }) => [counts.a, counts.b]))
  const x = (at: number) => PAD.left + ((at - start) / span) * INNER
  const y = (n: number) => H - PAD.bottom - (n / top) * (H - PAD.top - PAD.bottom)
  const line = (seat: Seat) =>
    steps
      .map(({ at, counts }, i) => `${i ? 'H' : 'M'}${x(at).toFixed(1)}${i ? 'V' : ' '}${y(counts[seat]).toFixed(1)}`)
      .join('')
  const ticks = top < 4 ? [0, top] : [0, Math.round(top / 2), top]
  const index = Math.min(picked, steps.length - 1)
  const step = steps[index]!

  const pick = (clientX: number) => {
    const { left, width } = box.current!.getBoundingClientRect()
    const at = start + ((((clientX - left) / width) * W - PAD.left) / INNER) * span
    let next = 0
    steps.forEach((candidate, i) => {
      if (candidate.at <= at) next = i
    })
    setPicked(next)
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    const targets: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: steps.length - 1 }
    const next = targets[event.key]
    if (next === undefined) return
    event.preventDefault()
    setPicked(Math.max(0, Math.min(steps.length - 1, next)))
  }

  return (
    <div className={css.sheet}>
      <div className={css.readout} aria-hidden>
        <span>{formatTime(step.at)}</span>
        {SEATS.map((seat) => (
          <span key={seat}>
            <i data-seat={seat} /> {names[seat]} <b>{step.counts[seat]}</b>
          </span>
        ))}
      </div>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        className={css.chart}
        tabIndex={0}
        role="slider"
        aria-label="Marcador a lo largo de la comida"
        aria-valuemin={0}
        aria-valuemax={steps.length - 1}
        aria-valuenow={index}
        aria-valuetext={`${formatTime(step.at)}: ${names.a} ${step.counts.a}, ${names.b} ${step.counts.b}`}
        onPointerMove={(event) => pick(event.clientX)}
        onPointerDown={(event) => pick(event.clientX)}
        onPointerLeave={() => setPicked(steps.length - 1)}
        onKeyDown={onKeyDown}
      >
        {ticks.map((n) => (
          <g key={n}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(n)} y2={y(n)} stroke={PINO} strokeOpacity={n ? 0.16 : 0.6} />
            <text x={PAD.left - 8} y={y(n) + 5} textAnchor="end">
              {n}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 5}>
          {formatTime(start)}
        </text>
        <text x={W - PAD.right} y={H - 5} textAnchor="end">
          {formatTime(end)}
        </text>
        <line x1={x(step.at)} x2={x(step.at)} y1={PAD.top} y2={H - PAD.bottom} stroke={PINO} strokeWidth={1.5} />
        {SEATS.map((seat) => (
          <path key={seat} d={line(seat)} fill="none" stroke={SEAT_INK[seat]} strokeWidth={3.5} strokeLinejoin="round" />
        ))}
        {SEATS.map((seat) => (
          <circle key={seat} cx={x(step.at)} cy={y(step.counts[seat])} r={7} fill={SEAT_INK[seat]} stroke={PAPEL} strokeWidth={2.5} />
        ))}
      </svg>
    </div>
  )
}
