// Utilidades para las pruebas de API: clientes con sesión, cuentas listas y zonas geográficas aisladas.
import request from 'supertest'
import { crearApp } from '../src/app.js'
import { pool, una } from '../src/db/pool.js'

export const app = crearApp()
let contador = 0
const unico = () => `${Date.now().toString(36)}${(++contador).toString(36)}${Math.random().toString(36).slice(2, 6)}`
const telefono = () => `+52${String(Math.floor(Math.random() * 9e9) + 1e9)}`

// Cliente HTTP que conserva la cookie de sesión y manda la cabecera anti-CSRF.
export function cliente() {
  const agente = request.agent(app)
  const conCsrf = (metodo) => (url) => agente[metodo](url).set('x-dr-csrf', '1')
  return {
    agente,
    get: (url) => agente.get(url),
    post: conCsrf('post'),
    put: conCsrf('put'),
    patch: conCsrf('patch'),
    delete: conCsrf('delete')
  }
}

// Cada prueba trabaja en una zona distinta del mapa para que sus repartidores no se crucen.
export function zona() {
  return { lat: 15 + Math.random() * 15, lng: -110 + Math.random() * 20 }
}

// Desplaza un punto aproximadamente `km` hacia el norte.
export const alNorte = (p, km) => ({ lat: p.lat + km / 111.32, lng: p.lng })

export async function nuevoNegocio(base = zona()) {
  const c = cliente()
  const email = `negocio-${unico()}@prueba.test`
  const r = await c.post('/api/auth/registro').send({ rol: 'negocio', email, password: 'ClaveSegura123', telefono: telefono(), nombre: 'PRUEBA Negocio' })
  if (r.status !== 201) throw new Error(`registro negocio: ${r.status} ${JSON.stringify(r.body)}`)
  await pool.execute('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [r.body.id])
  await c.put('/api/negocio/perfil').send({ nombre: 'PRUEBA Negocio', direccion: 'Calle 1', lat: base.lat, lng: base.lng }).expect(200)
  return { c, email, cookie: r.headers["set-cookie"][0].split(";")[0], usuarioId: r.body.id, negocioId: r.body.negocio.id, base }
}

// Repartidor aprobado, con teléfono verificado, disponible y con ubicación reciente en `punto`.
export async function nuevoRepartidor(punto, { aprobar = true, disponible = true } = {}) {
  const c = cliente()
  const email = `repartidor-${unico()}@prueba.test`
  const r = await c.post('/api/auth/registro').send({ rol: 'repartidor', email, password: 'ClaveSegura123', telefono: telefono(), nombre: 'PRUEBA Rep' })
  if (r.status !== 201) throw new Error(`registro repartidor: ${r.status} ${JSON.stringify(r.body)}`)
  const repartidorId = r.body.repartidor.id
  await pool.execute('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [r.body.id])
  await c.put('/api/repartidor/vehiculo').send({ tipo: 'motocicleta', placa: 'ABC123', color: 'Rojo' }).expect(200)
  if (aprobar) await pool.execute(`UPDATE repartidores SET estado_verificacion = 'aprobado' WHERE id = ?`, [repartidorId])
  if (disponible) {
    await c.patch('/api/repartidor/disponibilidad').send({ disponible: true }).expect(200)
    await c.post('/api/repartidor/ubicacion').send({ lat: punto.lat, lng: punto.lng, precision_m: 10 }).expect(202)
  }
  return { c, email, cookie: r.headers["set-cookie"][0].split(";")[0], usuarioId: r.body.id, repartidorId }
}

export async function nuevoAdmin() {
  const c = cliente()
  const email = `admin-${unico()}@prueba.test`
  const bcrypt = (await import('bcryptjs')).default
  await pool.execute(`INSERT INTO usuarios (email, password_hash, rol) VALUES (?, ?, 'admin')`, [email, await bcrypt.hash('ClaveSeguraAdmin1', 4)])
  const r = await c.post('/api/auth/login').send({ email, password: 'ClaveSeguraAdmin1' }).expect(200)
  return { c, email, cookie: r.headers["set-cookie"][0].split(";")[0], }
}

export function datosPedido(base, extra = {}) {
  const destino = alNorte(base, 3)
  return {
    folio_externo: `F-${unico()}`,
    entrega: { direccion: 'Calle Destino 45', referencias: 'Portón azul', lat: destino.lat, lng: destino.lng },
    destinatario: { nombre: 'María Pérez', telefono: '9981234567' },
    descripcion_paquete: 'Bolsa de comida',
    tarifa: 40,
    ...extra
  }
}

// PIN en claro leído directamente de la base (solo en pruebas; la API nunca lo expone a quien no debe).
export async function pinDe(pedidoId, tipo) {
  const { descifrar } = await import('../src/lib/cripto.js')
  const p = await una(pool, 'SELECT pin_cifrado FROM pins WHERE pedido_id = ? AND tipo = ?', [pedidoId, tipo])
  return p ? descifrar(p.pin_cifrado) : null
}

export const tokenDe = (url) => url.split('/seguimiento/')[1]
export { pool, una }
