// Ayudantes de las pruebas E2E.
// Las cuentas se crean por la API real. Solo se usa SQL para lo que en producción hace una persona
// fuera de la app: confirmar el SMS del teléfono y aprobar los documentos de un repartidor.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { request, expect } from '@playwright/test'
import mysql from 'mysql2/promise'
import { E2E } from '../playwright.config.js'

const archivoEnv = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv)

export const PASSWORD = 'E2E-Royale-2026'
let db
async function sql(consulta, params = []) {
  db ??= mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: E2E.db, timezone: 'Z'
  })
  const [filas] = await db.execute(consulta, params)
  return filas
}
// Cada archivo de pruebas la cierra al terminar; se vuelve a abrir si otro la necesita.
export async function cerrarDb() {
  const d = db
  db = null
  await d?.end()
}

let n = 0
const unico = () => `${Date.now().toString(36)}${(++n).toString(36)}`
const telefono = () => `998${String(Math.floor(Math.random() * 9e6) + 1e6)}`

// Cada prueba usa una zona distinta para que sus repartidores no reciban ofertas de otras pruebas.
export function zona() {
  return { lat: Number((18 + Math.random() * 8).toFixed(6)), lng: Number((-104 + Math.random() * 10).toFixed(6)) }
}
export const alNorte = (p, km) => ({ lat: Number((p.lat + km / 111.32).toFixed(6)), lng: p.lng })

async function api() {
  return request.newContext({ baseURL: E2E.api, extraHTTPHeaders: { 'x-dr-csrf': '1', Origin: E2E.web } })
}

export async function crearNegocio(base = zona()) {
  const c = await api()
  const email = `negocio-${unico()}@e2e.test`
  const r = await c.post('/api/auth/registro', { data: { rol: 'negocio', email, password: PASSWORD, telefono: telefono(), nombre: 'E2E Cocina Royale' } })
  expect(r.status()).toBe(201)
  const { id } = await r.json()
  await sql('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [id])
  const p = await c.put('/api/negocio/perfil', { data: { nombre: 'E2E Cocina Royale', direccion: 'Av. Prueba 1', lat: base.lat, lng: base.lng } })
  expect(p.status()).toBe(200)
  await c.dispose()
  return { email, usuarioId: id, base }
}

export async function crearRepartidor(nombre = 'Ana') {
  const c = await api()
  const email = `repartidor-${unico()}@e2e.test`
  const r = await c.post('/api/auth/registro', { data: { rol: 'repartidor', email, password: PASSWORD, telefono: telefono(), nombre, apellidos: 'E2E' } })
  expect(r.status()).toBe(201)
  const { id, repartidor } = await r.json()
  await sql('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [id])
  expect((await c.put('/api/repartidor/vehiculo', { data: { tipo: 'motocicleta', placa: 'E2E123', color: 'Rojo', marca_modelo: 'Italika' } })).status()).toBe(200)
  await sql(`UPDATE repartidores SET estado_verificacion = 'aprobado' WHERE id = ?`, [repartidor.id])
  await c.dispose()
  return { email, usuarioId: id, repartidorId: repartidor.id, nombre }
}

export async function crearAdmin() {
  const bcrypt = (await import('bcryptjs')).default
  const email = `admin-${unico()}@e2e.test`
  await sql(`INSERT INTO usuarios (email, password_hash, rol) VALUES (?, ?, 'admin')`, [email, await bcrypt.hash(PASSWORD, 4)])
  return { email }
}

// Inicia sesión desde la pantalla real de "Entrar" y espera a salir de ella
// (o, si se espera un error, a que aparezca el mensaje).
export async function entrar(page, email, password = PASSWORD, { esperaError = false } = {}) {
  await page.goto('/entrar')
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  if (esperaError) await expect(page.getByRole('alert')).toBeVisible()
  else await page.waitForURL((u) => !u.pathname.startsWith('/entrar'))
}

// Contexto de navegador de un repartidor: teléfono, con ubicación concedida en `punto`.
export async function contextoRepartidor(browser, devices, punto) {
  return browser.newContext({
    ...devices['Pixel 7'],
    geolocation: { latitude: punto.lat, longitude: punto.lng, accuracy: 10 },
    permissions: ['geolocation'],
    locale: 'es-MX'
  })
}

export async function pedidoPorFolio(folio) {
  const [p] = await sql('SELECT * FROM pedidos WHERE folio_externo = ?', [folio])
  return p
}

export { sql }
