import { useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import type { Space } from '../../shared/types'
import { PAPEL, PINO } from '../art/palette'
import { inviteExpiry, inviteUrl, spaced } from '../data/invite'
import { call, messageOf } from '../firebase/api'
import { useNow } from '../lib/hooks'
import { copy, share } from '../lib/share'
import { Button, FormError } from '../ui/controls'
import { Icon } from '../ui/Icon'
import css from './Entry.module.css'

/** Invitación de un solo uso: enlace, código para dictar y QR para cuando estáis en la misma mesa. */
export function InviteCard({ invite }: { invite: Space['invite'] }) {
  const now = useNow(30_000)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const code = invite && inviteExpiry(invite) > now ? invite.code : null
  const url = code ? inviteUrl(code) : ''
  const qr = useMemo(() => (url ? renderSVG(url, { border: 1, whiteColor: PAPEL, blackColor: PINO }) : ''), [url])

  async function renew() {
    setBusy(true)
    setError(null)
    try {
      await call('renewInvite', {})
    } catch (problem) {
      setError(messageOf(problem))
    } finally {
      setBusy(false)
    }
  }

  if (!code) {
    return (
      <div className={css.invite}>
        <p>El código ha caducado. Dura 48 horas para que nadie lo encuentre más tarde.</p>
        {error && <FormError>{error}</FormError>}
        <Button wide busy={busy} onClick={() => void renew()}>
          Crear otro código
        </Button>
      </div>
    )
  }

  const hours = Math.max(1, Math.ceil((inviteExpiry(invite!) - now) / 3_600_000))
  return (
    <div className={css.invite}>
      <div className={css.ticket}>
        <div className={css.qr} role="img" aria-label="Código QR con el enlace de invitación" dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <p className={css.code} data-testid="invite-code">
            {spaced(code)}
          </p>
          <p>Sirve una vez. Caduca en {hours === 1 ? 'una hora' : `${hours} horas`}.</p>
        </div>
      </div>
      <Button wide onClick={() => void share({ title: 'sushiDuo', text: 'Te reto a un duelo de sushi. Entra aquí:', url })}>
        <Icon name="share" /> Enviar invitación
      </Button>
      <div className={css.switches}>
        <Button look="text" onClick={() => void copy(url, 'Enlace copiado.')}>
          Copiar enlace
        </Button>
        <Button look="text" busy={busy} onClick={() => void renew()}>
          Cambiar código
        </Button>
      </div>
      {error && <FormError>{error}</FormError>}
    </div>
  )
}
