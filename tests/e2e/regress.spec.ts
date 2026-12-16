import { expect, test, type Page } from '@playwright/test'
import { add, count, expectScore, pair, phone, register, startDuel } from './helpers'

const focused = (page: Page) => page.evaluate(() => document.activeElement?.tagName)
const FIRESTORE = /:8080\//

test('dos pestañas: el marcador no retrocede ni se atribuye a la otra persona', async ({ browser }) => {
  const both = await pair(browser)
  await startDuel(both)
  const second = await both.ana.context().newPage()
  await second.goto('/')
  await expect(second.getByText('Al día')).toBeVisible()
  await second.evaluate(() => {
    const log = { values: [] as number[], toasts: [] as string[] }
    Object.assign(window, { log })
    new MutationObserver(() => {
      const value = Number(document.querySelector('[data-testid=count-mine]')?.getAttribute('data-value'))
      if (log.values.at(-1) !== value) log.values.push(value)
      if (/te ha (sumado|quitado)/.test(document.body.innerText)) log.toasts.push(document.body.innerText)
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  await add(both.ana, 'Ana', 12)
  await expect(count(second, 'mine')).toHaveAttribute('data-value', '12')
  await expect(second.getByText('Al día')).toBeVisible()
  const { values, toasts } = await second.evaluate(() => (window as unknown as { log: { values: number[]; toasts: string[] } }).log)
  expect(values).toEqual([...values].sort((x, y) => x - y))
  expect(toasts).toEqual([])

  // Y cuando sí es la otra persona, se dice.
  await add(both.leo, 'Ana', 1)
  await expect(second.getByText('Leo te ha sumado una pieza.')).toBeVisible()

  // Cerrar sesión en una pestaña no deja inservible la otra.
  await both.ana.getByRole('link', { name: 'Nosotros' }).click()
  await both.ana.getByRole('button', { name: 'Cerrar sesión' }).click()
  await both.ana.getByRole('dialog').getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(second.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
  await expect(both.ana.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
  await second.getByLabel('Correo').fill(`prueba-tab-${Date.now().toString(36)}@example.com`)
  await second.getByLabel('Contraseña').fill('solo-emulador-1')
  await second.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(second.getByLabel('Tu nombre')).toBeVisible()
})

test('si entra una pieza mientras se confirma, vuelve a preguntar', async ({ browser }) => {
  const both = await pair(browser, { serviceWorkers: 'block' })
  await startDuel(both)
  const { ana, leo } = both
  // El envío de Ana se queda esperando hasta que Leo ha sumado.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await ana.context().route(/documents:commit/, async (route) => {
    await held
    await route.continue()
  })
  await add(ana, 'Ana', 1)
  await ana.getByRole('button', { name: 'Terminar', exact: true }).click()
  await expect(ana.getByText('Ganaría Ana por 1 pieza.')).toBeVisible()
  await expect(ana.getByRole('button', { name: 'Seguir comiendo' })).toBeFocused()
  await ana.getByRole('button', { name: 'Terminar y guardar' }).click()
  await add(leo, 'Leo', 2)
  await expect(leo.getByText('Al día')).toBeVisible()
  release()
  await expect(ana.getByRole('alert')).toBeVisible()
  await expect(ana.getByText('Ganaría Leo por 1 pieza.')).toBeVisible()
  await expectScore(both, 1, 2)
})

test('con red pero sin servidor no dice que está al día', async ({ browser }) => {
  const both = await pair(browser)
  await startDuel(both)
  const { ana, leo } = both
  await add(ana, 'Ana', 3)
  await expectScore(both, 3, 0)
  await ana.context().route(FIRESTORE, (route) => route.abort())
  await ana.reload()
  await expect(count(ana, 'mine')).toHaveAttribute('data-value', '3')
  await add(leo, 'Leo', 4)
  await ana.waitForTimeout(3000)
  await expect(ana.getByText('Al día')).toHaveCount(0)
  await expect(ana.getByText('Conectando')).toBeVisible()
  await ana.getByRole('button', { name: 'Terminar', exact: true }).click()
  await expect(ana.getByRole('button', { name: 'Terminar y guardar' })).toBeDisabled()
  await ana.keyboard.press('Escape')
  await ana.context().unroute(FIRESTORE)
  await expect(count(ana, 'rival')).toHaveAttribute('data-value', '4', { timeout: 45_000 })
  await expect(ana.getByText('Al día')).toBeVisible()
})

test('invitaciones defectuosas y red que se cae al registrarse', async ({ browser }) => {
  const page = await phone(browser)
  await page.goto('/unirse/ABCD2345%25')
  await expect(page.getByText('El enlace de invitación no es válido. Pide uno nuevo.')).toBeVisible()
  await register(page)
  await page.getByLabel('Tu nombre').fill('Eva')
  await page.context().setOffline(true)
  await page.waitForTimeout(2500)
  await expect(page.getByLabel('Tu nombre')).toHaveValue('Eva')
  await page.context().setOffline(false)
  await page.getByRole('button', { name: 'Crear nuestro espacio' }).click()
  await expect(page.getByRole('heading', { name: 'Eva, falta tu rival' })).toBeVisible()

  await page.goto('/unirse/ABCD2345')
  await page.getByRole('button', { name: 'Unirme' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Ese código no existe/)
})

test('escritorio: la rueda desplaza tras navegar, y el foco no se pierde', async ({ browser }) => {
  const both = await pair(browser, { viewport: { width: 1100, height: 500 }, isMobile: false, hasTouch: false })
  const { ana } = both
  const top = () => ana.locator('#contenido').evaluate((main) => main.scrollTop)
  for (const name of ['Nosotros', 'Recuerdos', 'Nosotros']) {
    await ana.getByRole('navigation').getByRole('link', { name }).click()
    if (name !== 'Nosotros') continue
    await ana.getByRole('heading', { name: 'Nosotros' }).waitFor()
    await ana.mouse.move(700, 300)
    for (let i = 0; i < 8; i++) await ana.mouse.wheel(0, 120)
    await expect.poll(top).toBeGreaterThan(200)
  }
  await ana.getByRole('navigation').getByRole('link', { name: 'Duelo' }).click()
  await ana.getByRole('button', { name: 'Empezar duelo' }).focus()
  await ana.keyboard.press('Enter')
  await expect(count(ana, 'mine')).toBeVisible()
  expect(await focused(ana)).toBe('MAIN')

  await ana.getByRole('button', { name: 'Añadir restaurante' }).click()
  const field = ana.getByRole('dialog').getByLabel('Restaurante')
  await field.fill('Sakura')
  const panel = (await ana.getByRole('dialog').boundingBox())!
  await ana.mouse.click(panel.x + 10, panel.y + panel.height / 2)
  await expect(field).toHaveValue('Sakura')
})

test('una sección que no carga no se lleva por delante el contador', async ({ browser }) => {
  const both = await pair(browser, { serviceWorkers: 'block' })
  await startDuel(both)
  const { ana } = both
  await ana.context().route(/assets\/Stats-/, (route) => route.abort())
  await ana.context().setOffline(true)
  await ana.getByRole('navigation').getByRole('link', { name: 'Marcador' }).click()
  await expect(ana.getByRole('heading', { name: 'No se ha podido abrir esta sección' })).toBeVisible()
  await ana.getByRole('navigation').getByRole('link', { name: 'Duelo' }).click()
  await add(ana, 'Ana', 2)
  await expect(count(ana, 'mine')).toHaveAttribute('data-value', '2')
})
