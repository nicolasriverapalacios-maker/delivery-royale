// Prepara datos de DEMOSTRACIÓN en la base de desarrollo para tomar las capturas de la documentación.
// Todo es ficticio (correos .test, documentos de ejemplo). Uso:  node docs/entrega/preparar-datos.mjs
// Requiere: npm run dev corriendo, migraciones aplicadas y npm run db:seed ejecutado.
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '..', '..')
if (existsSync(path.join(raiz, '.env'))) process.loadEnvFile(path.join(raiz, '.env'))
const API = 'http://localhost:3000/api'
const PASSWORD = process.env.SEED_PASSWORD || 'Prueba-Royale-2026'
const BASE = { lat: 21.161908, lng: -86.851528 }

const db = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'delivery_royale', timezone: 'Z'
})
const sql = async (q, p = []) => (await db.execute(q, p))[0]

class Sesion {
  cookie = ''
  async pedir(metodo, ruta, cuerpo, extra = {}) {
    const h = { 'x-dr-csrf': '1', ...(this.cookie ? { cookie: this.cookie } : {}), ...extra }
    let body
    if (cuerpo instanceof FormData) body = cuerpo
    else if (cuerpo !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(cuerpo) }
    const r = await fetch(API + ruta, { method: metodo, headers: h, body })
    const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]
    const datos = r.status === 204 ? null : await r.json().catch(() => null)
    if (!r.ok) throw new Error(`${metodo} ${ruta} → ${r.status} ${JSON.stringify(datos)}`)
    return datos
  }
  get = (r) => this.pedir('GET', r)
  post = (r, c, x) => this.pedir('POST', r, c, x)
  put = (r, c) => this.pedir('PUT', r, c)
  patch = (r, c) => this.pedir('PATCH', r, c)
  async entrar(email) { await this.post('/auth/login', { email, password: PASSWORD }); return this }
}
const sesion = (email) => new Sesion().entrar(email)
const hace = (min) => new Date(Date.now() - min * 60_000)

// ───────── 1. Nombres realistas para las cuentas de prueba ─────────
await sql(`UPDATE negocios SET nombre = 'Taquería La Royale', giro = 'Restaurante', direccion = 'Av. Tulum 100, Centro, Cancún',
  referencias = 'Local verde junto a la farmacia' WHERE id = 1`)
const gente = [
  ['repartidor1.prueba', 'Ana', 'Martínez', 'motocicleta', 'Italika FT150', 'Rojo', 'TQR-218'],
  ['repartidor2.prueba', 'Luis', 'Hernández', 'bicicleta', 'Vento Rocky', 'Azul', null],
  ['repartidor3.prueba', 'Sofía', 'Ramírez', 'automovil', 'Nissan March', 'Gris', 'YZB-5531'],
  ['repartidor4.prueba', 'Diego', 'Torres', 'motocicleta', 'Honda Cargo 150', 'Negro', 'UKR-102']
]
for (const [correo, nombre, apellidos, tipo, modelo, color, placa] of gente) {
  const [u] = await sql('SELECT id FROM usuarios WHERE email = ?', [`${correo}@deliveryroyale.test`])
  const [r] = await sql('SELECT id FROM repartidores WHERE usuario_id = ?', [u.id])
  await sql('UPDATE repartidores SET nombre = ?, apellidos = ? WHERE id = ?', [nombre, apellidos, r.id])
  await sql('UPDATE vehiculos SET tipo = ?, marca_modelo = ?, color = ?, placa = ? WHERE repartidor_id = ? AND activo = TRUE', [tipo, modelo, color, placa, r.id])
}
const repId = Object.fromEntries((await sql(`SELECT id, nombre FROM repartidores`)).map((r) => [r.nombre, r.id]))

