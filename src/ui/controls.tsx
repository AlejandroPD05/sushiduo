import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { AVATARS, type AvatarId } from '../../shared/types'
import { Avatar, AVATAR_NAMES } from '../art/Avatar'
import css from './ui.module.css'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Recibe el foco al abrirse su diálogo: siempre la salida segura. */
  'data-autofocus'?: boolean
  look?: 'primary' | 'quiet' | 'ink' | 'text'
  wide?: boolean
  busy?: boolean
}

export function Button({ look = 'primary', wide, busy, className, disabled, type = 'button', ...rest }: ButtonProps) {
  const looks = { primary: css.button, quiet: `${css.button} ${css.quiet}`, ink: `${css.button} ${css.ink}`, text: css.text }
  return (
    <button
      type={type}
      className={[looks[look], wide && css.wide, className].filter(Boolean).join(' ')}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    />
  )
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }

export function Field({ label, hint, error, ...input }: FieldProps) {
  const id = useId()
  return (
    <div className={css.field}>
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={css.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        {...input}
      />
      {error ? (
        <p key="error" id={`${id}-help`} role="alert" className={css.error}>
          {error}
        </p>
      ) : (
        hint && (
          <p key="hint" id={`${id}-help`} className={css.hint}>
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export const FormError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className={css.error}>
    {children}
  </p>
)

export function AvatarPicker({ value, onChange }: { value: AvatarId; onChange: (id: AvatarId) => void }) {
  const name = useId()
  return (
    <fieldset className={css.avatars}>
      <legend>Tu pieza</legend>
      {AVATARS.map((id) => (
        <label key={id} className={css.avatarOption}>
          <Avatar id={id} size={72} />
          <input
            type="radio"
            name={name}
            value={id}
            aria-label={AVATAR_NAMES[id]}
            checked={value === id}
            onChange={() => onChange(id)}
          />
        </label>
      ))}
    </fieldset>
  )
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={css.switch}>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}

/** `<dialog>` nativo: foco atrapado, Escape y fondo inerte los pone el navegador. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    if (open && !dialog.open) {
      dialog.showModal()
      // `autoFocus` de React actúa antes de abrirse y se pierde.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={css.dialog}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      {open && (
        <div className={css.dialogBody}>
          <h2 id={id}>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  )
}

export const DialogActions = ({ children }: { children: ReactNode }) => <div className={css.dialogActions}>{children}</div>
