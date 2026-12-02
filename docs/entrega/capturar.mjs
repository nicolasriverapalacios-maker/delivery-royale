// Toma las capturas de la documentación con Chrome REAL (con barra de direcciones) y recorta la ventana.
// Requiere: npm run dev corriendo y node docs/entrega/preparar-datos.mjs ejecutado.
// Uso: node docs/entrega/capturar.mjs [prefijo]   (sin prefijo toma todas; con prefijo solo las que empiezan igual)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import mysql from 'mysql2/promise'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '..', '..')
if (existsSync(path.join(raiz, '.env'))) process.loadEnvFile(path.join(raiz, '.env'))
const salidaDir = path.join(aqui, 'capturas')
mkdirSync(salidaDir, { recursive: true })
const WEB = 'http://localhost:5173'
const PASSWORD = process.env.SEED_PASSWORD || 'Prueba-Royale-2026'
const filtro = process.argv[2] ?? ''

const db = await mysql.createConnection({ host: process.env.DB_HOST || '127.0.0.1', user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'delivery_royale' })
const [[{ id: pedidoEnCamino }]] = await db.query(`SELECT id FROM pedidos WHERE folio_externo = 'WA-1047'`)
const [[{ id: pedidoBuscando }]] = await db.query(`SELECT id FROM pedidos WHERE folio_externo = 'WA-1050'`)
const [[{ id: pedidoSinRep }]] = await db.query(`SELECT id FROM pedidos WHERE folio_externo = 'WA-1044'`)
const [[{ id: pedidoEntregado }]] = await db.query(`SELECT id FROM pedidos WHERE folio_externo = 'WA-1046'`)
const [[{ id: pedidoAsignado }]] = await db.query(`SELECT id FROM pedidos WHERE folio_externo = 'WA-1048'`)
const [[{ id: uNegocio }]] = await db.query(`SELECT usuario_id AS id FROM negocios WHERE id = 1`)
const [[{ id: uDiego }]] = await db.query(`SELECT u.id FROM usuarios u WHERE u.email = 'repartidor4.prueba@deliveryroyale.test'`)
// Tokens de seguimiento por la API real del negocio
const loginNegocio = await fetch('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'x-dr-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'negocio.prueba@deliveryroyale.test', password: PASSWORD }) })
const cookieNegocio = loginNegocio.headers.get('set-cookie')?.split(';')[0]
if (!cookieNegocio) throw new Error('No se pudo iniciar sesión (¿límite de intentos? reinicia la API)')
async function enlaceDe(id) {
  const r = await (await fetch(`http://localhost:3000/api/negocio/pedidos/${id}`, { headers: { cookie: cookieNegocio } })).json()
  return r.enlace.url.split('/seguimiento/')[1]
}
const tokens = { camino: await enlaceDe(pedidoEnCamino), buscando: await enlaceDe(pedidoBuscando), entregado: await enlaceDe(pedidoEntregado) }
await db.end()

