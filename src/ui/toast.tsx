import { createStore, useStore } from '../lib/store'
import { Icon } from './Icon'
import css from './ui.module.css'

interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

const toasts = createStore<Toast[]>([])
let next = 1

export const dismiss = (id: number) => toasts.set((list) => list.filter((toast) => toast.id !== id))

/** Un texto repetido sustituye al anterior en vez de apilarse. */
export function notify(text: string, options: { action?: Toast['action']; ms?: number } = {}) {
  const id = next++
  toasts.set((list) => [...list.filter((toast) => toast.text !== text), { id, text, action: options.action }].slice(-3))
  const ms = options.ms ?? (options.action ? 9000 : 4500)
  if (ms !== Infinity) window.setTimeout(() => dismiss(id), ms)
  return id
}

export function Toasts() {
  return (
    <div className={css.toasts} role="status" aria-live="polite">
      {useStore(toasts).map(({ id, text, action }) => (
        <div key={id} className={css.toast}>
          <span>{text}</span>
          {action && (
            <button
              type="button"
              onClick={() => {
                dismiss(id)
                action.run()
              }}
            >
              {action.label}
            </button>
          )}
          {action && (
            <button type="button" className={css.toastClose} aria-label="Cerrar aviso" onClick={() => dismiss(id)}>
              <Icon name="close" size={18} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
