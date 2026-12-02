import { test, expect, devices, request } from '@playwright/test'
import { crearNegocio, crearRepartidor, entrar, contextoRepartidor, alNorte, sql, cerrarDb, PASSWORD } from './ayuda.js'
import { E2E } from '../playwright.config.js'

test.afterAll(cerrarDb)

async function publicarPorApi(neg, folio) {
  const c = await request.newContext({ baseURL: E2E.api, extraHTTPHeaders: { 'x-dr-csrf': '1' } })
  await c.post('/api/auth/login', { data: { email: neg.email, password: PASSWORD } })
  const r = await c.post('/api/negocio/pedidos', {
    data: { folio_externo: folio, entrega: { direccion: 'Destino 1', lat: neg.base.lat + 0.02, lng: neg.base.lng }, destinatario: { nombre: 'Cliente' }, tarifa: 50 }
  })
  expect(r.status()).toBe(201)
  const cuerpo = await r.json()
  await c.dispose()
  return cuerpo
}

async function repartidorDisponible(browser, neg, nombre, km) {
  const rep = await crearRepartidor(nombre)
  const ctx = await contextoRepartidor(browser, devices, alNorte(neg.base, km))
  const page = await ctx.newPage()
  await entrar(page, rep.email)
  await page.getByRole('switch').click()
  await expect(page.getByText('Ubicación compartida')).toBeVisible()
  return { ...rep, ctx, page }
}

test('dos repartidores tocan "Aceptar" al mismo tiempo: uno gana y el otro recibe un aviso claro', async ({ browser }) => {
  const neg = await crearNegocio()
  const a = await repartidorDisponible(browser, neg, 'Beto', 0.4)
  const b = await repartidorDisponible(browser, neg, 'Carla', 0.6)
  const { id } = await publicarPorApi(neg, `CONC-${Date.now().toString(36)}`)

  const botonA = a.page.getByRole('button', { name: 'Aceptar pedido' })
  const botonB = b.page.getByRole('button', { name: 'Aceptar pedido' })
  await expect(botonA).toBeVisible()
  await expect(botonB).toBeVisible()
  await Promise.all([botonA.click(), botonB.click()])

  const ganoA = a.page.getByRole('img', { name: /PIN de recolección/ })
  const ganoB = b.page.getByRole('img', { name: /PIN de recolección/ })
  // Son dos navegadores distintos: se espera a que alguno muestre el PIN del ganador.
  await expect.poll(async () => (await ganoA.isVisible()) || (await ganoB.isVisible()), { timeout: 10_000 }).toBe(true)
  const [visA, visB] = [await ganoA.isVisible(), await ganoB.isVisible()]
  expect(visA !== visB).toBe(true)                                        // exactamente un ganador
  const perdedor = visA ? b.page : a.page
  await expect(perdedor.getByText('Otro repartidor ganó este pedido')).toBeVisible()

  const [p] = await sql('SELECT repartidor_id FROM pedidos WHERE id = ?', [id])
  expect(p.repartidor_id).toBe(visA ? a.repartidorId : b.repartidorId)
  await a.ctx.close(); await b.ctx.close()
})

test('el negocio cancela una entrega asignada y el repartidor queda libre al instante', async ({ browser }) => {
  const neg = await crearNegocio()
  const rep = await repartidorDisponible(browser, neg, 'Dani', 0.5)
  const { id } = await publicarPorApi(neg, `CANC-${Date.now().toString(36)}`)
  await rep.page.getByRole('button', { name: 'Aceptar pedido' }).click()
  await expect(rep.page.getByRole('img', { name: /PIN de recolección/ })).toBeVisible()

  const ctx = await browser.newContext()
  const negocio = await ctx.newPage()
  await entrar(negocio, neg.email)
  await negocio.goto(`/negocio/pedidos/${id}`)
  await negocio.getByRole('button', { name: 'Cancelar entrega' }).click()
  await negocio.getByRole('dialog').getByLabel('Motivo').fill('El cliente canceló su compra')
  await negocio.getByRole('dialog').getByRole('button', { name: 'Cancelar entrega' }).click()
  await expect(negocio.getByText('Entrega cancelada')).toBeVisible()

  await expect(rep.page.getByText('El negocio canceló este pedido. Ya estás libre.')).toBeVisible()
  await expect(rep.page.getByRole('heading', { name: 'Pedidos cerca de ti' })).toBeVisible()
  await ctx.close(); await rep.ctx.close()
})