// ───────── Guion de capturas ─────────
// rol: publica | negocio | repartidor1/2/3/4 | cliente | admin.  ancho/alto: tamaño de la ventana (px lógicos).
const D = { ancho: 1280, alto: 800 }
const M = { ancho: 500, alto: 840 }
const capturas = [
  { id: '01-inicio', rol: 'publica', ruta: '/', ...D },
  { id: '02-entrar', rol: 'publica', ruta: '/entrar', ...D },
  { id: '03-registro', rol: 'publica', ruta: '/registro', ...D },
  { id: '04-negocio-despacho', rol: 'negocio', ruta: '/negocio', ...D },
  { id: '05-negocio-detalle-en-camino', rol: 'negocio', ruta: `/negocio/pedidos/${pedidoEnCamino}`, espera: '.mapa[data-listo="true"]', ...D },
  { id: '06-negocio-detalle-buscando', rol: 'negocio', ruta: `/negocio/pedidos/${pedidoBuscando}`, ...D },
  { id: '07-negocio-detalle-asignado', rol: 'negocio', ruta: `/negocio/pedidos/${pedidoAsignado}`, ...D },
  { id: '08-negocio-nuevo', rol: 'negocio', ruta: '/negocio/nuevo', ...D },
  { id: '09-negocio-historial', rol: 'negocio', ruta: '/negocio/historial', ...D },
  { id: '10-negocio-pagos', rol: 'negocio', ruta: '/negocio/pagos', ...D },
  { id: '11-negocio-incidencias', rol: 'negocio', ruta: '/negocio/incidencias', ...D },
  { id: '12-negocio-suscripcion', rol: 'negocio', ruta: '/negocio/suscripcion', ...D },
  { id: '13-negocio-perfil', rol: 'negocio', ruta: '/negocio/perfil', ...D },
  { id: '14-repartidor-ofertas', rol: 'repartidor3', ruta: '/repartidor', ...M },
  { id: '15-repartidor-servicio-recoger', rol: 'repartidor1', ruta: '/repartidor', ...M },
  { id: '16-repartidor-servicio-entregar', rol: 'repartidor2', ruta: '/repartidor', ...M },
  { id: '17-repartidor-historial', rol: 'repartidor1', ruta: '/repartidor/historial', ...M },
  { id: '18-repartidor-ganancias', rol: 'repartidor1', ruta: '/repartidor/ganancias', ...M },
  { id: '19-repartidor-cuenta', rol: 'repartidor4', ruta: '/repartidor/cuenta', ...M },
  { id: '20-repartidor-requisitos', rol: 'repartidor4', ruta: '/repartidor', ...M },
  { id: '21-cliente-buscando', rol: 'publica', ruta: `/seguimiento/${tokens.buscando}`, ...M },
  { id: '22-cliente-en-camino', rol: 'publica', ruta: `/seguimiento/${tokens.camino}`, espera: '.mapa[data-listo="true"]', ...M },
  { id: '23-cliente-entregado', rol: 'publica', ruta: `/seguimiento/${tokens.entregado}`, ...M },
  { id: '24-cliente-enlace-invalido', rol: 'publica', ruta: `/seguimiento/${'A'.repeat(43)}`, ...M },
  { id: '25-admin-resumen', rol: 'admin', ruta: '/admin', ...D },
  { id: '26-admin-pedidos', rol: 'admin', ruta: '/admin/pedidos', ...D },
  { id: '27-admin-pedido-detalle', rol: 'admin', ruta: `/admin/pedidos/${pedidoEntregado}`, ...D },
  { id: '28-admin-incidencias', rol: 'admin', ruta: '/admin/incidencias', ...D },
  { id: '29-admin-verificaciones', rol: 'admin', ruta: '/admin/verificaciones', ...D },
  { id: '30-admin-usuarios', rol: 'admin', ruta: '/admin/usuarios', ...D },
  { id: '31-admin-usuario-detalle', rol: 'admin', ruta: `/admin/usuarios/${uDiego}`, ...D },
  { id: '32-admin-suscripciones', rol: 'admin', ruta: '/admin/suscripciones', ...D },
  { id: '33-admin-parametros', rol: 'admin', ruta: '/admin/parametros', ...D },
  { id: '34-admin-auditoria', rol: 'admin', ruta: '/admin/auditoria', ...D }
]
const correo = { negocio: 'negocio.prueba', repartidor1: 'repartidor1.prueba', repartidor2: 'repartidor2.prueba', repartidor3: 'repartidor3.prueba', repartidor4: 'repartidor4.prueba', admin: 'admin.prueba' }

function fotografiar(archivo) {
  return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(aqui, 'capturar-ventana.ps1'), '-Titulo', 'Delivery Royale', '-Salida', archivo], { encoding: 'utf8' }).trim()
}

async function sesion(rol, { ancho, alto }) {
  const browser = await chromium.launch({
    channel: 'chrome', headless: false,
    args: ['--window-position=20,10', `--window-size=${ancho},${alto}`, '--disable-infobars', '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble'],
    ignoreDefaultArgs: ['--enable-automation']
  })
  const ctx = await browser.newContext({ viewport: null, locale: 'es-MX', timezoneId: 'America/Cancun', geolocation: { latitude: 21.165, longitude: -86.845 }, permissions: ['geolocation'] })
  const page = await ctx.newPage()
  if (correo[rol]) {
    await page.goto(`${WEB}/entrar`)
    await page.getByLabel('Correo').fill(`${correo[rol]}@deliveryroyale.test`)
    await page.getByLabel('Contraseña').fill(PASSWORD)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/entrar'))
  }
  return { browser, page }
}

const grupos = new Map()
for (const c of capturas.filter((c) => c.id.startsWith(filtro))) {
  const k = `${c.rol}|${c.ancho}`
  grupos.set(k, [...(grupos.get(k) ?? []), c])
}
for (const [, lista] of grupos) {
  const { browser, page } = await sesion(lista[0].rol, lista[0])
  for (const c of lista) {
    await page.goto(WEB + c.ruta)
    await page.waitForLoadState('networkidle').catch(() => {})
    if (c.espera) await page.locator(c.espera).first().waitFor({ timeout: 15_000 }).catch(() => {})
    await page.waitForTimeout(c.espera ? 2500 : 1200)   // teselas, fuentes y animaciones
    await page.bringToFront()
    const archivo = path.join(salidaDir, `${c.id}.png`)
    console.log(`${c.id}  ${fotografiar(archivo)}`)
  }
  await browser.close()
}
console.log('Listo.')
