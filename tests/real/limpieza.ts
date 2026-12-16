import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Page } from '@playwright/test'

const run = promisify(execFile)

interface Account {
  uid: string
  token: string
  /** `…/accounts:signUp?key=…`, para borrar la cuenta en el mismo sitio donde se creó. */
  url: string
}

/** Apunta las cuentas que se crean durante la prueba y borra esas, y nada más. */
export function createCleaner({ project, local }: { project: string; local: boolean }) {
  const accounts: Account[] = []
  const pending: Promise<void>[] = []
  const documents = `${local ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com'}/v1/projects/${project}/databases/(default)/documents`

  async function readDoc(path: string, token: string) {
    const response = await fetch(`${documents}/${path}`, { headers: { authorization: `Bearer ${token}` } })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`No se ha podido leer ${path}: ${response.status}`)
    return ((await response.json()) as { fields: Record<string, { stringValue?: string; mapValue?: { fields: { code: { stringValue: string } } } }> }).fields
  }

  /** Con la sesión de Firebase de quien lanza la prueba: las reglas no dejan borrar un duelo a nadie. */
  async function erase(path: string) {
    if (!/^(users|spaces|invites)\/[A-Za-z0-9_-]{8,40}$/.test(path)) throw new Error(`Ruta inesperada: ${path}`)
    await run(process.execPath, ['node_modules/firebase-tools/lib/bin/firebase.js', 'firestore:delete', path, '--recursive', '--force', '--project', project, '--non-interactive'], {
      env: local ? { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' } : process.env,
    })
  }

  return {
    watch(page: Page) {
      page.on('response', (response) => {
        if (!response.url().includes('/accounts:signUp') || !response.ok() || response.request().method() !== 'POST') return
        pending.push(
          response.json().then((body: { localId: string; idToken: string }) => {
            accounts.push({ uid: body.localId, token: body.idToken, url: response.url() })
          }),
        )
      })
    },

    /** Devuelve lo borrado; si algo falla sigue con lo demás y lo dice al final. */
    async clean() {
      const problems: string[] = []
      const attempt = async (what: string, action: () => Promise<void>) => {
        try {
          await action()
        } catch (error) {
          problems.push(`${what}: ${(error as Error).message.slice(0, 300)}`)
        }
      }
      for (const result of await Promise.allSettled(pending)) {
        if (result.status === 'rejected') problems.push(`Cuenta sin identificar: ${result.reason}`)
      }

      const paths = new Set<string>()
      for (const { uid, token } of accounts) {
        await attempt(uid, async () => {
          const spaceId = (await readDoc(`users/${uid}`, token))?.spaceId?.stringValue
          if (!spaceId) return
          const code = (await readDoc(`spaces/${spaceId}`, token))?.invite?.mapValue?.fields.code.stringValue
          if (code) paths.add(`invites/${code}`)
          paths.add(`spaces/${spaceId}`)
          paths.add(`users/${uid}`)
        })
      }
      for (const path of paths) await attempt(path, () => erase(path))

      for (const { uid, token, url } of accounts) {
        await attempt(`cuenta ${uid}`, async () => {
          const body = JSON.stringify({ idToken: token })
          const post = (action: string) =>
            fetch(url.replace(':signUp', action), { method: 'POST', headers: { 'content-type': 'application/json' }, body })
          const response = await post(':delete')
          if (!response.ok) throw new Error(`no se ha borrado (${response.status})`)
          if ((await post(':lookup')).ok) throw new Error('sigue existiendo')
        })
      }
      return { accounts: accounts.length, paths: [...paths], problems }
    },
  }
}
