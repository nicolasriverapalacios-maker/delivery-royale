import { test, expect, devices, request } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { crearNegocio, crearRepartidor, entrar, contextoRepartidor, alNorte, cerrarDb, PASSWORD } from './ayuda.js'
import { E2E } from '../playwright.config.js'

test.afterAll(cerrarDb)

// Ningún contenido debe obligar a desplazarse de lado en un teléfono.
async function sinDesbordeHorizontal(page) {
  const { ancho, contenido } = await page.evaluate(() => ({ ancho: window.innerWidth, contenido: document.documentElement.scrollWidth }))
  expect(contenido, `desborde horizontal en ${page.url()}`).toBeLessThanOrEqual(ancho)
}

// Revisión automática de accesibilidad (WCAG 2.1 A/AA). Se excluyen los controles internos del mapa (biblioteca externa).
async function accesible(page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.maplibregl-ctrl').analyze()
  const graves = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact))
  expect(graves.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) → ${v.nodes[0]?.target}`), `en ${page.url()}`).toEqual([])
}

test('páginas públicas en teléfono: sin desborde y accesibles', async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  for (const ruta of ['/', '/entrar', '/registro']) {
    await page.goto(ruta)
    await page.waitForLoadState('networkidle')
    await sinDesbordeHorizontal(page)
    await accesible(page)
  }
  await ctx.close()
})

test('app del repartidor en teléfono: navegación por pestañas, sin desborde y accesible', async ({ browser }) => {
  const neg = await crearNegocio()
  const rep = await crearRepartidor('Fer')
  const ctx = await contextoRepartidor(browser, devices, alNorte(neg.base, 0.3))
  const page = await ctx.newPage()
  await entrar(page, rep.email)
  await page.getByRole('switch').click()
  await expect(page.getByRole('heading', { name: 'Pedidos cerca de ti' })).toBeVisible()
  await sinDesbordeHorizontal(page)
  await accesible(page)

  for (const [pestana, titulo] of [['Historial', 'Servicios anteriores'], ['Ganancias', 'Ganancias'], ['Cuenta', 'Mi cuenta']]) {
    await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: pestana }).click()
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible()
    await sinDesbordeHorizontal(page)
    await accesible(page)
  }
  // Los botones de la barra inferior tienen tamaño cómodo para el pulgar (≥ 44 px).
  const alto = await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link').first().evaluate((el) => el.getBoundingClientRect().height)
  expect(alto).toBeGreaterThanOrEqual(44)
  await ctx.close()
})

test('panel del negocio en teléfono: menú lateral, formulario y detalle', async ({ browser }) => {
  const neg = await crearNegocio()
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  await entrar(page, neg.email)
  await expect(page).toHaveURL(/\/negocio$/)
  await sinDesbordeHorizontal(page)
  await accesible(page)

  await page.getByRole('button', { name: 'Abrir menú' }).click()
  await page.getByRole('complementary', { name: 'Navegación principal' }).getByRole('link', { name: 'Historial' }).click()
  await expect(page).toHaveURL(/\/negocio\/historial$/)
  await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeVisible()   // el menú se cerró solo

  await page.goto('/negocio/nuevo')
  await expect(page.getByRole('button', { name: 'Publicar entrega' })).toBeVisible()
  await sinDesbordeHorizontal(page)
  await accesible(page)
  await ctx.close()
})

test('enlace del cliente en teléfono: sin desborde y accesible', async ({ browser }) => {
  const neg = await crearNegocio()
  const c = await request.newContext({ baseURL: E2E.api, extraHTTPHeaders: { 'x-dr-csrf': '1' } })
  await c.post('/api/auth/login', { data: { email: neg.email, password: PASSWORD } })
  const r = await (await c.post('/api/negocio/pedidos', {
    data: { folio_externo: `MOV-${Date.now().toString(36)}`, entrega: { direccion: 'Destino', lat: neg.base.lat, lng: neg.base.lng + 0.01 }, destinatario: { nombre: 'Ana López' }, tarifa: 40 }
  })).json()
  await c.dispose()

  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  await page.goto(r.enlace_seguimiento)
  await expect(page.getByRole('heading', { name: 'Buscando quién lleve tu pedido' })).toBeVisible()
  await sinDesbordeHorizontal(page)
  await accesible(page)
  await ctx.close()
})
