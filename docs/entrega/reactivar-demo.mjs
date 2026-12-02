// Deja los datos de demostración listos para volver a tomar capturas: el pedido WA-1050 vuelve a estar en búsqueda
// con una oferta pendiente para Sofía y con cuenta regresiva, y los repartidores tienen ubicación reciente.
// Uso: node docs/entrega/reactivar-demo.mjs   (requiere npm run dev corriendo)
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
if (existsSync(path.join(raiz, '.env'))) process.loadEnvFile(path.join(raiz, '.env'))
const API = 'http://localhost:3000/api'
const PASSWORD = process.env.SEED_PASSWORD || 'Prueba-Royale-2026'
const db = await mysql.createConnection({ host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'delivery_royale', timezone: 'Z' })
const BASE = { lat: 21.161908, lng: -86.851528 }

async function entrar(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'x-dr-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  const c = r.headers.get('set-cookie')?.split(';')[0]
  if (!c) throw new Error('No se pudo iniciar sesión: ' + email)
  return c
}
const id = async (n) => (await db.query('SELECT id FROM repartidores WHERE nombre = ?', [n]))[0][0].id

await db.execute('UPDATE repartidores SET disponible = TRUE, lat = ?, lng = ?, ubicacion_en = UTC_TIMESTAMP(3) WHERE id = ?', [BASE.lat + 0.006, BASE.lng, await id('Sofía')])
await db.execute('UPDATE repartidores SET ubicacion_en = UTC_TIMESTAMP(3), lat = ?, lng = ? WHERE id = ?', [BASE.lat + 0.004, BASE.lng + 0.002, await id('Ana')])
const luis = await entrar('repartidor2.prueba@deliveryroyale.test')
await fetch(`${API}/repartidor/ubicacion`, { method: 'POST', headers: { 'x-dr-csrf': '1', cookie: luis, 'content-type': 'application/json' }, body: JSON.stringify({ lat: BASE.lat + 0.014, lng: BASE.lng + 0.008, precision_m: 9 }) })

const [[ped]] = await db.query("SELECT id, estado FROM pedidos WHERE folio_externo = 'WA-1050'")
if (ped.estado !== 'buscando') {
  const neg = await entrar('negocio.prueba@deliveryroyale.test')
  await fetch(`${API}/negocio/pedidos/${ped.id}/relanzar`, { method: 'POST', headers: { 'x-dr-csrf': '1', cookie: neg, 'content-type': 'application/json' }, body: '{}' })
}
await db.execute('UPDATE pedidos SET ronda_vence_en = ? WHERE id = ? AND estado = ?', [new Date(Date.now() + 8 * 60_000), ped.id, 'buscando'])
await db.execute('UPDATE ofertas SET enviada_en = ? WHERE pedido_id = ? AND respuesta = ?', [new Date(Date.now() - 25_000), ped.id, 'pendiente'])
const [[e]] = await db.query('SELECT estado FROM pedidos WHERE id = ?', [ped.id])
console.log('WA-1050:', e.estado, '| cuenta regresiva de 8 minutos')
await db.end()
