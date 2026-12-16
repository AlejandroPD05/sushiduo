import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { add, count, expectScore, finish, pair, phone, startDuel, type Pair } from './helpers'

const SIZES = {
  'móvil pequeño': [320, 568],
  móvil: [390, 844],
  'móvil apaisado': [844, 390],
  tableta: [820, 1180],
  escritorio: [1440, 900],
} as const

const SECTIONS = ['Recuerdos', 'Marcador', 'Nosotros', 'Duelo'] as const

async function accessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect.soft(violations.map(({ id, nodes }) => `${where}: ${id} en ${nodes.map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([])
}

/** Nada se sale por los lados y los botones visibles se pueden tocar. */
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth) found.push('la página se desplaza en horizontal')
    for (const element of document.querySelectorAll<HTMLElement>('button, main a, nav a, main input:not([type=radio])')) {
      const { left, right, width, height } = element.getBoundingClientRect()
      if (!width || element.closest('ol, p, dd, .skip')) continue
      const name = element.getAttribute('aria-label') ?? element.textContent
      if (left < -1 || right > innerWidth + 1) found.push(`${name} se corta`)
      if (height < 32) found.push(`${name} mide ${Math.round(height)} px de alto`)
    }
    return found
  })
  expect.soft(problems, where).toEqual([])
}

/** En el duelo, todos los mandos y las dos cifras caben sin desplazarse ni pisarse. */
async function arenaFits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const main = document.querySelector('main')!.getBoundingClientRect()
    const box = (element: Element) => element.getBoundingClientRect()
    const parts = [...document.querySelectorAll('main button, [data-testid^=count]')]
    const found = parts.filter((part) => box(part).top < main.top - 1 || box(part).bottom > main.bottom + 1).map((part) => `${part.getAttribute('aria-label') ?? part.textContent} queda fuera`)
    parts.forEach((a, i) =>
      parts.slice(i + 1).forEach((b) => {
        const [p, q] = [box(a), box(b)]
        const x = Math.min(p.right, q.right) - Math.max(p.left, q.left)
        const y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
        if (x > 2 && y > 2) found.push(`${a.textContent || a.getAttribute('aria-label')} pisa ${b.textContent || b.getAttribute('aria-label')}`)
      }),
    )
    return found
  })
  expect.soft(problems, where).toEqual([])
}

test.describe('con una pareja y un duelo hecho', () => {
  test.describe.configure({ mode: 'serial' })
  let both: Pair
  const errors: string[] = []

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000)
    both = await pair(browser)
    both.ana.on('pageerror', (error) => errors.push(error.message))
    both.ana.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('ERR_INTERNET_DISCONNECTED')) errors.push(message.text())
    })
    await startDuel(both, 'Un restaurante con el nombre larguísimo, centro')
    await add(both.ana, 'Ana', 11)
    await add(both.leo, 'Leo', 6)
    await expectScore(both, 11, 6)
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`duelo en todos los tamaños (${scheme})`, async () => {
      const { ana } = both
      await ana.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      for (const [name, [width, height]] of Object.entries(SIZES)) {
        await ana.setViewportSize({ width, height })
        await ana.waitForTimeout(250)
        await fits(ana, `duelo, ${name}`)
        await arenaFits(ana, `duelo, ${name}`)
        await accessible(ana, `duelo, ${name}, ${scheme}`)
      }
    })
  }

  test('las cuatro secciones en todos los tamaños y temas', async () => {
    test.setTimeout(180_000)
    const { ana } = both
    await finish(ana)
    await expect(ana.getByRole('heading', { name: '¡Has ganado!' })).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await ana.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      for (const [name, [width, height]] of Object.entries(SIZES)) {
        await ana.setViewportSize({ width, height })
        for (const section of SECTIONS) {
          await ana.getByRole('link', { name: section, exact: true }).click()
          await ana.waitForTimeout(200)
          await fits(ana, `${section}, ${name}`)
          if (name === 'móvil' || name === 'escritorio') await accessible(ana, `${section}, ${name}, ${scheme}`)
        }
      }
    }
  })

  test('detalle accesible y recorrible con el teclado', async () => {
    const { ana } = both
    await ana.setViewportSize({ width: 390, height: 844 })
    await ana.getByRole('link', { name: 'Recuerdos', exact: true }).click()
    await ana.locator('main li a').first().focus()
    await ana.keyboard.press('Enter')
    await expect(ana.getByRole('heading', { name: 'Ganó Ana por 5 piezas' })).toBeVisible()
    const chart = ana.getByRole('slider')
    await chart.focus()
    await ana.keyboard.press('Home')
    await expect(chart).toHaveAttribute('aria-valuetext', /Ana 0, Leo 0/)
    await ana.keyboard.press('ArrowRight')
    await expect(chart).toHaveAttribute('aria-valuetext', /Ana 1, Leo 0/)
    await fits(ana, 'detalle')
    await accessible(ana, 'detalle')
  })

  test('una dirección que no existe lo dice', async () => {
    await both.ana.goto('/nada')
    await expect(both.ana.getByRole('heading', { name: 'Esta página no existe' })).toBeVisible()
    await both.ana.goto('/recuerdos/no-existe-este-id')
    await expect(both.ana.getByRole('heading', { name: 'Este recuerdo no existe' })).toBeVisible()
  })

  test('sin errores en la consola', () => {
    expect(errors).toEqual([])
  })
})

test('la entrada y la espera son accesibles', async ({ browser }) => {
  const page = await phone(browser, { reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Crear cuenta' }).waitFor()
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height })
    await fits(page, `entrada, ${name}`)
    await accessible(page, `entrada, ${name}`)
  }
})

test('PWA: se instala y arranca sin red', async ({ browser, request }) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as { display: string; icons: { src: string; purpose?: string }[] }
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true)
  for (const { src } of manifest.icons) expect((await request.get(src)).headers()['content-type']).toBe('image/png')

  const page = await phone(browser)
  await page.goto('/')
  const client = await page.context().newCDPSession(page)
  const { installabilityErrors } = await client.send('Page.getInstallabilityErrors')
  // El navegador de pruebas abre ventanas de incógnito; es el único impedimento admitido.
  expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')).toEqual([])
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
})

test('con movimiento reducido el duelo funciona igual', async ({ browser }) => {
  const both = await pair(browser, { reducedMotion: 'reduce' })
  await startDuel(both)
  await add(both.ana, 'Ana', 10)
  await expect(count(both.leo, 'rival')).toHaveAttribute('data-value', '10')
  await expect(both.ana.getByText('¡10 piezas!')).toBeVisible()
})
