import { pool } from '../db/pool.js'
import { publicar } from '../lib/bus.js'
import { param } from './parametros.js'

// Vigilancia de servicios activos. Detecta excepciones y AVISA (no decide por nadie):
//  - alerta_retraso: el repartidor aceptó y no ha recogido tras `asignacion.max_min_llegada` minutos.
//    El negocio ya puede reasignar desde su panel.
//  - senal_perdida: el pedido va en camino y no llega ubicación del repartidor desde hace un rato
//    (navegador cerrado, teléfono suspendido o sin datos). El cliente deja de ver el mapa.
// Cada alerta se registra una sola vez por situación en el historial del pedido.
export async function vigilarServicios() {
  const maxMin = await param('asignacion.max_min_llegada')
  const vigenciaSeg = await param('ubicacion.vigencia_seg')
  const avisos = []

  const [tarde] = await pool.execute(
    `SELECT p.id, p.negocio_id, p.repartidor_id, TIMESTAMPDIFF(MINUTE, p.asignado_en, UTC_TIMESTAMP(3)) AS minutos
       FROM pedidos p
      WHERE p.estado = 'asignado' AND p.asignado_en < UTC_TIMESTAMP(3) - INTERVAL ? MINUTE
        AND NOT EXISTS (SELECT 1 FROM eventos_pedido e
                         WHERE e.pedido_id = p.id AND e.tipo = 'alerta_retraso' AND e.creado_en >= p.asignado_en)
      LIMIT 50`, [maxMin])
  for (const p of tarde) {
    await pool.execute(`INSERT INTO eventos_pedido (pedido_id, tipo, actor_tipo, datos) VALUES (?, 'alerta_retraso', 'sistema', ?)`,
      [p.id, JSON.stringify({ minutos: p.minutos })])
    avisos.push({ pedidoId: p.id, negocioId: p.negocio_id, repartidorId: p.repartidor_id, tipo: 'alerta_retraso' })
  }

  const [sinSenal] = await pool.execute(
    `SELECT p.id, p.negocio_id, p.repartidor_id
       FROM pedidos p JOIN repartidores r ON r.id = p.repartidor_id
      WHERE p.estado = 'en_camino'
        AND COALESCE(r.ubicacion_en, p.recogido_en) < UTC_TIMESTAMP(3) - INTERVAL ? SECOND
        AND NOT EXISTS (SELECT 1 FROM eventos_pedido e
                         WHERE e.pedido_id = p.id AND e.tipo = 'senal_perdida'
                           AND e.creado_en >= GREATEST(COALESCE(r.ubicacion_en, p.recogido_en), p.recogido_en))
      LIMIT 50`, [vigenciaSeg * 2])
  for (const p of sinSenal) {
    await pool.execute(`INSERT INTO eventos_pedido (pedido_id, tipo, actor_tipo) VALUES (?, 'senal_perdida', 'sistema')`, [p.id])
    avisos.push({ pedidoId: p.id, negocioId: p.negocio_id, repartidorId: p.repartidor_id, tipo: 'senal_perdida' })
  }

  for (const a of avisos) publicar('pedido.actualizado', a)
  return avisos
}
