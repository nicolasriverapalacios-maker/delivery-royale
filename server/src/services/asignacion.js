import { transaccion, una } from '../db/pool.js'
import { publicar } from '../lib/bus.js'
import { conflicto, noExiste, prohibido } from '../middleware/errores.js'
import { bloquearPedido, transicionar } from './estados.js'
import { retirarOfertas } from './busqueda.js'
import { generarPin, renovarVigencia } from './pins.js'
import { auditar } from './auditoria.js'

// "Un pedido. Varios repartidores. Un ganador."
//
// Garantías contra la asignación duplicada (no dependen del navegador):
//  1. SELECT … FOR UPDATE sobre el pedido: las aceptaciones simultáneas se forman en fila.
//  2. UPDATE con guarda de estado y versión: solo una cambia 'buscando' → 'asignado'.
//  3. Índice único uq_pedidos_servicio_activo: un repartidor no puede tener dos servicios activos.
//  4. Idempotency-Key en la ruta: un reintento por mala conexión devuelve la misma respuesta.
export async function aceptarOferta({ usuario, repartidorId, pedidoId, ip }) {
  const actor = { tipo: 'repartidor', usuarioId: usuario.id }

  const salida = await transaccion(async (conn) => {
    const pedido = await bloquearPedido(conn, pedidoId)

    const oferta = await una(conn, 'SELECT respuesta FROM ofertas WHERE pedido_id = ? AND repartidor_id = ?', [pedidoId, repartidorId])
    // Sin oferta para este repartidor = el pedido no existe para él (no revela pedidos ajenos).
    if (!oferta) throw noExiste('Pedido no encontrado')

    if (pedido.estado !== 'buscando' || oferta.respuesta !== 'pendiente') {
      if (pedido.repartidor_id === repartidorId && pedido.estado === 'asignado') {
        return { ya: true, pedido }
      }
      if (oferta.respuesta === 'pendiente') {
        await conn.execute(`UPDATE ofertas SET respuesta = 'perdida', respondida_en = UTC_TIMESTAMP(3) WHERE pedido_id = ? AND repartidor_id = ?`,
          [pedidoId, repartidorId])
      }
      return { perdida: true, estado: pedido.estado, respuesta: oferta.respuesta }
    }

    // Se vuelve a comprobar la elegibilidad con la fila del repartidor bloqueada.
    const r = await una(conn, 'SELECT estado_verificacion, disponible FROM repartidores WHERE id = ? FOR UPDATE', [repartidorId])
    if (r.estado_verificacion !== 'aprobado') throw prohibido('Tu cuenta aún no está verificada', 'NO_VERIFICADO')
    if (!r.disponible) throw prohibido('Activa tu disponibilidad para aceptar pedidos', 'NO_DISPONIBLE')

    try {
      await transicionar(conn, pedido, 'asignado', actor, {
        campos: { repartidor_id: repartidorId, asignado_en: new Date(), ronda_vence_en: null },
        tipo: 'asignado',
        datos: { repartidor_id: repartidorId }
      })
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw conflicto('Ya tienes un servicio activo. Termínalo antes de aceptar otro.', 'SERVICIO_ACTIVO')
      throw error
    }

    await conn.execute(`UPDATE ofertas SET respuesta = 'aceptada', respondida_en = UTC_TIMESTAMP(3) WHERE pedido_id = ? AND repartidor_id = ?`,
      [pedidoId, repartidorId])
    const perdedores = await retirarOfertas(conn, pedidoId, 'perdida')
    // PIN de recolección nuevo para ESTE repartidor; el de entrega extiende su vigencia.
    await generarPin(conn, pedidoId, 'recoleccion')
    await renovarVigencia(conn, pedidoId, 'entrega')
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.aceptar', entidad: 'pedidos', entidadId: pedidoId, ip })
    return { pedido, perdedores }
  })

  if (salida.perdida) {
    const mensaje = salida.respuesta === 'rechazada'
      ? 'Ya habías rechazado este pedido'
      : salida.estado === 'cancelado' ? 'El negocio canceló este pedido' : 'Otro repartidor ganó este pedido'
    throw conflicto(mensaje, 'PEDIDO_NO_DISPONIBLE')
  }
  if (salida.ya) return { pedido_id: pedidoId, estado: 'asignado' }

  publicar('pedido.actualizado', { pedidoId, negocioId: salida.pedido.negocio_id, tipo: 'asignado' })
  for (const p of salida.perdedores) publicar('oferta.perdida', { pedidoId, usuarioId: p.usuario_id })
  return { pedido_id: pedidoId, estado: 'asignado' }
}

export async function rechazarOferta({ repartidorId, pedidoId }) {
  return transaccion(async (conn) => {
    const [r] = await conn.execute(
      `UPDATE ofertas SET respuesta = 'rechazada', respondida_en = UTC_TIMESTAMP(3)
        WHERE pedido_id = ? AND repartidor_id = ? AND respuesta = 'pendiente'`, [pedidoId, repartidorId])
    if (!r.affectedRows) throw noExiste('No tienes una oferta pendiente para este pedido')
    return { rechazada: true }
  })
}
