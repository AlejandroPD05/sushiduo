import { useRef, useState } from 'react'
import { pendingInvite } from '../data/invite'
import { signOut } from '../firebase/auth'
import { useArrival } from '../lib/hooks'
import { useStore } from '../lib/store'
import { Button } from '../ui/controls'
import css from './Entry.module.css'
import { JoinForm } from './JoinForm'

export function Onboarding({ email }: { email: string | null }) {
  const invite = useStore(pendingInvite)
  const main = useRef<HTMLElement>(null)
  useArrival(main)
  const [mode, setMode] = useState<'create' | 'join'>(invite ? 'join' : 'create')

  return (
    <main ref={main} tabIndex={-1} className={css.single}>
      <div className={css.panel}>
        <h1>{mode === 'create' ? '¿Quién eres en la mesa?' : 'Entra en vuestro espacio'}</h1>
        <p>{mode === 'create' ? 'Así te verá la otra persona. Después te damos un código para invitarla.' : 'Con el código que te han pasado. Solo cabéis dos.'}</p>
        <JoinForm key={mode} mode={mode} />
        <div className={css.switches}>
          <Button look="text" onClick={() => setMode(mode === 'create' ? 'join' : 'create')}>
            {mode === 'create' ? 'Tengo un código' : 'No tengo código, crear un espacio'}
          </Button>
          <Button look="text" onClick={() => void signOut()}>
            Salir{email ? ` de ${email}` : ''}
          </Button>
        </div>
      </div>
    </main>
  )
}
