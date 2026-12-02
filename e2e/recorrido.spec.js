import { test, expect, devices } from '@playwright/test'
import { crearNegocio, crearRepartidor, crearAdmin, entrar, contextoRepartidor, alNorte, pedidoPorFolio, cerrarDb } from './ayuda.js'

test.afterAll(cerrarDb)

const digitos = async (locator) => (await locator.getAttribute('aria-label')).replace(/\D/g, '')

test('recorrido real: negocio publica, repartidor gana, cliente sigue y confirma, admin audita', async ({ browser }) => {
  const neg = await crearNegocio()
  const rep = await crearRepartidor('Ana')
  const folio = `E2E-${Date.now().toString(36)}`

  // ── Negocio en escritorio ──
  const ctxNeg = await browser.newContext()
  const negocio = await ctxNeg.newPage()
  await entrar(negocio, neg.email)
  await expect(negocio).toHaveURL(/\/negocio$/)
  await expect(negocio.getByRole('status', { name: 'En vivo' }).or(negocio.getByText('En vivo'))).toBeVisible()

  // ── Repartidor en su teléfono, con ubicación real del navegador a ~500 m ──
  const ctxRep = await contextoRepartidor(browser, devices, alNorte(neg.base, 0.5))
  const repartidor = await ctxRep.newPage()
  await entrar(repartidor, rep.email)
  await expect(repartidor).toHaveURL(/\/repartidor$/)
  await repartidor.getByRole('switch').click()
  await expect(repartidor.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await expect(repartidor.getByText('Ubicación compartida')).toBeVisible()

  // ── El negocio publica la entrega desde el formulario ──
  await negocio.getByRole('link', { name: 'Nueva entrega' }).first().click()
  await negocio.getByLabel('Identificador del pedido').fill(folio)
  await negocio.getByLabel('Tarifa para el repartidor (MXN)').fill('45')
  await negocio.getByLabel('Nombre de quien recibe').fill('Lucía Cliente')
  await negocio.getByLabel('Dirección', { exact: true }).fill('Calle Cliente 10')
  const mapa = negocio.getByRole('region', { name: /Mapa para elegir/ })
  await expect(mapa).toHaveAttribute('data-listo', 'true')                  // el mapa ya acepta clics
  await mapa.click()                                                         // marca el punto de entrega
  await expect(negocio.getByText('Marca en el mapa el punto de entrega')).toHaveCount(0)
  await negocio.getByRole('button', { name: 'Publicar entrega' }).click()
  await expect(negocio).toHaveURL(/\/negocio\/pedidos\/\d+$/)
  await expect(negocio.getByRole('heading', { name: /Buscando a 2 km/ })).toBeVisible()

  // ── La oferta llega al repartidor en tiempo real y la acepta ──
  const oferta = repartidor.getByRole('article', { name: /Oferta de E2E Cocina Royale por \$45\.00/ })
  await expect(oferta).toBeVisible()
  await oferta.getByRole('button', { name: 'Aceptar pedido' }).click()
  const pinRecoleccion = await digitos(repartidor.getByRole('img', { name: /PIN de recolección/ }))
  expect(pinRecoleccion).toMatch(/^\d{6}$/)

  // ── El negocio ve la asignación sin recargar y confirma la recolección con el PIN ──
  await expect(negocio.getByRole('heading', { name: 'Asignado a Ana' })).toBeVisible()
  await expect(negocio.getByText(pinRecoleccion)).toHaveCount(0)            // el negocio NO ve el PIN
  await negocio.getByLabel('PIN de recolección').fill(pinRecoleccion)
  await negocio.getByRole('button', { name: 'Confirmar recolección' }).click()
  await expect(negocio.getByText('Recolección confirmada')).toBeVisible()
  const enlace = await negocio.getByLabel('Enlace de seguimiento').inputValue()

  // ── El cliente abre su enlace en el teléfono (sin cuenta) ──
  const ctxCli = await browser.newContext({ ...devices['iPhone 13'] })
  const cliente = await ctxCli.newPage()
  await cliente.goto(enlace)
  await expect(cliente.getByRole('heading', { name: 'Tu pedido va en camino' })).toBeVisible()
  await expect(cliente.getByText('Ana')).toBeVisible()
  const pinEntrega = await digitos(cliente.getByRole('img', { name: /Tu PIN de entrega/ }))

  // ── El repartidor pasó solo al paso de entrega y confirma con el PIN del cliente ──
  await expect(repartidor.getByRole('heading', { name: 'Entrega a Lucía Cliente' })).toBeVisible()
  await repartidor.getByLabel('PIN de entrega').fill(pinEntrega === '000000' ? '111111' : '000000')
  await repartidor.getByRole('button', { name: 'Confirmar entrega' }).click()
  await expect(repartidor.getByText(/PIN incorrecto/).first()).toBeVisible()
  await repartidor.getByLabel('PIN de entrega').fill(pinEntrega)
  await repartidor.getByRole('button', { name: 'Confirmar entrega' }).click()
  await expect(repartidor.getByRole('heading', { name: 'Pedidos cerca de ti' })).toBeVisible()

  // ── El cliente ve la entrega al momento ──
  await expect(cliente.getByRole('heading', { name: 'Pedido entregado' })).toBeVisible()

  // ── Liquidación: el negocio confirma el pago al repartidor ──
  await negocio.getByRole('link', { name: 'Pagos a repartidores' }).click()
  const fila = negocio.getByRole('row', { name: new RegExp(folio) })
  await fila.getByRole('button', { name: 'Confirmar pago' }).click()
  await expect(fila.getByText('Pago confirmado')).toBeVisible()

  // ── El administrador revisa el pedido y su historial ──
  const adm = await crearAdmin()
  const ctxAdm = await browser.newContext()
  const admin = await ctxAdm.newPage()
  await entrar(admin, adm.email)
  const p = await pedidoPorFolio(folio)
  await admin.goto(`/admin/pedidos/${p.id}`)
  await expect(admin.getByRole('heading', { name: new RegExp(folio) })).toBeVisible()
  for (const ev of ['Pedido publicado', 'Repartidor asignado', 'Paquete recolectado', 'PIN incorrecto', 'Entregado']) {
    await expect(admin.getByText(ev, { exact: true }).first()).toBeVisible()
  }
  expect(p.estado).toBe('entregado')

  await Promise.all([ctxNeg, ctxRep, ctxCli, ctxAdm].map((c) => c.close()))
})
