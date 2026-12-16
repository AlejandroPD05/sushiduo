import { useState } from 'react'
import type { Sync } from '../data/duel'
import { Icon } from './Icon'
import css from './ui.module.css'

const LABEL: Record<Exclude<Sync, 'waiting'>, string> = { ok: 'Al día', sending: 'Enviando', connecting: 'Conectando' }

/** Siempre en el mismo sitio. Nunca dice «al día» si queda algo sin confirmar. */
export function SyncStatus({ sync, pending }: { sync: Sync; pending: number }) {
  return (
    <>
      <span className={css.status}>
        {sync === 'waiting' ? (
          <>
            <Icon name="offline" size={18} />
            {pending ? `${pending} sin enviar` : 'Sin conexión'}
          </>
        ) : (
          <>
            <span className={css.dot} data-on={sync === 'ok'} data-busy={sync !== 'ok'} />
            {LABEL[sync]}
          </>
        )}
      </span>
      <ConnectionAnnouncer sync={sync} />
    </>
  )
}

/** En voz alta, solo perder y recuperar la red: anunciar cada envío taparía el marcador. */
function ConnectionAnnouncer({ sync }: { sync: Sync }) {
  const [phase, setPhase] = useState<'none' | 'lost' | 'back'>('none')
  const next = sync === 'waiting' ? 'lost' : sync === 'ok' && phase === 'lost' ? 'back' : sync === 'sending' && phase === 'back' ? 'none' : phase
  if (next !== phase) setPhase(next)
  return (
    <span className="sr-only" role="status">
      {phase === 'lost' && 'Se ha perdido la conexión. Las piezas se guardan en este teléfono.'}
      {phase === 'back' && 'Ha vuelto la conexión y está todo enviado.'}
    </span>
  )
}
