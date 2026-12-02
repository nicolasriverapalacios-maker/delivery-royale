import { pool, transaccion } from '../db/pool.js'
import { caja } from '../lib/geo.js'
import { publicar } from '../lib/bus.js'
import { param } from './parametros.js'
import { transicionar } from './estados.js'

const SISTEMA = { tipo: 'sistema', usuarioId: null }

// Repartidores que pueden recibir este pedido ahora mismo dentro de un radio.
// Toda la elegibilidad se decide aquí, en el servidor.
export async function buscarElegibles(db, pedido, radioKm) {
  const vigenciaSeg = await param('ubicacion.vigencia_seg')
  const diasGracia = await param('suscripcion.dias_gracia')
  const lat = Number(pedido.recoleccion_lat)
  const lng = Number(pedido.recoleccion_lng)
  const c = caja(lat, lng, radioKm)
  const [filas] = await db.execute(
    `SELECT r.id, r.usuario_id,
            ROUND(ST_Distance_Sphere(POINT(r.lng, r.lat), POINT(?, ?))) AS distancia_m
       FROM repartidores r
       JOIN usuarios u ON u.id = r.usuario_id AND u.estado = 'activo' AND u.telefono_verificado_en IS NOT NULL
       JOIN suscripciones s ON s.usuario_id = r.usuario_id AND s.estado IN ('prueba','activa')
                           AND s.periodo_fin > UTC_TIMESTAMP(3) - INTERVAL ? DAY
      WHERE r.estado_verificacion = 'aprobado' AND r.disponible = TRUE
        AND r.ubicacion_en >= UTC_TIMESTAMP(3) - INTERVAL ? SECOND
        AND r.lat BETWEEN ? AND ? AND r.lng BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM pedidos p2 WHERE p2.servicio_activo_de = r.id)
        AND NOT EXISTS (SELECT 1 FROM ofertas o WHERE o.pedido_id = ? AND o.repartidor_id = r.id
                          AND o.respuesta IN ('pendiente','rechazada','aceptada'))
     HAVING distancia_m <= ?
      ORDER BY distancia_m
      LIMIT 50`,
    [lng, lat, diasGracia, vigenciaSeg, c.latMin, c.latMax, c.lngMin, c.lngMax, pedido.id, radioKm * 1000]
  )
  return filas
}

// Abre la ronda N: ofrece el pedido a los elegibles nuevos y fija cuándo vence la ronda.
// Se llama dentro de una transacción que ya bloqueó el pedido. Devuelve a quién se notificó.
export async function abrirRonda(conn, pedido, numero) {
  const rondas = await param('busqueda.rondas')
  const ronda = rondas[numero - 1]
  const elegibles = await buscarElegibles(conn, pedido, ronda.radio_km)
  for (const r of elegibles) {
    // Si el repartidor perdió este pedido en una asignación anterior, vuelve a recibirlo.
    await conn.execute(
      `INSERT INTO ofertas (pedido_id, repartidor_id, ronda, distancia_m) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE respuesta = 'pendiente', ronda = VALUES(ronda), distancia_m = VALUES(distancia_m),
                               enviada_en = UTC_TIMESTAMP(3), respondida_en = NULL`,
      [pedido.id, r.id, numero, r.distancia_m])
  }
  const vence = new Date(Date.now() + ronda.segundos * 1000)
  await conn.execute('UPDATE pedidos SET ronda = ?, radio_km = ?, ronda_vence_en = ? WHERE id = ?',
    [numero, ronda.radio_km, vence, pedido.id])
  Object.assign(pedido, { ronda: numero, radio_km: ronda.radio_km, ronda_vence_en: vence })
  return elegibles
}

export function notificarOfertas(pedidoId, elegibles) {
  for (const r of elegibles) publicar('oferta.nueva', { pedidoId, repartidorId: r.id, usuarioId: r.usuario_id, distancia_m: r.distancia_m })
}

// Retira las ofertas que siguen pendientes (pedido asignado, cancelado o sin repartidor).
export async function retirarOfertas(conn, pedidoId, respuesta = 'retirada') {
  const [pend] = await conn.execute(
    `SELECT o.repartidor_id, r.usuario_id FROM ofertas o JOIN repartidores r ON r.id = o.repartidor_id
      WHERE o.pedido_id = ? AND o.respuesta = 'pendiente'`, [pedidoId])
  await conn.execute(
    `UPDATE ofertas SET respuesta = ?, respondida_en = UTC_TIMESTAMP(3) WHERE pedido_id = ? AND respuesta = 'pendiente'`,
    [respuesta, pedidoId])
  return pend
}

// Worker: amplía el radio de los pedidos cuya ronda venció; si no quedan rondas, pasa a "sin repartidor".
export async function procesarRondasVencidas(limite = 25) {
  const [vencidos] = await pool.execute(
    `SELECT id FROM pedidos WHERE estado = 'buscando' AND ronda_vence_en <= UTC_TIMESTAMP(3)
      ORDER BY ronda_vence_en LIMIT ${Number(limite)}`)
  const rondas = await param('busqueda.rondas')
  let procesados = 0
  for (const { id } of vencidos) {
    const salida = await transaccion(async (conn) => {
      // SKIP LOCKED: si otra instancia del worker (o una aceptación) lo tiene, se salta.
      const [filas] = await conn.execute(
        `SELECT * FROM pedidos WHERE id = ? AND estado = 'buscando' AND ronda_vence_en <= UTC_TIMESTAMP(3) FOR UPDATE SKIP LOCKED`, [id])
      const pedido = filas[0]
      if (!pedido) return null
      if (pedido.ronda < rondas.length) {
        const elegibles = await abrirRonda(conn, pedido, pedido.ronda + 1)
        await conn.execute(
          `INSERT INTO eventos_pedido (pedido_id, tipo, actor_tipo, datos) VALUES (?, 'ronda_ampliada', 'sistema', ?)`,
          [pedido.id, JSON.stringify({ ronda: pedido.ronda, radio_km: pedido.radio_km, notificados: elegibles.length })])
        return { tipo: 'ronda', pedido, elegibles }
      }
      await transicionar(conn, pedido, 'sin_repartidor', SISTEMA, { campos: { ronda_vence_en: null } })
      const retirados = await retirarOfertas(conn, pedido.id, 'retirada')
      return { tipo: 'sin_repartidor', pedido, retirados }
    })
    if (!salida) continue
    procesados++
    if (salida.tipo === 'ronda') {
      notificarOfertas(salida.pedido.id, salida.elegibles)
      publicar('pedido.actualizado', { pedidoId: salida.pedido.id, negocioId: salida.pedido.negocio_id, tipo: 'ronda_ampliada' })
    } else {
      publicar('pedido.actualizado', { pedidoId: salida.pedido.id, negocioId: salida.pedido.negocio_id, tipo: 'sin_repartidor' })
      for (const r of salida.retirados) publicar('oferta.retirada', { pedidoId: salida.pedido.id, usuarioId: r.usuario_id })
    }
  }
  return procesados
}
