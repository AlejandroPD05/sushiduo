import { useState } from 'react'
import { NAME_MAX } from '../../shared/limits'
import { AVATARS, type AvatarId } from '../../shared/types'
import { parseInviteCode, parseName } from '../../shared/validate'
import { accepting, pendingInvite, setPendingInvite, spaced } from '../data/invite'
import { ApiError, call, messageOf } from '../firebase/api'
import { useStore } from '../lib/store'
import { AvatarPicker, Button, Field, FormError } from '../ui/controls'

interface Props {
  mode: 'create' | 'join'
  initial?: { name: string; avatar: AvatarId }
}

/** Nombre, avatar y, si vienes invitado, el código. El servidor valida lo mismo. */
export function JoinForm({ mode, initial }: Props) {
  const invite = useStore(pendingInvite)
  const [code, setCode] = useState(invite ? spaced(invite) : '')
  const [name, setName] = useState(initial?.name ?? '')
  const [avatar, setAvatar] = useState<AvatarId>(initial?.avatar ?? AVATARS[0])
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ code?: string; name?: string; form?: string }>({})

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const cleanName = parseName(name)
    const cleanCode = parseInviteCode(code)
    const found = {
      name: cleanName ? undefined : 'Escribe cómo te llamas.',
      code: mode === 'create' || cleanCode ? undefined : 'El código tiene 8 letras y números.',
    }
    setErrors(found)
    if (!cleanName || found.code) return
    setBusy(true)
    try {
      if (mode === 'create') await call('createSpace', { name: cleanName, avatar })
      else {
        accepting.code = cleanCode
        await call('joinSpace', { code: cleanCode!, name: cleanName, avatar })
        setPendingInvite(null)
      }
      // La pantalla cambia sola cuando llega el nuevo espacio.
    } catch (problem) {
      const aboutCode = problem instanceof ApiError && ['invite-invalid', 'invite-own', 'space-full'].includes(problem.code)
      if (aboutCode) setPendingInvite(null)
      setErrors({ [aboutCode ? 'code' : 'form']: messageOf(problem) })
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} style={{ display: 'grid', gap: 18 }} noValidate>
      {mode === 'join' && (
        <Field
          label="Código de invitación"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="ABCD 2345"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          error={errors.code}
        />
      )}
      <Field label="Tu nombre" value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX} autoComplete="nickname" error={errors.name} />
      <AvatarPicker value={avatar} onChange={setAvatar} />
      {errors.form && <FormError>{errors.form}</FormError>}
      <Button type="submit" wide busy={busy}>
        {mode === 'create' ? 'Crear nuestro espacio' : 'Unirme'}
      </Button>
    </form>
  )
}
