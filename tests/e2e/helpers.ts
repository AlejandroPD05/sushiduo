import { randomUUID } from 'node:crypto'
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'

let sequence = 0
/** Para cuentas de usar y tirar. Distinta en cada ejecución y nunca se guarda. */
const PASSWORD = randomUUID()

export async function phone(browser: Browser, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext(options)
  return context.newPage()
}

export async function register(page: Page, path = '/') {
  const email = `prueba-${Date.now().toString(36)}-${sequence++}@example.com`
  await page.goto(path)
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  return { email, password: PASSWORD }
}

export interface Pair {
  ana: Page
  leo: Page
}

/** Dos teléfonos emparejados por el camino real: registro, espacio, código y unión. */
export async function pair(browser: Browser, options: BrowserContextOptions = {}): Promise<Pair> {
  const ana = await phone(browser, options)
  const leo = await phone(browser, options)
  await register(ana)
  await ana.getByLabel('Tu nombre').fill('Ana')
  await ana.getByRole('button', { name: 'Crear nuestro espacio' }).click()
  const code = (await ana.getByTestId('invite-code').innerText()).replace(/\s/g, '')

  await register(leo, `/unirse/${code}`)
  await leo.getByLabel('Tu nombre').fill('Leo')
  await leo.getByRole('radio', { name: 'Maki', exact: true }).check({ force: true })
  await leo.getByRole('button', { name: 'Unirme' }).click()
  await expect(leo.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
  await expect(ana.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
  return { ana, leo }
}

export async function startDuel({ ana, leo }: Pair, restaurant = '') {
  if (restaurant) await ana.getByLabel('Restaurante (opcional)').fill(restaurant)
  await ana.getByRole('button', { name: 'Empezar duelo' }).click()
  await expect(ana.getByTestId('count-mine')).toBeVisible()
  await expect(leo.getByTestId('count-mine')).toBeVisible()
}

export const count = (page: Page, whose: 'mine' | 'rival') => page.getByTestId(`count-${whose}`)

export async function expectScore({ ana, leo }: Pair, a: number, l: number) {
  await expect(count(ana, 'mine')).toHaveAttribute('data-value', String(a))
  await expect(count(ana, 'rival')).toHaveAttribute('data-value', String(l))
  await expect(count(leo, 'mine')).toHaveAttribute('data-value', String(l))
  await expect(count(leo, 'rival')).toHaveAttribute('data-value', String(a))
}

/** Pulsaciones rápidas pero humanas: por encima del filtro de rebotes. */
export async function add(page: Page, name: string, times: number) {
  const button = page.getByRole('button', { name: `+1 pieza a ${name}` })
  for (let i = 0; i < times; i++) await button.click({ delay: 10 }).then(() => page.waitForTimeout(75))
}

export async function finish(page: Page) {
  await page.getByRole('button', { name: 'Terminar', exact: true }).click()
  await page.getByRole('button', { name: 'Terminar y guardar' }).click()
}
