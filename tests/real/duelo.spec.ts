import { expect, test, type Page } from '@playwright/test'
import { add, count, expectScore, finish, pair, phone, register, startDuel } from '../e2e/helpers'
import { createCleaner } from './limpieza'

test('un duelo completo entre dos personas, y una tercera que no entra', async ({ browser }, info) => {
  const cleaner = createCleaner(info.config.metadata as { project: string; local: boolean })
  const errors: string[] = []
  const open = browser.newContext.bind(browser)
  // Cada teléfono nuevo queda vigilado desde antes de crear su cuenta.
  browser.newContext = async (options) => {
    const context = await open(options)
    context.on('page', (page: Page) => {
      cleaner.watch(page)
      page.on('pageerror', (error) => errors.push(error.message))
    })
    return context
  }

  try {
    const both = await test.step('emparejar', () => pair(browser))
    const { ana, leo } = both

    await test.step('una tercera persona no entra', async () => {
      const otra = await phone(browser)
      await register(otra, '/unirse/ABCD2345')
      await otra.getByLabel('Tu nombre').fill('Otra')
      await otra.getByRole('button', { name: 'Unirme' }).click()
      await expect(otra.getByText('Ese código no existe, ya se usó o ha caducado.')).toBeVisible()
    })

    await test.step('contar los dos a la vez', async () => {
      await startDuel(both, 'Prueba')
      await Promise.all([add(ana, 'Ana', 12), add(leo, 'Leo', 9)])
      await expectScore(both, 12, 9)
      await Promise.all([add(ana, 'Leo', 5), add(leo, 'Leo', 5)])
      await expectScore(both, 12, 19)
      await expect(ana.getByText('Al día')).toBeVisible()
    })

    await test.step('quitar y deshacer', async () => {
      await ana.getByRole('button', { name: 'Quitar una pieza a Ana' }).click()
      await expectScore(both, 11, 19)
      await ana.getByRole('button', { name: 'Deshacer mi última operación' }).click()
      await expectScore(both, 12, 19)
    })

    await test.step('contar sin conexión y enviarlo al volver', async () => {
      await ana.context().setOffline(true)
      await add(ana, 'Ana', 10)
      await expect(ana.getByText('10 sin enviar')).toBeVisible()
      await expect(count(leo, 'rival')).toHaveAttribute('data-value', '12')
      await ana.context().setOffline(false)
      await expectScore(both, 22, 19)
    })

    await test.step('terminar, reabrir y corregir', async () => {
      await finish(ana)
      await expect(ana.getByRole('heading', { name: '¡Has ganado!' })).toBeVisible()
      await expect(leo.getByRole('heading', { name: 'Gana Ana' })).toBeVisible()
      await leo.getByRole('button', { name: 'Ver el recuerdo' }).click()
      await expect(leo.getByRole('heading', { name: 'Ganó Ana por 3 piezas' })).toBeVisible()
      await leo.getByRole('button', { name: 'Reabrir este duelo' }).click()
      await leo.getByRole('button', { name: 'Reabrir', exact: true }).click()
      await expectScore(both, 22, 19)
      await add(leo, 'Leo', 3)
      await expectScore(both, 22, 22)
      await finish(leo)
      await expect(ana.getByRole('heading', { name: 'Empate' })).toBeVisible()
    })

    await test.step('el historial y las estadísticas lo recogen', async () => {
      await leo.getByRole('link', { name: 'Recuerdos' }).click()
      await expect(leo.locator('main li a')).toHaveCount(1)
      await leo.getByRole('link', { name: 'Marcador' }).click()
      await expect(leo.getByRole('row', { name: /Piezas en total/ })).toHaveText(/22\s*22/)
    })
    expect(errors).toEqual([])
  } finally {
    const { accounts, paths, problems } = await cleaner.clean()
    console.log(`Limpieza: ${accounts} cuentas y ${paths.length} documentos (con su contenido) borrados.`)
    if (problems.length) console.error(`Queda por borrar a mano en la consola de Firebase:\n- ${problems.join('\n- ')}`)
    expect(problems).toEqual([])
  }
})
