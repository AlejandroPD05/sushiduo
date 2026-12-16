import { useState, type ReactNode } from 'react'
import { NAME_MAX } from '../../shared/limits'
import { SEATS } from '../../shared/types'
import { parseName } from '../../shared/validate'
import app from '../app.module.css'
import { Avatar } from '../art/Avatar'
import { useCouple } from '../data/context'
import { unsent } from '../data/duel'
import { prefs, setPref, type Prefs } from '../data/prefs'
import { session } from '../data/session'
import { call, messageOf } from '../firebase/api'
import { usingEmulators } from '../firebase/app'
import { signOut } from '../firebase/auth'
import { formatDay } from '../lib/format'
import { install, installPrompt, isApple, isInstalled } from '../lib/install'
import { useStore } from '../lib/store'
import { AvatarPicker, Button, Dialog, DialogActions, Field, FormError, Switch } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { notify } from '../ui/toast'
import css from './Pages.module.css'

export function Us() {
  const { bySeat, space, me } = useCouple()
  return (
    <div className={app.page}>
      <h1>Nosotros</h1>
      <section className={css.pair} aria-label="Vuestro espacio">
        {SEATS.map((seat) => (
          <div key={seat} data-seat={seat}>
            <Avatar id={bySeat[seat]!.avatar} size={72} />
            <strong>{bySeat[seat]!.name}</strong>
            <span>{seat === me.seat ? 'Tú' : 'Tu rival'}</span>
          </div>
        ))}
      </section>
      <p className={css.summary}>
        Espacio creado el {formatDay(space.createdAt)}. Está completo: la invitación ya se usó y nadie más puede entrar.
      </p>
      <div className={css.columns}>
        <Profile />
        <Preferences />
      </div>
      <InstallHelp />
      <Account />
    </div>
  )
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={css.block}>
    <h2>{title}</h2>
    {children}
  </section>
)

function Profile() {
  const { me } = useCouple()
  const [name, setName] = useState(me.name)
  const [avatar, setAvatar] = useState(me.avatar)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const changed = name.trim() !== me.name || avatar !== me.avatar

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const clean = parseName(name)
    if (!clean) return setError('Escribe cómo te llamas.')
    setBusy(true)
    setError(null)
    try {
      await call('updateProfile', { name: clean, avatar })
      setName(clean)
      notify('Perfil guardado.')
    } catch (problem) {
      setError(messageOf(problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Block title="Tu perfil">
      <form onSubmit={(event) => void save(event)} className={css.form} noValidate>
        <Field label="Nombre" value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX} autoComplete="nickname" />
        <AvatarPicker value={avatar} onChange={setAvatar} />
        {error && <FormError>{error}</FormError>}
        <Button type="submit" busy={busy} disabled={!changed}>
          Guardar cambios
        </Button>
      </form>
    </Block>
  )
}

const THEMES: [Prefs['theme'], string][] = [
  ['auto', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
]

function Preferences() {
  const { theme, scene, sound, haptics, awake } = useStore(prefs)
  return (
    <Block title="Este teléfono">
      <fieldset className={css.themes}>
        <legend>Aspecto</legend>
        {THEMES.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="theme" checked={theme === value} onChange={() => setPref('theme', value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className={css.switches}>
        <Switch
          label="Sushi en 3D"
          hint="Si lo apagas, verás una imagen fija y gastará menos batería."
          checked={scene === 'auto'}
          onChange={(on) => setPref('scene', on ? 'auto' : 'still')}
        />
        <Switch label="Pantalla encendida" hint="Mientras haya un duelo abierto." checked={awake} onChange={(on) => setPref('awake', on)} />
        {'vibrate' in navigator && <Switch label="Vibración" checked={haptics} onChange={(on) => setPref('haptics', on)} />}
        <Switch label="Sonido" hint="Un toque de palillos con cada pieza." checked={sound} onChange={(on) => setPref('sound', on)} />
      </div>
    </Block>
  )
}

function InstallHelp() {
  const prompt = useStore(installPrompt)
  if (isInstalled()) return null
  return (
    <Block title="Llévala en la pantalla de inicio">
      {prompt ? (
        <Button onClick={() => void install()} className={css.fit}>
          <Icon name="install" /> Instalar sushiDuo
        </Button>
      ) : isApple() ? (
        <ol className={css.steps}>
          <li>Abre esta página en Safari.</li>
          <li>Pulsa Compartir y elige «Añadir a pantalla de inicio».</li>
          <li>Ábrela desde el icono y entra otra vez con tu correo: el iPhone guarda la sesión de la app por separado.</li>
        </ol>
      ) : (
        <p>En el menú del navegador, elige «Instalar aplicación» o «Añadir a pantalla de inicio».</p>
      )}
    </Block>
  )
}

function Account() {
  const state = useStore(session)
  const pending = useStore(unsent)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const email = state.status === 'ready' ? state.email : null

  return (
    <Block title="Cuenta">
      {email && <p className={css.email}>{email}</p>}
      <Button look="quiet" className={css.fit} onClick={() => setAsking(true)}>
        Cerrar sesión
      </Button>
      {usingEmulators && <p className={css.note}>Conectada a los emuladores locales, no a un proyecto real.</p>}
      <Dialog open={asking} onClose={() => setAsking(false)} title="¿Cerrar sesión?">
        {pending > 0 ? (
          <p>
            <strong>Tienes {pending === 1 ? 'un cambio' : `${pending} cambios`} sin enviar.</strong> No llegará al marcador hasta que vuelvas a entrar en este
            teléfono con conexión.
          </p>
        ) : (
          <p>Vuestros recuerdos siguen guardados. Se borra la copia de este teléfono.</p>
        )}
        <DialogActions>
          <Button
            wide
            look="ink"
            busy={busy}
            onClick={() => {
              setBusy(true)
              void signOut()
            }}
          >
            Cerrar sesión
          </Button>
          <Button wide onClick={() => setAsking(false)}>
            Seguir dentro
          </Button>
        </DialogActions>
      </Dialog>
    </Block>
  )
}
