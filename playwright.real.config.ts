import { readFileSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

/**
 * `npm run test:real`: un duelo completo en la app publicada.
 * Con `PRUEBA_LOCAL=1` hace lo mismo contra los emuladores, para probar la propia prueba.
 */
const local = process.env.PRUEBA_LOCAL === '1'
const project = local
  ? 'demo-sushiduo'
  : (JSON.parse(readFileSync('.firebaserc', 'utf8')) as { projects: { default: string } }).projects.default

export default defineConfig({
  testDir: 'tests/real',
  metadata: { local, project },
  timeout: 240_000,
  expect: { timeout: 30_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    ...devices['Pixel 7'],
    baseURL: local ? 'http://localhost:5181' : `https://${project}.web.app`,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    // Un rastro guardaría las contraseñas.
    trace: 'off',
  },
  webServer: local
    ? { command: 'npx vite preview --outDir dist-e2e --port 5181 --strictPort --host localhost', url: 'http://localhost:5181' }
    : undefined,
})
