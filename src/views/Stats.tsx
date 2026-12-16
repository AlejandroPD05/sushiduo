import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'wouter'
import { computeStats, type Stats as Numbers, type Streak } from '../../shared/stats'
import { SEATS, type Seat } from '../../shared/types'
import app from '../app.module.css'
import { useCouple } from '../data/context'
import { meals, type Meal } from '../data/history'
import { describeMeal, seatNames } from '../data/mealLabel'
import { formatAverage, formatCount, formatShort, pieces } from '../lib/format'
import { useStore } from '../lib/store'
import css from './Pages.module.css'
import { Empty, LoadFailed, NoCopy } from './States'

interface BoardProps {
  stats: Numbers
  list: Meal[]
  names: Record<Seat, string>
}

export function Stats() {
  const history = useStore(meals)
  return (
    <div className={app.page}>
      <h1>Marcador</h1>
      {history.status === 'loading' && <div className={`${app.skeleton} ${css.chartGhost}`} role="status" aria-label="Cargando el marcador" />}
      {history.status === 'offline' && <NoCopy />}
      {history.status === 'error' && <LoadFailed />}
      {history.status === 'ready' &&
        (history.data.length ? (
          <Board list={history.data} />
        ) : (
          <Empty title="Todavía vais cero a cero" link={{ href: '/', label: 'Ir al duelo' }}>
            Con el primer duelo terminado empezarán las victorias, las medias y las rachas.
          </Empty>
        ))}
    </div>
  )
}

function Board({ list }: { list: Meal[] }) {
  const names = seatNames(useCouple())
  const stats = useMemo(() => computeStats(list), [list])
  const ahead = stats.wins.a === stats.wins.b ? null : stats.wins.a > stats.wins.b ? 'a' : 'b'
  const duels = stats.total === 1 ? 'un duelo' : `${formatCount(stats.total)} duelos`
  const ties = stats.ties === 0 ? '' : stats.ties === 1 ? ', uno en empate' : `, ${stats.ties} en empate`

  return (
    <>
      <section className={css.wins} aria-label="Victorias">
        {SEATS.map((seat) => (
          <div key={seat} data-seat={seat} style={{ flexGrow: 1 + stats.wins[seat] / stats.total }}>
            <span className={css.winsName}>{names[seat]}</span>
            <strong>{formatCount(stats.wins[seat])}</strong>
            <span>{stats.wins[seat] === 1 ? 'victoria' : 'victorias'}</span>
          </div>
        ))}
      </section>
      <p className={css.summary}>
        {ahead ? `${names[ahead]} va por delante` : 'Vais igualados'} tras {duels}
        {ties}.
      </p>
      <Matches stats={stats} list={list} names={names} />
      <div className={css.columns}>
        <Compare stats={stats} names={names} />
        <Records stats={stats} list={list} names={names} />
      </div>
    </>
  )
}

/**
 * Una cerilla por persona y comida: hacia arriba la primera, hacia abajo la
 * segunda, tan larga como piezas comió. La de quien ganó tiene cabeza.
 */
function Matches({ stats, list, names }: BoardProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(list.map((meal) => [meal.id, meal])), [list])
  const [picked, setPicked] = useState<string | null>(null)
  const top = Math.max(1, stats.bestBySeat.a, stats.bestBySeat.b)
  const shown = byId.get(picked ?? '') ?? list[0]!

  useEffect(() => {
    scroller.current?.scrollTo({ left: scroller.current.scrollWidth })
  }, [stats.total])

  return (
    <section className={css.block}>
      <h2>Comida a comida</h2>
      <div className={css.sheet}>
        <div className={css.readout} aria-hidden>
          <span>{formatShort(shown.finishedAt)}</span>
          {SEATS.map((seat) => (
            <span key={seat}>
              <i data-seat={seat} /> {names[seat]} <b>{shown.counts[seat]}</b>
            </span>
          ))}
        </div>
        <div className={css.matches} ref={scroller}>
          <ol>
            {stats.sequence.map(({ id, winner, counts }) => (
              <li key={id}>
                <Link
                  href={`/recuerdos/${id}`}
                  aria-label={describeMeal(byId.get(id)!, names)}
                  onPointerEnter={() => setPicked(id)}
                  onFocus={() => setPicked(id)}
                  data-picked={shown.id === id}
                >
                  {SEATS.map((seat) => (
                    <i key={seat} data-seat={seat} data-lit={winner === seat} style={{ '--size': counts[seat] / top } as CSSProperties} />
                  ))}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className={css.note}>Cada cerilla mide lo que comió cada uno. Tiene cabeza la de quien ganó.</p>
    </section>
  )
}

function Compare({ stats, names }: Omit<BoardProps, 'list'>) {
  const rows: [string, (seat: Seat) => string][] = [
    ['Piezas en total', (seat) => formatCount(stats.pieces[seat])],
    ['Media por duelo', (seat) => formatAverage(stats.average[seat])],
    ['Mejor marca', (seat) => formatCount(stats.bestBySeat[seat])],
  ]
  return (
    <section className={css.block}>
      <h2>Frente a frente</h2>
      <table className={`${css.sheet} ${css.compare}`}>
        <thead>
          <tr>
            <td />
            {SEATS.map((seat) => (
              <th key={seat} scope="col">
                <i data-seat={seat} /> {names[seat]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {SEATS.map((seat) => (
                <td key={seat}>{value(seat)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className={css.note}>Entre los dos: {pieces(stats.pieces.a + stats.pieces.b)}.</p>
    </section>
  )
}

function Records({ stats, list, names }: BoardProps) {
  const { best, widest, currentStreak, longestStreak } = stats
  const when = (id: string) => <Link href={`/recuerdos/${id}`}>{formatShort(list.find((meal) => meal.id === id)!.finishedAt)}</Link>
  const streak = (value: Streak | null, none: string) =>
    value ? `${names[value.seat]}, ${value.length === 1 ? 'una victoria' : `${value.length} seguidas`}` : none
  return (
    <section className={css.block}>
      <h2>Récords</h2>
      <dl className={css.records}>
        {best && (
          <div>
            <dt>Más piezas en un duelo</dt>
            <dd>
              {best.seat === 'tie' ? 'Los dos' : names[best.seat]}, {formatCount(best.pieces)} {when(best.id)}
            </dd>
          </div>
        )}
        <div>
          <dt>Mayor diferencia</dt>
          <dd>
            {widest ? (
              <>
                {names[widest.seat]} por {formatCount(widest.diff)} {when(widest.id)}
              </>
            ) : (
              'Solo empates hasta ahora'
            )}
          </dd>
        </div>
        <div>
          <dt>Racha actual</dt>
          <dd>{streak(currentStreak, 'Ninguna: el último fue empate')}</dd>
        </div>
        <div>
          <dt>Racha más larga</dt>
          <dd>{streak(longestStreak, 'Ninguna todavía')}</dd>
        </div>
      </dl>
    </section>
  )
}