test('accesos indebidos desde la interfaz', async ({ browser }) => {
  const negA = await crearNegocio()
  const negB = await crearNegocio()
  const rep = await crearRepartidor('Eli')
  const { id } = await publicarPorApi(negA, `ACC-${Date.now().toString(36)}`)

  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  // Sin sesión → a la pantalla de entrar
  await page.goto('/negocio/historial')
  await expect(page).toHaveURL(/\/entrar\?volver=/)
  // Credenciales incorrectas
  await entrar(page, negB.email, 'Equivocada123', { esperaError: true })
  await expect(page.getByRole('alert')).toContainText('Correo o contraseña incorrectos')
  // Negocio B intenta ver el pedido del negocio A
  await entrar(page, negB.email)
  await page.goto(`/negocio/pedidos/${id}`)
  await expect(page.getByText('Pedido no encontrado')).toBeVisible()
  // Un negocio no entra al panel de administración
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/negocio$/)
  await ctx.close()

  const ctxRep = await browser.newContext()
  const pRep = await ctxRep.newPage()
  await entrar(pRep, rep.email)
  await pRep.goto('/negocio')
  await expect(pRep).toHaveURL(/\/repartidor$/)
  await ctxRep.close()

  // Enlace de seguimiento inventado
  const ctxCli = await browser.newContext()
  const cli = await ctxCli.newPage()
  await cli.goto('/seguimiento/' + 'A'.repeat(43))
  await expect(cli.getByText('Este enlace no es válido')).toBeVisible()
  await ctxCli.close()
})

test('pérdida de conexión: aviso visible, reconexión y datos al día', async ({ browser }) => {
  const neg = await crearNegocio()
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await entrar(page, neg.email)
  await expect(page.getByText('En vivo')).toBeVisible()

  await ctx.setOffline(true)
  await expect(page.getByText(/Sin conexión\. Lo que ves puede no estar actualizado/)).toBeVisible()
  await expect(page.getByText('Reconectando…')).toBeVisible()

  // Mientras está sin conexión se publica un pedido desde otro lugar…
  const folio = `RED-${Date.now().toString(36)}`
  await publicarPorApi(neg, folio)
  await ctx.setOffline(false)
  await expect(page.getByText(/Sin conexión\./)).toHaveCount(0)
  await expect(page.getByText('En vivo')).toBeVisible({ timeout: 20_000 })
  // …y al reconectar aparece sin recargar la página.
  await expect(page.getByText(folio)).toBeVisible()
  await ctx.close()
})

test('registro de un negocio nuevo desde la interfaz', async ({ page }) => {
  await page.goto('/registro')
  await page.getByRole('button', { name: /Tengo un negocio/ }).click()
  await page.getByLabel('Nombre del negocio').fill('E2E Florería Nueva')
  await page.getByLabel('Correo').fill(`nuevo-${Date.now()}@e2e.test`)
  await page.getByLabel('Teléfono celular').fill(`99${Date.now().toString().slice(-8)}`)
  await page.getByLabel('Contraseña').fill('ClaveSegura123')
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(page).toHaveURL(/\/negocio$/)
  await expect(page.getByRole('heading', { name: 'Verifica tu teléfono' })).toBeVisible()
  await expect(page.getByText('Registra la dirección de tu negocio')).toBeVisible()
})
