import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { decideResult } from '../../shared/result'
import { otherSeat, type Seat } from '../../shared/types'
import { Avatar } from '../art/Avatar'
import { BRAND } from '../art/compose'
import { FAROL, PAPEL } from '../art/palette'
import { useCouple } from '../data/context'
import { bumps, duelActions, type DuelView } from '../data/duel'
import { ApiError, messageOf } from '../firebase/api'
import { feedback } from '../lib/feedback'
import { pieces } from '../lib/format'
import { useMedia, useWakeLock } from '../lib/hooks'
import { BoxScene, type BoxHandle } from '../three/BoxScene'
import { Button, Dialog, DialogActions, FormError } from '../ui/controls'
import { Icon } from '../ui/Icon'
import ClickSpark from '../ui/reactbits/ClickSpark'
import Counter from '../ui/reactbits/Counter'
import { SyncStatus } from '../ui/SyncStatus'
import { notify } from '../ui/toast'
import css from './Duel.module.css'
import { PlaceForm } from './PlaceForm'

const MILESTONE = 10
const SIDE_BY_SIDE = '(min-width: 900px), (min-width: 640px) and (orientation: landscape)'

export function Arena({ view }: { view: DuelView }) {
  const { me, partner } = useCouple()
  const mine = me.seat
  const rival = otherSeat(mine)
  const { counts, competition, canUndo } = view
  const box = useRef<BoxHandle>(null)
  const sideBySide = useMedia(SIDE_BY_SIDE)
  const [dialog, setDialog] = useState<'finish' | 'place' | null>(null)
  const [milestone, setMilestone] = useState<{ seat: Seat; pieces: number } | null>(null)
  useWakeLock(true)

  useEffect(
    () =>
      bumps.on(({ seat, delta, total, remote, byPartner }) => {
        const own = seat === mine
        if (delta > 0) {
          const towards = sideBySide ? (own ? 'left' : 'right') : own ? 'down' : 'up'
          for (let i = 0; i < Math.min(delta, 4); i++) box.current?.eat(towards)
          const tens = Math.floor(total / MILESTONE)
          if (tens > Math.floor((total - delta) / MILESTONE)) {
            setMilestone({ seat, pieces: tens * MILESTONE })
            box.current?.cheer()
            feedback('milestone')
          } else if (!remote) feedback('add')
        } else {
          box.current?.putBack()
          if (!remote) feedback('remove')
        }
        if (byPartner && own) {
          notify(`${partner!.name} te ha ${delta > 0 ? 'sumado' : 'quitado'} ${Math.abs(delta) === 1 ? 'una pieza' : pieces(Math.abs(delta))}.`)
        }
      }),
    [mine, partner, sideBySide],
  )

  useEffect(() => {
    if (!milestone) return
    const timer = window.setTimeout(() => setMilestone(null), 2400)
    return () => window.clearTimeout(timer)
  }, [milestone])

  const lead = counts[mine] - counts[rival]
  const reach = sideBySide ? 13 : 34
  const shift = Math.max(-reach, Math.min(reach, lead * (sideBySide ? 1.3 : 3.4)))
  const seam = sideBySide ? 50 + shift : 50 - shift

  const status = (seat: Seat) => {
    if (milestone?.seat === seat) return `¡${milestone.pieces} piezas!`
    const ahead = seat === mine ? lead : -lead
    if (ahead === 0) return counts.a ? 'Empate' : 'A cero'
    if (ahead > 0) return seat === mine ? `Ganas por ${ahead}` : `Gana por ${ahead}`
    return `${seat === mine ? 'Pierdes por' : 'Pierde por'} ${-ahead}`
  }

  const side = (seat: Seat) => {
    const own = seat === mine
    const person = own ? me : partner!
    return (
      <section className={`${css.side} ${own ? css.mine : css.rival}`} aria-label={own ? `${person.name}, tu marcador` : `Marcador de ${person.name}`}>
        <div className={css.who}>
          <Avatar id={person.avatar} size={own ? 48 : 40} />
          <div style={{ minWidth: 0, maxWidth: '100%' }}>
            <div className={css.name}>{person.name}</div>
            <span className={css.lead}>{status(seat)}</span>
          </div>
        </div>
        <div className={css.count} data-digits={String(counts[seat]).length} data-testid={own ? 'count-mine' : 'count-rival'} data-value={counts[seat]}>
          <Counter value={counts[seat]} locale="es-ES" fontSize="1em" textColor="currentColor" tabular={false} bounce={0.18} duration={0.42} motionBlur={false} gap={0} padding={0} />
        </div>
        <div className={css.controls}>
          {own && (
            <button type="button" className={css.round} onClick={() => duelActions.undo()} disabled={!canUndo} aria-label="Deshacer mi última operación">
              <Icon name="undo" />
            </button>
          )}
          <button
            type="button"
            className={css.round}
            onClick={() => duelActions.tap(seat, -1)}
            disabled={counts[seat] === 0}
            aria-label={`Quitar una pieza a ${person.name}`}
          >
            <Icon name="minus" />
          </button>
          {own ? (
            <ClickSpark className={css.spark} sparkColor={[PAPEL, FAROL]} sparkCount={9} sparkSize={16} sparkRadius={46} duration={420} shape="streak">
              <AddButton name={person.name} onAdd={() => duelActions.tap(seat, 1)} />
            </ClickSpark>
          ) : (
            <AddButton name={person.name} onAdd={() => duelActions.tap(seat, 1)} icon={!sideBySide} />
          )}
        </div>
      </section>
    )
  }

  return (
    <div className={css.arena} data-me={mine} style={{ '--seam': seam } as CSSProperties}>
      <h1 className="sr-only">Duelo en marcha</h1>
      <ScoreAnnouncer text={`${me.name}, ${counts[mine]}. ${partner!.name}, ${counts[rival]}.`} />
      <div className={css.bar}>
        <div className={css.barInner}>
          <button type="button" className={css.place} onClick={() => setDialog('place')}>
            <Icon name="pin" size={20} />
            <span>{competition.restaurant ?? 'Añadir restaurante'}</span>
          </button>
          <div className={css.barEnd}>
            <SyncStatus sync={view.sync} pending={view.unconfirmed} />
            <button type="button" className={css.finish} onClick={() => setDialog('finish')}>
              Terminar
            </button>
          </div>
        </div>
      </div>
      {side(rival)}
      <div className={css.stage}>
        <div className={css.seam} />
        <BoxScene ref={box} className={css.box} shot="open" label={BRAND} />
      </div>
      {side(mine)}
      <FinishDialog view={view} open={dialog === 'finish'} onClose={() => setDialog(null)} />
      <PlaceDialog view={view} open={dialog === 'place'} onClose={() => setDialog(null)} />
    </div>
  )
}

