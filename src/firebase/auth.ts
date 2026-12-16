import { FirebaseError } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth'
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore'
import { getBackend } from './app'

export const signIn = (email: string, password: string) =>
  signInWithEmailAndPassword(getBackend().auth, email.trim(), password)

export const signUp = (email: string, password: string) =>
  createUserWithEmailAndPassword(getBackend().auth, email.trim(), password)

export async function resetPassword(email: string) {
  const { auth } = getBackend()
  auth.languageCode = 'es'
  await sendPasswordResetEmail(auth, email.trim())
}

/** Se está cerrando sesión aquí: la página se recarga enseguida y no debe ofrecer el formulario de entrada. */
export const leaving = { now: false }

/** Cierra sesión y borra la copia local: el teléfono no debe conservar los datos del espacio. */
export async function signOut() {
  const { auth, db } = getBackend()
  leaving.now = true
  try {
    await firebaseSignOut(auth)
    await terminate(db)
    await clearIndexedDbPersistence(db)
  } finally {
    location.replace('/')
  }
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'El correo o la contraseña no coinciden.',
  'auth/user-not-found': 'El correo o la contraseña no coinciden.',
  'auth/wrong-password': 'El correo o la contraseña no coinciden.',
  'auth/email-already-in-use': 'Ese correo ya tiene cuenta. Prueba a entrar.',
  'auth/invalid-email': 'Ese correo no parece válido.',
  'auth/missing-email': 'Escribe tu correo.',
  'auth/missing-password': 'Escribe tu contraseña.',
  'auth/weak-password': 'La contraseña necesita al menos 8 caracteres.',
  'auth/password-does-not-meet-requirements': 'La contraseña necesita al menos 8 caracteres.',
  'auth/too-many-requests': 'Demasiados intentos seguidos. Espera unos minutos.',
  'auth/network-request-failed': 'No hay conexión. Comprueba la red y vuelve a probar.',
  'auth/user-disabled': 'Esta cuenta está desactivada.',
  'auth/operation-not-allowed': 'El acceso con correo no está activado en Firebase.',
}

export function authMessage(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : ''
  return MESSAGES[code] ?? 'No hemos podido entrar. Vuelve a probar.'
}
