import { useState } from 'react'
import { RESTAURANT_MAX } from '../../shared/limits'
import { call, messageOf } from '../firebase/api'
import { Button, DialogActions, Field } from '../ui/controls'

/** Se puede apuntar durante el duelo o corregir después, desde el recuerdo. */
export function PlaceForm({ competitionId, current, onDone }: { competitionId: string; current: string | null; onDone: () => void }) {
  const [value, setValue] = useState(current ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await call('setRestaurant', { competitionId, restaurant: value.trim() || null })
      onDone()
    } catch (problem) {
      setError(messageOf(problem))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} style={{ display: 'grid', gap: 14 }}>
      <Field
        label="Restaurante"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={RESTAURANT_MAX}
        autoComplete="off"
        enterKeyHint="done"
        autoFocus
        error={error}
      />
      <DialogActions>
        <Button type="submit" wide busy={busy}>
          Guardar
        </Button>
        <Button look="text" onClick={onDone}>
          Cancelar
        </Button>
      </DialogActions>
    </form>
  )
}
