import { pool, una } from '../db/pool.js'
import { env } from '../config/env.js'
import { cifrar, descifrar, hmac, tokenSeguro } from '../lib/cripto.js'
import { distanciaM, etaMinutos } from '../lib/geo.js'
import { ErrorHttp, noExiste } from '../middleware/errores.js'
import { param } from './parametros.js'
import { leerPin } from './pins.js'

// Enlace privado del cliente. El token (32 bytes aleatorios) solo viaja en la URL;
// en la base se guarda su HMAC para buscarlo y una copia cifrada para que el negocio lo vuelva a copiar.

export const urlSeguimiento = (token) => `${env.publicUrl}/seguimiento/${token}`

export async function crearEnlace(conn, pedidoId) {
  await conn.execute('UPDATE enlaces_seguimiento SET revocado_en = UTC_TIMESTAMP(3) WHERE pedido_id = ? AND revocado_en IS NULL', [pedidoId])
  const token = tokenSeguro(32)
  await conn.execute('INSERT INTO enlaces_seguimiento (pedido_id, token_hash, token_cifrado) VALUES (?, ?, ?)',
    [pedidoId, hmac(token), cifrar(token)])
  return urlSeguimiento(token)
}

export async function enlaceVigente(db, pedidoId) {
  const e = await una(db,
    `SELECT token_cifrado, expira_en FROM enlaces_seguimiento
      WHERE pedido_id = ? AND revocado_en IS NULL ORDER BY id DESC LIMIT 1`, [pedidoId])
  return e ? { url: urlSeguimiento(descifrar(e.token_cifrado)), expira_en: e.expira_en } : null
}

// Al cerrar el pedido, el enlace sigue visible unas horas y luego caduca.
export async function programarCaducidad(conn, pedidoId) {
  const horas = await param('seguimiento.horas_tras_cierre')
  await conn.execute(
    `UPDATE enlaces_seguimiento SET expira_en = UTC_TIMESTAMP(3) + INTERVAL ? HOUR
      WHERE pedido_id = ? AND revocado_en IS NULL AND expira_en IS NULL`, [horas, pedidoId])
}

// Traduce un token a su pedido. Mismo mensaje para "no existe" y "revocado" (no revela nada).
export async function resolverToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw noExiste('Enlace no válido')
  const e = await una(pool, 'SELECT pedido_id, expira_en, revocado_en FROM enlaces_seguimiento WHERE token_hash = ?', [hmac(token)])
  if (!e || e.revocado_en) throw noExiste('Enlace no válido')
  if (e.expira_en && new Date(e.expira_en) < new Date()) {
    throw new ErrorHttp(410, 'Este enlace de seguimiento ya caducó', 'ENLACE_CADUCADO')
  }
  return e.pedido_id
}

// Eventos que el cliente puede ver en su línea de tiempo (sin detalles internos).
const EVENTOS_PUBLICOS = new Set(['creado', 'asignado', 'en_camino', 'entregado', 'no_entregado', 'devuelto',
  'cancelado', 'reasignado', 'repartidor_cancelo', 'buscando', 'sin_repartidor'])

export async function vistaPublica(token) {
  const pedidoId = await resolverToken(token)
  const p = await una(pool,
    `SELECT p.id, p.folio_externo, p.estado, p.entrega_direccion, p.entrega_referencias, p.entrega_lat, p.entrega_lng,
            p.destinatario_nombre, p.creado_en, p.asignado_en, p.recogido_en, p.entregado_en, p.cerrado_en,
            n.nombre AS negocio_nombre,
            r.nombre AS repartidor_nombre, r.lat AS r_lat, r.lng AS r_lng, r.ubicacion_en AS r_ubicacion_en,
            v.tipo AS vehiculo_tipo, v.color AS vehiculo_color, v.marca_modelo AS vehiculo_modelo, v.placa AS vehiculo_placa
       FROM pedidos p
       JOIN negocios n ON n.id = p.negocio_id
       LEFT JOIN repartidores r ON r.id = p.repartidor_id
       LEFT JOIN vehiculos v ON v.repartidor_id = r.id AND v.activo = TRUE
      WHERE p.id = ?`, [pedidoId])

  const [eventos] = await pool.execute(
    'SELECT tipo, estado_nuevo, creado_en FROM eventos_pedido WHERE pedido_id = ? ORDER BY id', [pedidoId])

  const conRepartidor = ['asignado', 'en_camino', 'no_entregado', 'entregado'].includes(p.estado) && p.repartidor_nombre
  let ubicacion = null
  let eta = null
  // La ubicación solo se comparte mientras el paquete va en camino y si es reciente.
  if (p.estado === 'en_camino' && p.r_ubicacion_en) {
    const antiguedad = Math.round((Date.now() - new Date(p.r_ubicacion_en).getTime()) / 1000)
    const vigencia = await param('ubicacion.vigencia_seg')
    if (antiguedad <= vigencia * 2) {
      ubicacion = { lat: Number(p.r_lat), lng: Number(p.r_lng), antiguedad_seg: antiguedad }
      eta = etaMinutos(distanciaM(p.r_lat, p.r_lng, p.entrega_lat, p.entrega_lng), p.vehiculo_tipo)
    }
  }

  const pinEntrega = ['asignado', 'en_camino', 'no_entregado', 'buscando', 'sin_repartidor'].includes(p.estado)
    ? await leerPin(pool, pedidoId, 'entrega') : null

  return {
    folio: p.folio_externo,
    estado: p.estado,
    negocio: p.negocio_nombre,
    destinatario: p.destinatario_nombre.split(' ')[0],
    entrega: { direccion: p.entrega_direccion, referencias: p.entrega_referencias, lat: Number(p.entrega_lat), lng: Number(p.entrega_lng) },
    repartidor: conRepartidor ? {
      nombre: p.repartidor_nombre.split(' ')[0],
      vehiculo: p.vehiculo_tipo ? {
        tipo: p.vehiculo_tipo, color: p.vehiculo_color, modelo: p.vehiculo_modelo,
        placa_final: p.vehiculo_placa ? p.vehiculo_placa.slice(-3) : null
      } : null
    } : null,
    ubicacion,
    eta_min: eta,
    pin_entrega: pinEntrega?.estado === 'vigente' ? pinEntrega.pin : null,
    pin_estado: pinEntrega?.estado ?? null,
    linea_tiempo: eventos.filter((e) => EVENTOS_PUBLICOS.has(e.tipo)).map((e) => ({ tipo: e.tipo, fecha: e.creado_en })),
    fechas: { creado: p.creado_en, asignado: p.asignado_en, recogido: p.recogido_en, entregado: p.entregado_en }
  }
}
