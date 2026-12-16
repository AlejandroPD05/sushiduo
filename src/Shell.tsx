import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Link, Redirect, Route, Switch, useLocation } from 'wouter'
import app from './app.module.css'
import { Mark } from './art/Logo'
import { CoupleContext } from './data/context'
import { duel, duelActions, duelNotices, justClosed, startDuel } from './data/duel'
import { watchMeals } from './data/history'
import type { Session } from './data/session'
import { useArrival, useSmoothScroll } from './lib/hooks'
import { online } from './lib/online'
import { Icon, type IconName } from './ui/Icon'
import { notify } from './ui/toast'
import { DuelPage } from './views/Duel'
import { Loading, Problem } from './views/States'

const Album = lazy(() => import('./views/Album').then((m) => ({ default: m.Album })))
const Memory = lazy(() => import('./views/Memory').then((m) => ({ default: m.Memory })))
const Stats = lazy(() => import('./views/Stats').then((m) => ({ default: m.Stats })))
const Us = lazy(() => import('./views/Us').then((m) => ({ default: m.Us })))

const TABS: { href: string; icon: IconName; label: string }[] = [
  { href: '/', icon: 'duel', label: 'Duelo' },
  { href: '/recuerdos', icon: 'album', label: 'Recuerdos' },
  { href: '/marcador', icon: 'stats', label: 'Marcador' },
  { href: '/nosotros', icon: 'us', label: 'Nosotros' },
]

const titleOf = (path: string) => (path.startsWith('/recuerdos/') ? 'Recuerdo' : (TABS.find((tab) => tab.href === path)?.label ?? 'sushiDuo'))

export function Shell({ state }: { state: Extract<Session, { status: 'ready' }> }) {
  const { uid, spaceId } = state
  const active = state.space.activeCompetitionId
  const main = useRef<HTMLElement>(null)
  const [path, navigate] = useLocation()
  const first = useRef(true)

  useEffect(() => startDuel(uid, spaceId), [uid, spaceId])
  useEffect(() => watchMeals(spaceId), [spaceId])
  useEffect(() => duelActions.watch(active), [active, uid, spaceId])
  useSmoothScroll(main, path !== '/')
  useArrival(main)

  useEffect(() => {
    document.title = path === '/' ? 'sushiDuo' : `${titleOf(path)} · sushiDuo`
    main.current?.scrollTo(0, 0)
    // Al cambiar de página el foco acompaña; en la primera carga se deja donde está.
    if (!first.current) main.current?.focus({ preventScroll: true })
    first.current = false
  }, [path])

  useEffect(
    () =>
      duelNotices.on((notice) => {
        if (notice.kind === 'late') notify(`El duelo ya estaba cerrado: ${notice.count === 1 ? 'un cambio pendiente no cuenta' : `${notice.count} cambios pendientes no cuentan`}.`)
        else if (notice.kind === 'rejected') notify('El marcador había cambiado en el otro teléfono y ese cambio no se ha aplicado.')
        else notify('Este teléfono no deja guardar datos, así que la pieza no se ha contado. Libera espacio o sal del modo privado.', { ms: 8000 })
      }),
    [],
  )

  // Lo que pasa en el duelo mientras miras otra pestaña.
  const previous = useRef(active)
  useEffect(() => {
    if (previous.current === active) return
    const started = active !== null
    previous.current = active
    if (location.pathname === '/') return
    notify(started ? 'Ha empezado un duelo.' : 'El duelo ha terminado.', { action: { label: 'Ver', run: () => navigate('/') } })
  }, [active, navigate])

  return (
    <CoupleContext value={state}>
      <div className={app.shell}>
        <a className="skip" href="#contenido" onClick={(event) => { event.preventDefault(); main.current?.focus() }}>
          Saltar al contenido
        </a>
        <main id="contenido" ref={main} tabIndex={-1} className={app.main}>
          <Section key={path}>
            <Suspense fallback={<Loading label="Un momento" />}>
              <Switch>
                <Route path="/" component={DuelPage} />
                <Route path="/recuerdos" component={Album} />
                <Route path="/recuerdos/:id">{({ id }) => <Memory key={id} id={id} />}</Route>
                <Route path="/marcador" component={Stats} />
                <Route path="/nosotros" component={Us} />
                <Route path="/index.html">
                  <Redirect to="/" replace />
                </Route>
                <Route>
                  <Problem title="Esta página no existe" action={{ label: 'Ir al duelo', run: () => navigate('/') }} />
                </Route>
              </Switch>
            </Suspense>
          </Section>
        </main>
        <Nav path={path} />
      </div>
    </CoupleContext>
  )
}

/** Si una sección no se puede abrir, el duelo y la navegación siguen vivos. */
class Section extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override componentDidCatch(error: unknown) {
    console.error(error)
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <Problem title="No se ha podido abrir esta sección" action={online.get() ? { label: 'Reintentar', run: () => location.reload() } : undefined}>
        <p>{online.get() ? 'Vuelve a intentarlo.' : 'Ahora no hay conexión. Podéis seguir contando en Duelo.'}</p>
      </Problem>
    )
  }
}

function Nav({ path }: { path: string }) {
  return (
    <nav className={app.nav} aria-label="Secciones">
      <div className={app.brand}>
        <Mark size={40} />
        sushiDuo
      </div>
      {TABS.map(({ href, icon, label }) => (
        <Link
          key={href}
          href={href}
          className={app.tab}
          aria-current={path === href || (href !== '/' && path.startsWith(`${href}/`)) ? 'page' : undefined}
          onClick={() => href === '/' && path === '/' && duel.get() === null && justClosed.set(null)}
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  )
}
