import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import app from './app.module.css'
import { accepting, pendingInvite, setPendingInvite } from './data/invite'
import { session, startSession } from './data/session'
import { missingConfig } from './firebase/app'
import { isNight, leaveNight, rememberAccount } from './lib/night'
import { preloadScene } from './three/preload'
import { useStore } from './lib/store'
import { Toasts, notify } from './ui/toast'
import { Shell } from './Shell'
import { Button } from './ui/controls'
import { Loading, Problem } from './views/States'

const loadWelcome = () => import('./views/Welcome')
const Welcome = lazy(() => loadWelcome().then((m) => ({ default: m.Welcome })))

// Sin cuenta abierta en este teléfono, lo siguiente será la portada: se adelanta su descarga.
if (isNight()) {
  void loadWelcome()
  preloadScene()
}
/** El primer «cargando» de la página puede ser de noche; los siguientes (tras entrar) ya no. */
let firstLoad = true
const Onboarding = lazy(() => import('./views/Onboarding').then((m) => ({ default: m.Onboarding })))
const Waiting = lazy(() => import('./views/Waiting').then((m) => ({ default: m.Waiting })))

export function App() {
  return (
    <Boundary>
      {missingConfig.length ? <MissingConfig /> : <Gate />}
      <Toasts />
    </Boundary>
  )
}

const INVITE_PATH = /^\/unirse\/([^/]+)\/?$/

function Gate() {
  const state = useStore(session)
  const invite = useStore(pendingInvite)
  const [path, navigate] = useLocation()

  useEffect(startSession, [])

  useEffect(() => {
    if (state.status === 'loading') return
    firstLoad = false
    if (state.status === 'signed-out') return rememberAccount(false)
    rememberAccount(true)
    leaveNight()
  }, [state.status])

  useEffect(() => {
    const code = INVITE_PATH.exec(path)?.[1]
    if (!code) return
    setPendingInvite(code)
    if (!pendingInvite.get()) notify('El enlace de invitación no es válido. Pide uno nuevo.')
    navigate('/', { replace: true })
  }, [path, navigate])

  // Con pareja ya no hay nada que aceptar.
  useEffect(() => {
    if (state.status !== 'ready' || !invite) return
    setPendingInvite(null)
    if (state.space.invite?.code !== invite && accepting.code !== invite) notify('Ya compartes este espacio, así que el enlace no hace falta.')
  }, [state, invite])

  if (state.status === 'ready') return <Shell state={state} />
  return (
    <Suspense fallback={<Splash />}>
      {state.status === 'loading' && <Splash />}
      {state.status === 'signed-out' && <Welcome invited={invite !== null} />}
      {state.status === 'unreachable' && (
        <Problem full title="No llegamos a vuestro espacio" action={{ label: 'Reintentar', run: () => location.reload() }}>
          <p>Hace falta conexión la primera vez que entras en este teléfono. En cuanto haya red se abrirá solo.</p>
        </Problem>
      )}
      {state.status === 'no-space' && <Onboarding email={state.email} />}
      {state.status === 'waiting' && <Waiting state={state} />}
    </Suspense>
  )
}

/** Si tarda, se explica por qué en lugar de seguir latiendo en silencio. */
function Splash() {
  const [night] = useState(() => firstLoad && isNight())
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 7000)
    return () => window.clearTimeout(timer)
  }, [])
  const label = slow ? 'La conexión va lenta. Seguimos intentándolo.' : 'Abriendo sushiDuo'
  // De noche, la espera es el primer instante de la portada: oscuridad, sin logotipo que luego desaparezca.
  if (night) return <div className={app.center} role="status">{slow ? <p>{label}</p> : <span className="sr-only">{label}</span>}</div>
  return <Loading full label={label} />
}

function MissingConfig() {
  return (
    <main className={`${app.center} ${app.config}`}>
      <h1>Falta conectar Firebase</h1>
      <p>sushiDuo guarda todo en vuestro propio proyecto de Firebase y este despliegue todavía no lo tiene. Sin él no hay sincronización, así que la app no arranca.</p>
      <ol>
        <li>
          Copia <code>.env.example</code> como <code>.env</code>.
        </li>
        <li>
          Rellena:{' '}
          {missingConfig.map((name) => (
            <span key={name}>
              <code>{name}</code>{' '}
            </span>
          ))}
        </li>
        <li>Reinicia el servidor o vuelve a compilar.</li>
      </ol>
      <p>
        El <code>README.md</code> explica cómo crear el proyecto. Para probarla sin proyecto, con los emuladores locales: <code>npm run dev:emu</code>.
      </p>
    </main>
  )
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override componentDidCatch(error: unknown) {
    console.error(error)
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className={app.center}>
        <h1>Algo se ha roto</h1>
        <p>Lo que habéis contado está a salvo: se guarda en este teléfono antes de enviarse.</p>
        <Button onClick={() => location.reload()}>Volver a abrir</Button>
      </main>
    )
  }
}
