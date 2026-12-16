import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot, type FirestoreError } from 'firebase/firestore'
import { otherSeat, type Member, type Seat, type Space } from '../../shared/types'
import { getBackend } from '../firebase/app'
import { leaving } from '../firebase/auth'
import { createStore } from '../lib/store'
import { plain } from './convert'

export interface Couple {
  spaceId: string
  space: Space
  uid: string
  me: Member
  partner: Member | null
  bySeat: Record<Seat, Member | null>
}

export type Session =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'unreachable' } // con sesión, sin red y sin copia local
  | { status: 'no-space'; uid: string; email: string | null }
  | ({ status: 'waiting'; email: string | null } & Couple)
  | ({ status: 'ready'; email: string | null } & Couple)

export const session = createStore<Session>({ status: 'loading' })

export function toCouple(spaceId: string, space: Space, uid: string): Couple | null {
  const me = space.members[uid]
  if (!me) return null
  const partner = Object.entries(space.members).find(([id]) => id !== uid)?.[1] ?? null
  const bySeat = { [me.seat]: me, [otherSeat(me.seat)]: partner } as Record<Seat, Member | null>
  return { spaceId, space, uid, me, partner, bySeat }
}

const RETRY_MS = 1500

export function startSession(): () => void {
  const { auth, db } = getBackend()
  let stopUser = () => {}
  let stopSpace = () => {}
  let hadUser = false
  let signedOutElsewhere = false

  const stopAuth = onAuthStateChanged(auth, (user) => {
    stopUser()
    stopSpace()
    if (!user) {
      signedOutElsewhere = hadUser
      session.set({ status: leaving.now ? 'loading' : 'signed-out' })
      return
    }
    // Cerrar sesión en otra pestaña borra la copia local y deja muerto el Firestore de esta.
    if (signedOutElsewhere) return location.reload()
    hadUser = true
    session.set({ status: 'loading' })
    const { uid, email } = user
    let current: string | null = null

    const watchSpace = (spaceId: string) => {
      stopSpace()
      let timer = 0
      const stop = onSnapshot(
        doc(db, 'spaces', spaceId),
        (snap) => {
          const data = snap.data()
          if (!data) {
            if (snap.metadata.fromCache) session.set({ status: 'unreachable' })
            return
          }
          const couple = toCouple(spaceId, plain<Space>(data), uid)
          if (couple) session.set({ ...couple, email, status: couple.partner ? 'ready' : 'waiting' })
        },
        // Al unirse a otro espacio, el anterior deja de existir antes de que
        // llegue el nuevo `users/{uid}`. Se reintenta en vez de dar error.
        (_error: FirestoreError) => {
          timer = window.setTimeout(() => current === spaceId && watchSpace(spaceId), RETRY_MS)
        },
      )
      stopSpace = () => {
        window.clearTimeout(timer)
        stop()
      }
    }

    stopUser = onSnapshot(
      doc(db, 'users', uid),
      // Los cambios de metadatos hacen falta: distinguen «no hay espacio» de «aún no lo sé».
      { includeMetadataChanges: true },
      (snap) => {
        const spaceId = (snap.data()?.spaceId as string | undefined) ?? null
        if (!spaceId) {
          current = null
          stopSpace()
          // Ya se sabía que no hay espacio: perder la red no debe borrar lo que se está escribiendo.
          if (snap.metadata.fromCache && session.get().status === 'no-space') return
          session.set(snap.metadata.fromCache ? { status: 'unreachable' } : { status: 'no-space', uid, email })
        } else if (spaceId !== current) {
          current = spaceId
          watchSpace(spaceId)
        }
      },
      () => session.set({ status: 'unreachable' }),
    )
  })

  return () => {
    stopAuth()
    stopUser()
    stopSpace()
  }
}
