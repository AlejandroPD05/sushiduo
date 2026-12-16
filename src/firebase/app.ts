import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

const env = import.meta.env
export const usingEmulators = env.VITE_USE_EMULATORS === 'true'

const config = usingEmulators
  ? { apiKey: 'demo', projectId: 'demo-sushiduo', appId: 'demo', authDomain: 'localhost' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    }

const VARIABLES = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  appId: 'VITE_FIREBASE_APP_ID',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
} as const

/** Variables que faltan. Si hay alguna, la app lo dice y no intenta aparentar que funciona. */
export const missingConfig = (Object.keys(VARIABLES) as (keyof typeof VARIABLES)[])
  .filter((key) => !config[key])
  .map((key) => VARIABLES[key])

export interface Backend {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

let backend: Backend | null = null

/** Las escrituras la esperan: sin el token, App Check rechazaría la primera. */
export let appCheckReady: Promise<void> = Promise.resolve()

export function getBackend(): Backend {
  if (backend) return backend
  const app = initializeApp(config as Record<string, string>)

  if (!usingEmulators && env.VITE_RECAPTCHA_SITE_KEY) {
    // App Check va en su propio fragmento: sin clave configurada no se descarga.
    appCheckReady = import('./appCheck')
      .then(({ startAppCheck }) => startAppCheck(app, env.VITE_RECAPTCHA_SITE_KEY!))
      .catch((error: unknown) => console.error('App Check no ha arrancado', error))
  }

  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  })

  if (usingEmulators) {
    const host = location.hostname
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true })
    connectFirestoreEmulator(db, host, 8080)
  }

  backend = { app, auth, db }
  return backend
}
