import type { ReactNode } from 'react'
import { Link } from 'wouter'
import app from '../app.module.css'
import { Mark } from '../art/Logo'
import { Button } from '../ui/controls'
import ui from '../ui/ui.module.css'

export function Loading({ label, full }: { label: string; full?: boolean }) {
  return (
    <div className={`${app.center} ${full ? '' : app.inner}`} role="status">
      <div className={app.splash}>
        <Mark size={84} />
      </div>
      <p>{label}</p>
    </div>
  )
}

interface ProblemProps {
  title: string
  children?: ReactNode
  action?: { label: string; run: () => void }
  full?: boolean
}

export function Problem({ title, children, action, full }: ProblemProps) {
  return (
    <div className={`${app.center} ${full ? '' : app.inner}`}>
      <Mark size={72} />
      <h1>{title}</h1>
      {children}
      {action && <Button onClick={action.run}>{action.label}</Button>}
    </div>
  )
}

export function Empty({ title, children, link }: { title: string; children: ReactNode; link: { href: string; label: string } }) {
  return (
    <div className={app.empty}>
      <Mark size={72} />
      <h2>{title}</h2>
      <p>{children}</p>
      <Link href={link.href} className={ui.button}>
        {link.label}
      </Link>
    </div>
  )
}

export const NoCopy = () => (
  <div className={app.empty} role="status">
    <h2>Sin conexión</h2>
    <p>En este teléfono no hay recuerdos guardados y ahora no podemos comprobar si existen. Aparecerán solos cuando vuelva la red.</p>
  </div>
)

export const LoadFailed = () => (
  <div className={app.empty} role="alert">
    <h2>No se han podido leer los recuerdos</h2>
    <p>Siguen guardados. Comprueba la conexión y vuelve a abrir esta pantalla.</p>
    <Button onClick={() => location.reload()}>Reintentar</Button>
  </div>
)
