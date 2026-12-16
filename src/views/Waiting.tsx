import { useRef, useState } from 'react'
import { Avatar } from '../art/Avatar'
import { pendingInvite } from '../data/invite'
import type { Session } from '../data/session'
import { signOut } from '../firebase/auth'
import { useArrival } from '../lib/hooks'
import { useStore } from '../lib/store'
import { Button } from '../ui/controls'
import css from './Entry.module.css'
import { InviteCard } from './InviteCard'
import { JoinForm } from './JoinForm'

export function Waiting({ state }: { state: Extract<Session, { status: 'waiting' }> }) {
  const { me, space } = state
  const invite = useStore(pendingInvite)
  const main = useRef<HTMLElement>(null)
  useArrival(main)
  // Se decide al abrir: si el código falla, el formulario sigue ahí con su error.
  const [joining, setJoining] = useState(invite !== null)

  return (
    <main ref={main} tabIndex={-1} className={css.single}>
      <div className={css.panel}>
        {joining ? (
          <>
            <h1>Entra en vuestro espacio</h1>
            <p>Dejarás el que has creado, que sigue vacío.</p>
            <JoinForm mode="join" initial={me} />
            <Button look="text" onClick={() => setJoining(false)}>
              Volver a mi invitación
            </Button>
          </>
        ) : (
          <>
            <div className={css.seats}>
              <Avatar id={me.avatar} size={76} />
              <span className={css.empty} aria-hidden />
            </div>
            <h1>{me.name}, falta tu rival</h1>
            <p>Envía la invitación. Cuando la acepte, esta pantalla cambiará sola y podréis empezar.</p>
            <InviteCard invite={space.invite} />
            <div className={css.switches}>
              <Button look="text" onClick={() => setJoining(true)}>
                Yo también tengo un código
              </Button>
              <Button look="text" onClick={() => void signOut()}>
                Salir
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  )
}
