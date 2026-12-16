import { useMemo } from 'react'
import { Link } from 'wouter'
import app from '../app.module.css'
import { LabelSvg } from '../art/Label'
import { useCouple } from '../data/context'
import { meals, type Meal } from '../data/history'
import { describeMeal, mealLabel, seatNames } from '../data/mealLabel'
import { useStore } from '../lib/store'
import css from './Pages.module.css'
import { Empty, LoadFailed, NoCopy } from './States'

export function Album() {
  const history = useStore(meals)
  return (
    <div className={app.page}>
      <h1>Recuerdos</h1>
      {history.status === 'loading' && (
        <div className={css.album} role="status" aria-label="Cargando recuerdos">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${app.skeleton} ${css.labelGhost}`} />
          ))}
        </div>
      )}
      {history.status === 'offline' && <NoCopy />}
      {history.status === 'error' && <LoadFailed />}
      {history.status === 'ready' &&
        (history.data.length ? (
          <Labels list={history.data} />
        ) : (
          <Empty title="Aquí irán vuestras etiquetas" link={{ href: '/', label: 'Ir al duelo' }}>
            Al terminar un duelo se imprime una etiqueta con tantas piezas dibujadas como hayáis comido.
          </Empty>
        ))}
    </div>
  )
}

function Labels({ list }: { list: Meal[] }) {
  const { a, b } = seatNames(useCouple())
  const labels = useMemo(() => {
    const names = { a, b }
    return list.map((meal) => ({ id: meal.id, art: mealLabel(meal, names), text: describeMeal(meal, names) }))
  }, [list, a, b])
  return (
    <ul className={css.album}>
      {labels.map(({ id, art, text }) => (
        <li key={id}>
          <Link href={`/recuerdos/${id}`} className={css.labelLink}>
            <LabelSvg art={art} title={text} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
