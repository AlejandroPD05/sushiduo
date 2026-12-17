import { useRef, useState } from 'react'
import { authMessage, resetPassword, signIn, signUp } from '../firebase/auth'
import { useArrival } from '../lib/hooks'
import { Button, Field, FormError } from '../ui/controls'
import css from './Entry.module.css'
import { useEntry } from './useEntry'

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
  const rootRef = useRef<HTMLDivElement>(null)
  const veilRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const stillRef = useRef<HTMLImageElement>(null)
  const wordmarkRef = useRef<HTMLParagraphElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const leadRef = useRef<HTMLParagraphElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const { enabled, live, playing, skip } = useEntry({
    root: rootRef,
    veil: veilRef,
    canvas: canvasRef,
    slot: slotRef,
    still: stillRef,
    wordmark: wordmarkRef,
    title: titleRef,
    lead: leadRef,
    form: formRef,
  })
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
    <div ref={rootRef} className={css.night} data-live={live}>
      <div ref={veilRef} className={css.veil} aria-hidden />
      {/* Lienzo fijo a pantalla completa: la caja puede viajar por la portada antes de posarse en su hueco. */}
      {enabled && <canvas ref={canvasRef} className={css.scene} aria-hidden />}
      <main ref={main} tabIndex={-1} className={css.entry}>
        <div className={css.intro}>
          <p ref={wordmarkRef} className={css.wordmark}>sushiDuo</p>
          <h1 ref={titleRef}>{invited ? 'Te han retado a un duelo de sushi' : 'El duelo de sushi de los dos'}</h1>
          <p ref={leadRef}>{invited ? 'Crea tu cuenta y entrarás directamente en vuestro espacio.' : 'Cada uno cuenta sus piezas en su teléfono. De cada comida queda una etiqueta con lo que comisteis.'}</p>
        </div>
        <div ref={slotRef} className={css.box} aria-hidden>
          <img ref={stillRef} className={css.still} src="/stills/entry.webp" width={1200} height={750} alt="" decoding="async" />
        </div>
        <form ref={formRef} className={css.panel} onSubmit={(event) => void submit(event)} noValidate>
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
      {playing && (
        <button type="button" className={css.skip} onClick={skip} data-skip>
          Saltar
        </button>
      )}
    </div>
  )
}