// ───────── 2. Otros negocios ─────────
async function nuevoNegocio(nombre, giro, email, tel, direccion, dLat, dLng) {
  if ((await sql('SELECT id FROM usuarios WHERE email = ?', [email])).length) return
  const s = new Sesion()
  const u = await s.post('/auth/registro', { rol: 'negocio', email, password: PASSWORD, telefono: tel, nombre, giro })
  await sql('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [u.id])
  await s.put('/negocio/perfil', { nombre, giro, direccion, lat: BASE.lat + dLat, lng: BASE.lng + dLng })
}
await nuevoNegocio('Café Cenote', 'Cafetería', 'cafe.cenote@deliveryroyale.test', '+529981110001', 'Calle 20 Norte 15, SM 2', 0.012, -0.01)
await nuevoNegocio('Florería Alba', 'Florería', 'floreria.alba@deliveryroyale.test', '+529981110002', 'Av. Bonampak 210, SM 5', -0.01, 0.014)

// ───────── 3. Historial de pedidos (cerrados) ─────────
async function pedidoCerrado(d) {
  if ((await sql('SELECT id FROM pedidos WHERE negocio_id = 1 AND folio_externo = ?', [d.folio])).length) return
  const creado = hace(d.minutos)
  const asignado = d.estado === 'cancelado' ? null : new Date(creado.getTime() + 2 * 60_000)
  const recogido = asignado && ['entregado', 'devuelto'].includes(d.estado) ? new Date(creado.getTime() + 14 * 60_000) : null
  const entregado = d.estado === 'entregado' ? new Date(creado.getTime() + 33 * 60_000) : null
  const cerrado = entregado ?? recogido ?? new Date(creado.getTime() + 20 * 60_000)
  const [r] = await db.execute(
    `INSERT INTO pedidos (negocio_id, repartidor_id, folio_externo, recoleccion_direccion, recoleccion_lat, recoleccion_lng,
       entrega_direccion, entrega_referencias, entrega_lat, entrega_lng, destinatario_nombre, destinatario_telefono, descripcion_paquete,
       tarifa, estado, ronda, radio_km, version, asignado_en, recogido_en, entregado_en, cerrado_en, cancelado_por, motivo_cierre, creado_en, anonimizado_en)
     VALUES (1, ?, ?, 'Av. Tulum 100, Centro, Cancún', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 2, 3, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [d.rep ? repId[d.rep] : null, d.folio, BASE.lat, BASE.lng, d.direccion, d.ref ?? null, BASE.lat + d.dLat, BASE.lng + d.dLng,
      d.cliente, d.tel ?? null, d.paquete, d.tarifa, d.estado, asignado, recogido, entregado, cerrado,
      d.estado === 'cancelado' ? 'negocio' : null, d.motivo ?? null, creado])
  const id = r.insertId
  const ev = [['creado', null, 'buscando', 'negocio', 0]]
  if (asignado) ev.push(['asignado', 'buscando', 'asignado', 'repartidor', 2])
  if (recogido) ev.push(['en_camino', 'asignado', 'en_camino', 'negocio', 14])
  if (entregado) ev.push(['entregado', 'en_camino', 'entregado', 'repartidor', 33])
  if (d.estado === 'devuelto') ev.push(['no_entregado', 'en_camino', 'no_entregado', 'repartidor', 24], ['devuelto', 'no_entregado', 'devuelto', 'negocio', 40])
  if (d.estado === 'cancelado') ev.push(['cancelado', 'buscando', 'cancelado', 'negocio', 20])
  for (const [tipo, a, n, actor, min] of ev) {
    await sql(`INSERT INTO eventos_pedido (pedido_id, tipo, estado_anterior, estado_nuevo, actor_tipo, datos, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, tipo, a, n, actor, tipo === 'cancelado' ? JSON.stringify({ motivo: d.motivo }) : null, new Date(creado.getTime() + min * 60_000)])
  }
  if (d.estado === 'entregado') {
    await sql(`INSERT INTO liquidaciones (pedido_id, monto_mxn, estado, metodo, reportado_en, confirmado_en, nota, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, d.tarifa, d.liq, d.liq === 'pendiente' ? null : d.metodo ?? 'efectivo', d.liq === 'pendiente' ? null : cerrado,
        d.liq === 'confirmado' ? cerrado : null, d.liq === 'disputado' ? 'El repartidor dice que no se le pagó completo' : null, cerrado])
  }
  return id
}
const historial = [
  { folio: 'WA-1031', rep: 'Ana', estado: 'entregado', minutos: 60 * 26, tarifa: 40, cliente: 'Mariana Ortega', direccion: 'Calle Alcatraces 12, SM 22', paquete: '3 órdenes de tacos', dLat: 0.02, dLng: 0.01, liq: 'confirmado' },
  { folio: 'WA-1034', rep: 'Luis', estado: 'entregado', minutos: 60 * 28, tarifa: 35, cliente: 'Héctor Salas', direccion: 'Av. Nader 45, SM 2A', paquete: 'Orden de pozole', dLat: 0.008, dLng: -0.006, liq: 'confirmado', metodo: 'transferencia' },
  { folio: 'WA-1037', rep: 'Sofía', estado: 'entregado', minutos: 60 * 50, tarifa: 55, cliente: 'Paola Guzmán', direccion: 'Av. Huayacán 300, Región 509', paquete: 'Pedido familiar', dLat: 0.045, dLng: 0.02, liq: 'reportado_pagado', metodo: 'transferencia' },
  { folio: 'WA-1039', rep: 'Ana', estado: 'entregado', minutos: 60 * 52, tarifa: 45, cliente: 'Jorge Cámara', direccion: 'Calle Gladiolas 8, SM 18', paquete: '2 tortas y refrescos', dLat: 0.015, dLng: -0.02, liq: 'pendiente' },
  { folio: 'WA-1041', rep: 'Luis', estado: 'entregado', minutos: 60 * 54, tarifa: 38, cliente: 'Valeria Ek', direccion: 'Av. Chichén Itzá 70, SM 27', paquete: 'Orden de quesadillas', dLat: 0.012, dLng: 0.012, liq: 'disputado' },
  { folio: 'WA-1042', rep: null, estado: 'cancelado', minutos: 60 * 30, tarifa: 40, cliente: 'Iván Poot', direccion: 'Calle 8 Norte 22', paquete: 'Tacos al pastor', dLat: 0.01, dLng: 0.002, motivo: 'El cliente canceló su compra' },
  { folio: 'WA-1043', rep: 'Sofía', estado: 'devuelto', minutos: 60 * 76, tarifa: 50, cliente: 'Rosa Medina', direccion: 'Av. Kabah 118, SM 39', paquete: 'Combo para 4', dLat: 0.03, dLng: -0.012 }
]
for (const h of historial) await pedidoCerrado(h)

// pedido que no consiguió repartidor
if (!(await sql(`SELECT id FROM pedidos WHERE negocio_id = 1 AND folio_externo = 'WA-1044'`)).length) {
  const creado = hace(55)
  const [r] = await db.execute(
    `INSERT INTO pedidos (negocio_id, folio_externo, recoleccion_direccion, recoleccion_lat, recoleccion_lng, entrega_direccion, entrega_lat, entrega_lng,
       destinatario_nombre, descripcion_paquete, tarifa, estado, ronda, radio_km, version, creado_en)
     VALUES (1, 'WA-1044', 'Av. Tulum 100, Centro, Cancún', ?, ?, 'Av. Kukulcán km 9, Zona Hotelera', ?, ?, 'Camila Duarte', 'Orden de ceviche', 60, 'sin_repartidor', 3, 10, 4, ?)`,
    [BASE.lat, BASE.lng, BASE.lat + 0.06, BASE.lng + 0.05, creado])
  for (const [tipo, min, datos] of [['creado', 0, null], ['ronda_ampliada', 1, { ronda: 1, radio_km: 2, notificados: 0 }], ['ronda_ampliada', 2.5, { ronda: 2, radio_km: 5, notificados: 0 }], ['sin_repartidor', 4.5, null]]) {
    await sql(`INSERT INTO eventos_pedido (pedido_id, tipo, estado_nuevo, actor_tipo, datos, creado_en) VALUES (?, ?, ?, ?, ?, ?)`,
      [r.insertId, tipo, tipo === 'creado' ? 'buscando' : tipo === 'sin_repartidor' ? 'sin_repartidor' : null, tipo === 'creado' ? 'negocio' : 'sistema', datos ? JSON.stringify(datos) : null, new Date(creado.getTime() + min * 60_000)])
  }
  await sql(`INSERT INTO pins (pedido_id, tipo, pin_cifrado, expira_en) VALUES (?, 'entrega', 'x.x.x', ?)`, [r.insertId, new Date(Date.now() + 36e5)]).catch(() => {})
}

// ───────── 4. Escenario en vivo (por la API real) ─────────
const neg = await sesion('negocio.prueba@deliveryroyale.test')
const luis = await sesion('repartidor2.prueba@deliveryroyale.test')
await luis.post('/repartidor/ubicacion', { lat: BASE.lat + 0.014, lng: BASE.lng + 0.008, precision_m: 9 })

// Sofía disponible cerca, para que reciba la oferta de un pedido nuevo.
await sql(`UPDATE repartidores SET disponible = TRUE, lat = ?, lng = ?, ubicacion_en = UTC_TIMESTAMP(3) WHERE id = ?`, [BASE.lat + 0.006, BASE.lng, repId['Sofía']])
if (!(await sql(`SELECT id FROM pedidos WHERE negocio_id = 1 AND folio_externo = 'WA-1050'`)).length) {
  const nuevo = await neg.post('/negocio/pedidos', {
    folio_externo: 'WA-1050',
    entrega: { direccion: 'Calle Orquídeas 31, SM 17', referencias: 'Casa de dos pisos, portón negro', lat: BASE.lat + 0.018, lng: BASE.lng - 0.011 },
    destinatario: { nombre: 'Carlos Mena', telefono: '9981234567' },
    descripcion_paquete: '2 órdenes de tacos al pastor y una horchata', instrucciones: 'Tocar el timbre dos veces.', tarifa: 38
  })
  await sql('UPDATE pedidos SET ronda_vence_en = ? WHERE id = ?', [new Date(Date.now() + 6 * 36e5), nuevo.id])
}
// El pedido de la prueba de humo (SMOKE-1) queda como "asignado a Ana"; se le pone ubicación reciente.
await sql(`UPDATE repartidores SET ubicacion_en = UTC_TIMESTAMP(3), lat = ?, lng = ? WHERE id = ?`, [BASE.lat + 0.004, BASE.lng + 0.002, repId['Ana']])

// ───────── 5. Incidencias ─────────
async function incidenciaNegocio(folio, tipo, descripcion) {
  const [p] = await sql('SELECT id FROM pedidos WHERE negocio_id = 1 AND folio_externo = ?', [folio])
  if (!(await sql('SELECT id FROM incidencias WHERE pedido_id = ? AND descripcion = ?', [p.id, descripcion])).length) await neg.post(`/negocio/pedidos/${p.id}/incidencias`, { tipo, descripcion })
}
await incidenciaNegocio('WA-1041', 'cobro', 'El repartidor reporta un pago incompleto; el negocio asegura haber pagado la tarifa completa.')
await incidenciaNegocio('WA-1043', 'paquete_danado', 'El paquete regresó con el empaque abierto y parte del pedido derramado.')
const urlWA2001 = (await neg.get(`/negocio/pedidos/${(await sql(`SELECT id FROM pedidos WHERE folio_externo = 'WA-2001'`))[0].id}`)).enlace?.url
if (urlWA2001) {
  const t = urlWA2001.split('/seguimiento/')[1]
  const [p] = await sql(`SELECT id FROM pedidos WHERE folio_externo = 'WA-2001'`)
  if (!(await sql(`SELECT id FROM incidencias WHERE pedido_id = ? AND reportado_por_tipo = 'cliente'`, [p.id])).length) {
    await fetch(`${API}/seguimiento/${t}/incidencias`, { method: 'POST', headers: { 'x-dr-csrf': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ tipo: 'paquete_danado', descripcion: 'El empaque llegó abierto y faltaba una orden de tacos.' }) })
  }
}

// ───────── 6. Verificación de un repartidor (Diego) ─────────
const diego = await sesion('repartidor4.prueba@deliveryroyale.test')
const subidos = (await sql(`SELECT COUNT(*) AS n FROM verificaciones WHERE repartidor_id = ?`, [repId['Diego']]))[0].n
if (!subidos) {
  for (const [tipo, archivo] of [['identificacion', 'ine.png'], ['selfie', 'selfie.png'], ['licencia', 'licencia.png'], ['tarjeta_circulacion', 'tarjeta.png']]) {
    const f = new FormData()
    f.append('tipo_documento', tipo)
    f.append('archivo', new Blob([await readFile(path.join(aqui, 'recursos', archivo))], { type: 'image/png' }), archivo)
    await diego.post('/repartidor/documentos', f)
  }
}

// ───────── 7. Administración ─────────
const admin = await sesion('admin.prueba@deliveryroyale.test')
const [uAna] = await sql(`SELECT u.id FROM usuarios u JOIN repartidores r ON r.usuario_id = u.id WHERE r.id = ?`, [repId['Ana']])
const [uNeg] = await sql(`SELECT usuario_id AS id FROM negocios WHERE id = 1`)
for (const [id, nota] of [[uAna.id, 'Transferencia SPEI ref. 0048213'], [uNeg.id, 'Depósito en ventanilla folio 7731']]) {
  if (!(await sql('SELECT p.id FROM pagos_suscripcion p JOIN suscripciones s ON s.id = p.suscripcion_id WHERE s.usuario_id = ? AND p.proveedor = ?', [id, 'manual'])).length)
    await admin.post(`/admin/usuarios/${id}/pagos-manuales`, { meses: 1, nota })
}
// Una suscripción vencida, para que se vea ese estado.
const [uDiego] = await sql(`SELECT usuario_id AS id FROM repartidores WHERE id = ?`, [repId['Diego']])
await sql(`UPDATE suscripciones SET estado = 'vencida', periodo_fin = UTC_TIMESTAMP(3) - INTERVAL 10 DAY WHERE usuario_id = ?`, [uDiego.id])
// Incidencia en revisión y otra resuelta
const incs = await admin.get('/admin/incidencias')
const cobro = incs.find((i) => i.tipo === 'cobro')
if (cobro) await admin.patch(`/admin/incidencias/${cobro.id}`, { estado: 'en_revision', resolucion: null })
const cliente = incs.find((i) => i.reportado_por_tipo === 'cliente')
if (cliente) await admin.patch(`/admin/incidencias/${cliente.id}`, { estado: 'resuelta', resolucion: 'Se contactó al negocio y al cliente; el negocio repondrá la orden faltante sin costo.' })
await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'x-dr-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'alguien@ejemplo.test', password: 'incorrecta' }) })

// ───────── 8. Nombres finales de los pedidos de la prueba de humo (para que las capturas luzcan reales) ─────────
await sql(`UPDATE pedidos SET folio_externo='WA-1047', destinatario_nombre='Lucía Ortiz', entrega_direccion='Calle 9 Norte 40, SM 4' WHERE folio_externo='RT-001'`)
await sql(`UPDATE pedidos SET folio_externo='WA-1048', destinatario_nombre='Pedro Canul', entrega_direccion='Calle 5 Norte 18, SM 3' WHERE folio_externo='SMOKE-1'`)
await sql(`UPDATE pedidos SET folio_externo='WA-1046', destinatario_nombre='María López', entrega_direccion='Av. Coba 20, SM 25', entrega_referencias='Portón azul' WHERE folio_externo='WA-2001'`)
await sql(`UPDATE pedidos SET entrega_direccion = REPLACE(entrega_direccion, ' (PRUEBA)', '') WHERE entrega_direccion LIKE '%(PRUEBA)%'`)

const resumen = (await sql(`SELECT estado, COUNT(*) AS n FROM pedidos GROUP BY estado`)).map((f) => `${f.estado}: ${f.n}`).join(', ')
console.log('Datos de demostración listos. Pedidos →', resumen)
await db.end()
