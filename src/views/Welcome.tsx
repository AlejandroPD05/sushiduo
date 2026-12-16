import { useRef, useState } from 'react'
import { BRAND } from '../art/compose'
import { authMessage, resetPassword, signIn, signUp } from '../firebase/auth'
import { BoxScene } from '../three/BoxScene'
import { useArrival } from '../lib/hooks'
import { Button, Field, FormError } from '../ui/controls'
import css from './Entry.module.css'

type Mode = 'up' | 'in' | 'reset'
const PASSWORD_MIN = 8

const COPY: Record<Mode, { title: string; submit: string }> = {
  up: { title: 'Crea tu cuenta', submit: 'Crear cuenta' },
  in: { title: 'Entra', submit: 'Entrar' },
  reset: { title: 'Recupera tu contraseña', submit: 'Enviar enlace' },
}

export function Welcome({ invited }: { invited: boolean }) {
  const main = useRef<HTMLElement>(null)
  useArrival(main)
  const [mode, setMode] = useState<Mode>('up')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const go = (next: Mode) => {
    setMode(next)
    setError(null)
    setSent(false)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (mode === 'up' && password.length < PASSWORD_MIN) return setError(`La contraseña necesita al menos ${PASSWORD_MIN} caracteres.`)
    setBusy(true)
    setError(null)
    try {
      if (mode === 'up') await signUp(email, password)
      else if (mode === 'in') await signIn(email, password)
      else {
        await resetPassword(email)
        setSent(true)
        setBusy(false)
      }
    } catch (problem) {
      setError(authMessage(problem))
      setBusy(false)
    }
  }

  return (
    <main ref={main} tabIndex={-1} className={css.entry}>
      <div className={css.intro}>
        <p className={css.wordmark}>sushiDuo</p>
        <h1>{invited ? 'Te han retado a un duelo de sushi' : 'El duelo de sushi de los dos'}</h1>
        <p>{invited ? 'Crea tu cuenta y entrarás directamente en vuestro espacio.' : 'Cada uno cuenta sus piezas en su teléfono. De cada comida queda una etiqueta con lo que comisteis.'}</p>
      </div>
      <BoxScene className={css.box} shot="peek" label={BRAND} />
      <form className={css.panel} onSubmit={(event) => void submit(event)} noValidate>
        <h2>{COPY[mode].title}</h2>
        <Field label="Correo" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(event) => setEmail(event.target.value)} required />
        {mode !== 'reset' && (
          <Field
            label="Contraseña"
            type="password"
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            hint={mode === 'up' ? `Al menos ${PASSWORD_MIN} caracteres.` : undefined}
            required
          />
        )}
        {error && <FormError>{error}</FormError>}
        {sent && <p role="status">Si ese correo tiene cuenta, en unos minutos llegará un enlace para cambiar la contraseña.</p>}
        <Button type="submit" wide busy={busy}>
          {COPY[mode].submit}
        </Button>
        <div className={css.switches}>
          {mode === 'up' ? (
            <Button look="text" onClick={() => go('in')}>
              Ya tengo cuenta
            </Button>
          ) : (
            <Button look="text" onClick={() => go('up')}>
              Crear una cuenta
            </Button>
          )}
          {mode === 'in' && (
            <Button look="text" onClick={() => go('reset')}>
              He olvidado la contraseña
            </Button>
          )}
          {mode === 'reset' && (
            <Button look="text" onClick={() => go('in')}>
              Volver a entrar
            </Button>
          )}
        </div>
      </form>
    </main>
  )
}
