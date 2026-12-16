import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import type { Competition } from '../../shared/types'
import { Avatar } from '../art/Avatar'
import { BRAND } from '../art/compose'
import { useCouple } from '../data/context'
import { duel, justClosed } from '../data/duel'
import { meals, useCompetition } from '../data/history'
import { ApiError, call, messageOf } from '../firebase/api'
import { pieces } from '../lib/format'
import { newId } from '../lib/id'
import { online } from '../lib/online'
import { useStore } from '../lib/store'
import { RESTAURANT_MAX } from '../../shared/limits'
import { BoxScene } from '../three/BoxScene'
import { Button, Field, FormError } from '../ui/controls'
import { notify } from '../ui/toast'
import { Arena } from './Arena'
import css from './Duel.module.css'
import { Loading, Problem } from './States'

const Result = lazy(() => import('./Result').then((m) => ({ default: m.Result })))

export function DuelPage() {
  const view = useStore(duel)
  const closed = useStore(justClosed)
  // Empezar o volver al inicio quita el botón que tenía el foco: pasa al contenido.
  const screen = closed ? 'result' : view === null ? 'start' : 'arena'
  const shown = useRef(screen)
  useEffect(() => {
    if (shown.current === screen) return
    shown.current = screen
    if (document.activeElement === document.body) document.getElementById('contenido')?.focus({ preventScroll: true })
  }, [screen])
  if (closed) return <Closing key={closed} id={closed} />
  if (view === 'loading') return <Loading label="Abriendo la caja" />
  return view ? <Arena view={view} /> : <Start />
}

function Start() {
  const { me, partner } = useCouple()
  const history = useStore(meals)
  const connected = useStore(online)
  const [restaurant, setRestaurant] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // El mismo id en cada reintento: si la respuesta se pierde, no se abre otro duelo.
  const [id, setId] = useState(newId)

  const last = history.status === 'ready' ? history.data[0] : undefined

  async function start(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await call('startCompetition', { id, restaurant: restaurant.trim() || null })
    } catch (problem) {
      // Se llegó a abrir y ya está cerrado: el siguiente intento es otro duelo.
      if (problem instanceof ApiError && problem.code === 'not-found') setId(newId())
      setError(messageOf(problem))
      setBusy(false)
    }
  }

  return (
    <div className={css.start}>
      <BoxScene className={css.startBox} shot={busy ? 'open' : 'peek'} label={BRAND} />
      <form className={css.startPanel} onSubmit={(event) => void start(event)}>
        <h1>¿Quién come más hoy?</h1>
        <div className={css.versus}>
          <Avatar id={me.avatar} />
          <span>{me.name}</span>
          <span aria-hidden>contra</span>
          <span className="sr-only">contra</span>
          <Avatar id={partner!.avatar} />
          <span>{partner!.name}</span>
        </div>
        {last && <LastTime meal={last} />}
        <Field
          label="Restaurante (opcional)"
          value={restaurant}
          onChange={(event) => setRestaurant(event.target.value)}
          maxLength={RESTAURANT_MAX}
          autoComplete="off"
          enterKeyHint="go"
        />
        {error && <FormError>{error}</FormError>}
        {!connected && <FormError>Sin conexión. Para empezar un duelo hace falta red.</FormError>}
        <Button type="submit" wide busy={busy} disabled={!connected}>
          Empezar duelo
        </Button>
      </form>
    </div>
  )
}

function LastTime({ meal }: { meal: { id: string; result: Competition['result'] } }) {
  const { me, partner } = useCouple()
  const { winner, diff } = meal.result!
  const text =
    winner === 'tie' ? 'La última vez empatasteis.' : `La última vez ganó ${winner === me.seat ? me.name : partner!.name} por ${pieces(diff)}.`
  return (
    <p>
      {text} <Link href={`/recuerdos/${meal.id}`}>Ver recuerdo</Link>
    </p>
  )
}

/** El duelo acaba de cerrarse, en este teléfono o en el otro. */
function Closing({ id }: { id: string }) {
  const { spaceId } = useCouple()
  const state = useCompetition(spaceId, id)
  const competition = state.status === 'ready' ? state.data : null
  const discarded = competition?.status === 'discarded'

  useEffect(() => {
    if (!discarded) return
    justClosed.set(null)
    notify('Duelo descartado: no había ninguna pieza.')
  }, [discarded])

  if (state.status === 'error') {
    return <Problem title="No se puede leer el resultado" action={{ label: 'Volver', run: () => justClosed.set(null) }} />
  }
  if (competition?.status !== 'finished' || !competition.result) return <Loading label="Cerrando la caja" />
  return (
    <Suspense fallback={<Loading label="Cerrando la caja" />}>
      <Result id={id} competition={competition} />
    </Suspense>
  )
}
