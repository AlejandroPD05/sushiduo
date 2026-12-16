import { expect, test } from '@playwright/test'
import { add, count, expectScore, finish, pair, phone, register, startDuel, type Pair } from './helpers'

test.describe('de la invitación al recuerdo', () => {
  test.describe.configure({ mode: 'serial' })
  let both: Pair
  let code: string

  test('dos personas comparten un espacio y la tercera no entra', async ({ browser }) => {
    const ana = await phone(browser)
    await register(ana)
    await ana.getByRole('button', { name: 'Crear nuestro espacio' }).click()
    await expect(ana.getByText('Escribe cómo te llamas.')).toBeVisible()
    await ana.getByLabel('Tu nombre').fill('Ana')
    await ana.getByRole('button', { name: 'Crear nuestro espacio' }).click()
    await expect(ana.getByRole('heading', { name: 'Ana, falta tu rival' })).toBeVisible()
    code = (await ana.getByTestId('invite-code').innerText()).replace(/\s/g, '')
    expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{8}$/)

    const leo = await phone(browser)
    await register(leo, `/unirse/${code}`)
    await expect(leo.getByLabel('Código de invitación')).toHaveValue(new RegExp(code.slice(0, 4)))
    await leo.getByLabel('Tu nombre').fill('Leo')
    await leo.getByRole('button', { name: 'Unirme' }).click()
    await expect(leo.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
    await expect(ana.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
    both = { ana, leo }

    const intruso = await phone(browser)
    await register(intruso, `/unirse/${code}`)
    await intruso.getByLabel('Tu nombre').fill('Otra')
    await intruso.getByRole('button', { name: 'Unirme' }).click()
    await expect(intruso.getByText('Ese código no existe, ya se usó o ha caducado.')).toBeVisible()
    await intruso.context().close()
  })

  test('pulsaciones rápidas y simultáneas, sin perder ni duplicar', async () => {
    await startDuel(both, 'Sakura')
    await expect(both.leo.getByText('Sakura')).toBeVisible()
    await expect(both.ana.getByRole('button', { name: 'Quitar una pieza a Ana' })).toBeDisabled()

    await Promise.all([add(both.ana, 'Ana', 12), add(both.leo, 'Leo', 9)])
    await expectScore(both, 12, 9)

    // Los dos a la vez sobre el mismo contador.
    await Promise.all([add(both.ana, 'Leo', 5), add(both.leo, 'Leo', 5)])
    await expectScore(both, 12, 19)
    await expect(both.leo.getByText('Ganas por 7')).toBeVisible()
    await expect(both.ana.getByText('Al día')).toBeVisible()
  })

  test('un doble toque accidental cuenta una sola vez', async () => {
    const before = Number(await count(both.ana, 'mine').getAttribute('data-value'))
    await both.ana.getByRole('button', { name: '+1 pieza a Ana' }).evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
    await expectScore(both, before + 1, 19)
  })

  test('deshacer devuelve lo propio aunque el otro haya seguido', async () => {
    await add(both.leo, 'Leo', 1)
    await expectScore(both, 13, 20)
    await both.ana.getByRole('button', { name: 'Deshacer mi última operación' }).click()
    await expectScore(both, 12, 20)
  })

  test('el teclado cuenta, y mantener la tecla no dispara piezas', async () => {
    const { ana } = both
    await ana.getByRole('button', { name: '+1 pieza a Ana' }).focus()
    await ana.keyboard.press('Enter')
    await expectScore(both, 13, 20)
    await ana.keyboard.down('Enter')
    for (let i = 0; i < 5; i++) await ana.keyboard.down('Enter')
    await ana.keyboard.up('Enter')
    await expectScore(both, 14, 20)
  })

  test('sin conexión se sigue contando, sobrevive a recargar y se envía al volver', async () => {
    const { ana, leo } = both
    await ana.waitForFunction(() => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true))
    await ana.reload()
    await expect(count(ana, 'mine')).toHaveAttribute('data-value', '14')
    await ana.context().setOffline(true)
    await add(ana, 'Ana', 3)
    await expect(ana.getByText('3 sin enviar')).toBeVisible()
    await expect(count(leo, 'rival')).toHaveAttribute('data-value', '14')

    // La app se cierra del todo y se vuelve a abrir todavía sin red.
    await ana.reload()
    await expect(count(ana, 'mine')).toHaveAttribute('data-value', '17')
    await expect(ana.getByText('3 sin enviar')).toBeVisible()
    await ana.getByRole('button', { name: 'Terminar', exact: true }).click()
    await expect(ana.getByRole('button', { name: 'Terminar y guardar' })).toBeDisabled()
    await ana.keyboard.press('Escape')

    await ana.context().setOffline(false)
    await expectScore(both, 17, 20)
    await expect(ana.getByText('Al día')).toBeVisible()
  })

  test('terminar cierra el duelo en los dos teléfonos', async () => {
    await finish(both.ana)
    await expect(both.ana.getByRole('heading', { name: 'Gana Leo' })).toBeVisible()
    await expect(both.leo.getByRole('heading', { name: '¡Has ganado!' })).toBeVisible()
    await both.leo.getByRole('button', { name: 'Ver el recuerdo' }).click()
    await expect(both.leo.getByRole('heading', { name: 'Ganó Leo por 3 piezas' })).toBeVisible()
    await expect(both.leo.getByRole('slider', { name: 'Marcador a lo largo de la comida' })).toHaveAttribute('aria-valuetext', /Ana 17, Leo 20/)
  })

  test('el último duelo se puede reabrir y corregir', async () => {
    const { ana, leo } = both
    await leo.getByRole('button', { name: 'Reabrir este duelo' }).click()
    await leo.getByRole('button', { name: 'Reabrir', exact: true }).click()
    await expectScore(both, 17, 20)
    await add(ana, 'Ana', 3)
    await expectScore(both, 20, 20)
    await finish(leo)
    await expect(ana.getByRole('heading', { name: 'Empate' })).toBeVisible()
  })

  test('recuerdos y marcador salen de los duelos reales', async () => {
    const { ana, leo } = both
    await ana.getByRole('button', { name: 'Volver al inicio' }).click()
    await leo.getByRole('button', { name: 'Volver al inicio' }).click()
    await expect(ana.getByText('La última vez empatasteis.')).toBeVisible()
    await startDuel(both)
    await add(ana, 'Ana', 2)
    await expectScore(both, 2, 0)
    await finish(ana)
    await expect(leo.getByRole('heading', { name: 'Gana Ana' })).toBeVisible()

    await leo.getByRole('link', { name: 'Recuerdos' }).click()
    await expect(leo.locator('main li a')).toHaveCount(2)
    await leo.getByRole('link', { name: 'Marcador' }).click()
    await expect(leo.getByText('Ana va por delante tras 2 duelos, uno en empate.')).toBeVisible()
    await expect(leo.getByRole('row', { name: /Piezas en total/ })).toHaveText(/22\s*20/)
    await expect(leo.getByRole('row', { name: /Media por duelo/ })).toHaveText(/11\s*10/)
  })

  test('un duelo a cero se descarta y no deja recuerdo', async () => {
    const { ana, leo } = both
    await ana.getByRole('button', { name: 'Volver al inicio' }).click()
    await leo.getByRole('link', { name: 'Duelo' }).click()
    await leo.getByRole('button', { name: 'Volver al inicio' }).click()
    await startDuel(both)
    await ana.getByRole('button', { name: 'Terminar', exact: true }).click()
    await ana.getByRole('button', { name: 'Descartar' }).click()
    await expect(ana.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
    await expect(leo.getByRole('button', { name: 'Empezar duelo' })).toBeVisible()
    await ana.getByRole('link', { name: 'Recuerdos' }).click()
    await expect(ana.locator('main li a')).toHaveCount(2)
  })

  test('el perfil se actualiza en el otro teléfono', async () => {
    const { ana, leo } = both
    await ana.getByRole('link', { name: 'Nosotros' }).click()
    await ana.getByLabel('Nombre').fill('Anita')
    await ana.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(ana.getByText('Perfil guardado.')).toBeVisible()
    await expect(leo.getByText('Anita').first()).toBeVisible()
  })

  test('cerrar sesión borra la copia local', async () => {
    const { ana } = both
    await ana.getByRole('button', { name: 'Cerrar sesión' }).click()
    await ana.getByRole('dialog').getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(ana.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
    await ana.goto('/recuerdos')
    await expect(ana.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
  })
})

test('empezar a la vez abre un solo duelo', async ({ browser }) => {
  const both = await pair(browser)
  await Promise.all([both.ana, both.leo].map((page) => page.getByRole('button', { name: 'Empezar duelo' }).click()))
  await expect(count(both.ana, 'mine')).toBeVisible()
  await expect(count(both.leo, 'mine')).toBeVisible()
  await add(both.ana, 'Ana', 1)
  await expectScore(both, 1, 0)
})

test('entrar: contraseña mala, correo repetido y vuelta a casa', async ({ browser }) => {
  const page = await phone(browser)
  const { email, password } = await register(page)
  await page.getByRole('button', { name: /^Salir/ }).click()
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(page.getByText('Ese correo ya tiene cuenta. Prueba a entrar.')).toBeVisible()
  await page.getByRole('button', { name: 'Ya tengo cuenta' }).click()
  await page.getByLabel('Contraseña').fill('otra-cosa-9')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('El correo o la contraseña no coinciden.')).toBeVisible()
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: '¿Quién eres en la mesa?' })).toBeVisible()
})