function AddButton({ name, onAdd, icon }: { name: string; onAdd: () => void; icon?: boolean }) {
  return (
    <button
      type="button"
      className={`${css.round} ${css.add}`}
      onClick={onAdd}
      // Una tecla mantenida no son muchas piezas.
      onKeyDown={(event) => event.repeat && event.preventDefault()}
      aria-label={`+1 pieza a ${name}`}
    >
      {icon ? <Icon name="plus" size={28} /> : '+1'}
    </button>
  )
}

/** Lee el marcador cuando deja de cambiar, en vez de interrumpir en cada pulsación. */
function ScoreAnnouncer({ text }: { text: string }) {
  const [spoken, setSpoken] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSpoken(text), 900)
    return () => window.clearTimeout(timer)
  }, [text])
  return (
    <p className="sr-only" aria-live="polite">
      {spoken}
    </p>
  )
}

function FinishDialog({ view, open, onClose }: { view: DuelView; open: boolean; onClose: () => void }) {
  const { bySeat } = useCouple()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { counts, sync, refused } = view
  const { winner, diff } = decideResult(counts)
  const empty = counts.a + counts.b === 0
  const offline = sync === 'waiting' || sync === 'connecting'

  const close = () => {
    setError(null)
    onClose()
  }

  async function finish() {
    setBusy(true)
    setError(null)
    try {
      await duelActions.finish(counts)
      feedback('win')
    } catch (problem) {
      setError(messageOf(problem))
      // Otro teléfono lo cerró justo antes: el espacio ya está cambiando de pantalla.
      if (problem instanceof ApiError && problem.code === 'not-found') close()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={close} title={empty ? '¿Descartar el duelo?' : '¿Terminar el duelo?'}>
      {empty ? (
        <p>No habéis contado ninguna pieza, así que no se guardará nada.</p>
      ) : (
        <p>
          {bySeat.a!.name} {counts.a}, {bySeat.b!.name} {counts.b}.{' '}
          <strong>{winner === 'tie' ? 'Quedaría en empate.' : `Ganaría ${bySeat[winner]!.name} por ${pieces(diff)}.`}</strong>
        </p>
      )}
      {offline && <p>{refused ? messageOf(refused) : sync === 'waiting' ? 'Ahora no hay conexión.' : 'Estamos comprobando el marcador con el otro teléfono.'} Podréis terminar en cuanto esté todo al día.</p>}
      {error && <FormError>{error}</FormError>}
      <DialogActions>
        <Button wide look="ink" busy={busy} disabled={offline} onClick={() => void finish()}>
          {empty ? 'Descartar' : 'Terminar y guardar'}
        </Button>
        <Button wide data-autofocus onClick={close}>
          Seguir comiendo
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function PlaceDialog({ view, open, onClose }: { view: DuelView; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="¿Dónde estáis?">
      <PlaceForm competitionId={view.id} current={view.competition.restaurant} onDone={onClose} />
    </Dialog>
  )
}
