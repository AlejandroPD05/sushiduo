import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, terminate, type Firestore } from 'firebase/firestore'
import { initializeApp as initializeAdmin } from 'firebase-admin/app'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'
import type { Api } from '../../shared/api'
import { AppError } from '../../shared/errors'
import type { OpInput, Seat } from '../../shared/types'
import { createWrites } from '../../src/firebase/writes'

export const PROJECT = 'demo-sushiduo'
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
export const admin = adminFirestore(initializeAdmin({ projectId: PROJECT }, 'admin'))

let sequence = 0
export const newId = (prefix = 'op') => `${prefix}-${Date.now().toString(36)}-${(sequence++).toString(36).padStart(8, '0')}`

export interface Client {
  app: FirebaseApp
  db: Firestore
  uid: string
  call<K extends keyof Api>(name: K, input: Api[K][0]): Promise<Api[K][1]>
  close(): Promise<void>
}

const open: Client[] = []

/** Un «teléfono»: app de Firebase propia contra los emuladores. */
export async function client(signedIn = true): Promise<Client> {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo', appId: 'demo' }, newId('app'))
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  const writes = createWrites(db, () => auth.currentUser?.uid ?? null)
  const uid = signedIn
    ? (await createUserWithEmailAndPassword(auth, `${newId('user')}@example.com`, 'secreta-123')).user.uid
    : ''
  const self: Client = {
    app,
    db,
    uid,
    call: (name, input) => writes[name](input),
    close: async () => {
      await terminate(db)
      await deleteApp(app)
    },
  }
  open.push(self)
  return self
}

export async function closeClients() {
  await Promise.all(open.splice(0).map((item) => item.close()))
}

/** Motivo estable del fallo, o `null` si la escritura funcionó. */
export async function reasonOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : ((error as { code?: string }).code ?? String(error))
  }
}

export async function couple() {
  const [ana, leo] = await Promise.all([client(), client()])
  const { spaceId } = await ana.call('createSpace', { name: 'Ana', avatar: 'nigiri' })
  const code = await inviteCode(spaceId)
  await leo.call('joinSpace', { code, name: 'Leo', avatar: 'maki' })
  return { ana, leo, spaceId }
}

export async function inviteCode(spaceId: string): Promise<string> {
  return (await admin.doc(`spaces/${spaceId}`).get()).data()!.invite.code
}

export async function duel() {
  const pair = await couple()
  const { competitionId } = await pair.ana.call('startCompetition', { id: newId('duelo'), restaurant: null })
  return { ...pair, competitionId }
}

export const inc = (seat: Seat): OpInput => ({ id: newId(), type: 'inc', seat, clientAt: Date.now() })
export const dec = (seat: Seat): OpInput => ({ id: newId(), type: 'dec', seat, clientAt: Date.now() })
export const undo = (targetId: string): OpInput => ({ id: newId(), type: 'undo', targetId, clientAt: Date.now() })
