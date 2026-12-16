import { useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { SEATS } from '../../shared/types'
import app from '../app.module.css'
import { LabelSvg } from '../art/Label'
import { useCouple } from '../data/context'
import { useCompetition, type Meal } from '../data/history'
import { describeMeal, mealLabel, seatNames } from '../data/mealLabel'
import { call, messageOf } from '../firebase/api'
import { formatDay, formatDuration, formatTime, pieces } from '../lib/format'
import { Button, Dialog, DialogActions, FormError } from '../ui/controls'
import { Icon } from '../ui/Icon'
import css from './Pages.module.css'
import { PlaceForm } from './PlaceForm'
import { Loading, LoadFailed, NoCopy, Problem } from './States'
import { Timeline } from './Timeline'

export function Memory({ id }: { id: string }) {
  const { spaceId } = useCouple()
  const state = useCompetition(spaceId, id)
  const [, navigate] = useLocation()
  if (state.status === 'loading') return <Loading label="Buscando la etiqueta" />
  if (state.status === 'error' || state.status === 'offline') {
    return (
      <div className={app.page}>
        {state.status === 'error' ? <LoadFailed /> : <NoCopy />}
      </div>
    )
  }
  if (state.data?.status !== 'finished' || !state.data.finishedAt) {
    return <Problem title="Este recuerdo no existe" action={{ label: 'Ver todos', run: () => navigate('/recuerdos') }} />
  }
  return <Details meal={{ ...state.data, id, finishedAt: state.data.finishedAt }} />
}

function Details({ meal }: { meal: Meal }) {
  const couple = useCouple()
  const { a, b } = seatNames(couple)
  const names = useMemo(() => ({ a, b }), [a, b])
  const [dialog, setDialog] = useState<'place' | 'reopen' | null>(null)
  const art = useMemo(() => mealLabel(meal, names), [meal, names])
  const { winner, diff } = meal.result!
  const canReopen = couple.space.lastFinishedId === meal.id && couple.space.activeCompetitionId === null

  return (
    <article className={app.page}>
      <Link href="/recuerdos" className={css.back}>
        <Icon name="back" size={20} /> Recuerdos
      </Link>
      <div className={css.memory}>
        <LabelSvg art={art} title={describeMeal(meal, names)} className={css.bigLabel} />
        <div className={css.facts}>
          <h1>{winner === 'tie' ? 'Empate' : `Ganó ${names[winner]} por ${pieces(diff)}`}</h1>
          <dl>
            {SEATS.map((seat) => (
              <div key={seat}>
                <dt>
                  <i data-seat={seat} /> {names[seat]}
                </dt>
                <dd>{pieces(meal.counts[seat])}</dd>
              </div>
            ))}
            <div>
              <dt>Día</dt>
              <dd>{formatDay(meal.finishedAt)}</dd>
            </div>
            <div>
              <dt>Horario</dt>
              <dd>
                De {formatTime(meal.startedAt)} a {formatTime(meal.finishedAt)} ({formatDuration(meal.finishedAt - meal.startedAt)})
              </dd>
            </div>
            <div>
              <dt>Restaurante</dt>
              <dd>
                {meal.restaurant ?? 'Sin apuntar'}{' '}
                <Button look="text" onClick={() => setDialog('place')}>
                  {meal.restaurant ? 'Cambiar' : 'Añadir'}
                </Button>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <Timeline competitionId={meal.id} startedAt={meal.startedAt} finishedAt={meal.finishedAt} counts={meal.counts} names={names} />

      {canReopen && (
        <div className={css.reopen}>
          <p>¿Se cerró antes de tiempo o falta alguna pieza?</p>
          <Button look="quiet" onClick={() => setDialog('reopen')}>
            Reabrir este duelo
          </Button>
        </div>
      )}

      <Dialog open={dialog === 'place'} onClose={() => setDialog(null)} title="¿Dónde fue?">
        <PlaceForm competitionId={meal.id} current={meal.restaurant} onDone={() => setDialog(null)} />
      </Dialog>
      <ReopenDialog id={meal.id} open={dialog === 'reopen'} onClose={() => setDialog(null)} />
    </article>
  )
}

function ReopenDialog({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const [, navigate] = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reopen() {
    setBusy(true)
    setError(null)
    try {
      await call('reopenCompetition', { competitionId: id })
      navigate('/')
    } catch (problem) {
      setError(messageOf(problem))
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="¿Reabrir el duelo?">
      <p>Volverá a estar en marcha con el mismo marcador para los dos. La etiqueta se imprimirá de nuevo cuando lo terminéis.</p>
      {error && <FormError>{error}</FormError>}
      <DialogActions>
        <Button wide busy={busy} onClick={() => void reopen()}>
          Reabrir
        </Button>
        <Button look="text" onClick={onClose}>
          Dejarlo como está
        </Button>
      </DialogActions>
    </Dialog>
  )
}
