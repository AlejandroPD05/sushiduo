import { defineConfig, devices } from '@playwright/test'

/** Se ejecuta con `npm run test:e2e`: compila en modo emulador y arranca Firebase en local. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // Los emuladores son compartidos: de una en una.
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5181',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'movil', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npx vite preview --outDir dist-e2e --port 5181 --strictPort --host localhost',
    url: 'http://localhost:5181',
    reuseExistingServer: true,
  },
})
