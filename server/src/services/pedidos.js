import { transaccion } from '../db/pool.js'
import { publicar } from '../lib/bus.js'
import { conflicto, invalido, noExiste, ErrorHttp } from '../middleware/errores.js'
import { bloquearPedido, transicionar, registrarEvento } from './estados.js'
import { abrirRonda, notificarOfertas, retirarOfertas } from './busqueda.js'
import { comprobarPin, eliminarPin, generarPin, mensajePin, renovarVigencia } from './pins.js'
import { crearEnlace, programarCaducidad } from './seguimiento.js'
import { auditar } from './auditoria.js'
import { param } from './parametros.js'

const avisar = (pedido, tipo, extra = {}) =>
  publicar('pedido.actualizado', { pedidoId: pedido.id, negocioId: pedido.negocio_id, repartidorId: pedido.repartidor_id, tipo, ...extra })

// Bloquea el pedido y comprueba que pertenezca al negocio. Un pedido ajeno responde 404.
async function pedidoDelNegocio(conn, pedidoId, negocioId) {
  const p = await bloquearPedido(conn, pedidoId)
  if (p.negocio_id !== negocioId) throw noExiste('Pedido no encontrado')
  return p
}

async function pedidoDelRepartidor(conn, pedidoId, repartidorId) {
  const p = await bloquearPedido(conn, pedidoId)
  if (p.repartidor_id !== repartidorId) throw noExiste('Pedido no encontrado')
  return p
}

function errorPin(resultado) {
  const estado = resultado.motivo === 'bloqueado' ? 423 : 400
  return new ErrorHttp(estado, mensajePin(resultado), `PIN_${resultado.motivo.toUpperCase()}`,
    resultado.restantes !== undefined ? { intentos_restantes: resultado.restantes } : undefined)
}

// ── Negocio crea la solicitud ──
export async function crearPedido({ negocio, usuario, datos, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  try {
    const salida = await transaccion(async (conn) => {
      const [r] = await conn.execute(
        `INSERT INTO pedidos (negocio_id, folio_externo, recoleccion_direccion, recoleccion_referencias, recoleccion_lat, recoleccion_lng,
                              entrega_direccion, entrega_referencias, entrega_lat, entrega_lng,
                              destinatario_nombre, destinatario_telefono, descripcion_paquete, instrucciones, tarifa)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [negocio.id, datos.folio_externo, datos.recoleccion.direccion, datos.recoleccion.referencias, datos.recoleccion.lat, datos.recoleccion.lng,
          datos.entrega.direccion, datos.entrega.referencias, datos.entrega.lat, datos.entrega.lng,
          datos.destinatario.nombre, datos.destinatario.telefono, datos.descripcion_paquete, datos.instrucciones, datos.tarifa])
      const pedido = await bloquearPedido(conn, r.insertId)
      await registrarEvento(conn, pedido.id, { tipo: 'creado', nuevo: 'buscando', actor, datos: { tarifa: datos.tarifa } })
      await generarPin(conn, pedido.id, 'entrega')
      const enlace = await crearEnlace(conn, pedido.id)
      const elegibles = await abrirRonda(conn, pedido, 1)
      await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.crear', entidad: 'pedidos', entidadId: pedido.id, ip })
      return { pedido, enlace, elegibles }
    })
    notificarOfertas(salida.pedido.id, salida.elegibles)
    avisar(salida.pedido, 'creado')
    return { id: salida.pedido.id, estado: 'buscando', enlace_seguimiento: salida.enlace, notificados: salida.elegibles.length }
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw conflicto('Ya registraste un pedido con ese identificador', 'FOLIO_DUPLICADO')
    throw error
  }
}

// ── Negocio cancela (solo antes de la recolección; después, se abre una incidencia) ──
export async function cancelarPorNegocio({ negocio, usuario, pedidoId, motivo, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    if (!['buscando', 'sin_repartidor', 'asignado'].includes(p.estado)) {
      throw conflicto('El paquete ya fue recolectado. Reporta una incidencia en su lugar.', 'NO_CANCELABLE')
    }
    const repartidorPrevio = p.repartidor_id
    await transicionar(conn, p, 'cancelado', actor, {
      campos: { cancelado_por: 'negocio', motivo_cierre: motivo, cerrado_en: new Date(), ronda_vence_en: null },
      datos: { motivo, repartidor_id: repartidorPrevio }
    })
    const retirados = await retirarOfertas(conn, p.id)
    await programarCaducidad(conn, p.id)
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.cancelar', entidad: 'pedidos', entidadId: p.id, ip, datos: { motivo } })
    return { p, retirados, repartidorPrevio }
  })
  avisar(salida.p, 'cancelado', { repartidorId: salida.repartidorPrevio })
  for (const r of salida.retirados) publicar('oferta.retirada', { pedidoId, usuarioId: r.usuario_id })
  return { id: pedidoId, estado: 'cancelado' }
}

// Devuelve un pedido asignado a la búsqueda. El repartidor anterior no vuelve a recibirlo.
async function devolverABusqueda(conn, p, actor, tipo, datos) {
  const anterior = p.repartidor_id
  await transicionar(conn, p, 'buscando', actor, {
    campos: { repartidor_id: null, asignado_en: null }, tipo, datos: { ...datos, repartidor_id: anterior }
  })
  await conn.execute(`UPDATE ofertas SET respuesta = 'rechazada' WHERE pedido_id = ? AND repartidor_id = ?`, [p.id, anterior])
  await eliminarPin(conn, p.id, 'recoleccion')   // el PIN que vio el repartidor anterior deja de servir
  const elegibles = await abrirRonda(conn, p, 1)
  return { anterior, elegibles }
}

// ── Repartidor cancela antes de recolectar ──
export async function liberarPorRepartidor({ usuario, repartidorId, pedidoId, motivo, ip }) {
  const actor = { tipo: 'repartidor', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelRepartidor(conn, pedidoId, repartidorId)
    if (p.estado !== 'asignado') throw conflicto('Solo puedes cancelar antes de recoger el paquete. Reporta una incidencia.', 'NO_CANCELABLE')
    const r = await devolverABusqueda(conn, p, actor, 'repartidor_cancelo', { motivo })
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.repartidor_cancelo', entidad: 'pedidos', entidadId: p.id, ip, datos: { motivo } })
    return { p, ...r }
  })
  notificarOfertas(pedidoId, salida.elegibles)
  avisar(salida.p, 'repartidor_cancelo')
  return { id: pedidoId, estado: 'buscando' }
}

// ── Negocio pide reasignar porque el repartidor no llegó ──
export async function reasignarPorNegocio({ negocio, usuario, pedidoId, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const maxMin = await param('asignacion.max_min_llegada')
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    if (p.estado !== 'asignado') throw conflicto('Solo se puede reasignar un pedido asignado y no recolectado', 'NO_REASIGNABLE')
    const minutos = (Date.now() - new Date(p.asignado_en).getTime()) / 60_000
    if (minutos < maxMin) {
      throw conflicto(`Podrás reasignar si el repartidor no llega en ${Math.ceil(maxMin - minutos)} min más`, 'MUY_PRONTO',
        { minutos_restantes: Math.ceil(maxMin - minutos) })
    }
    const r = await devolverABusqueda(conn, p, actor, 'reasignado', { motivo: 'no_llego' })
    await conn.execute(
      `INSERT INTO incidencias (pedido_id, reportado_por_tipo, reportado_por_id, tipo, descripcion)
       VALUES (?, 'negocio', ?, 'no_llego', ?)`,
      [p.id, usuario.id, `El repartidor asignado no llegó en ${Math.round(minutos)} min; el pedido se reasignó.`])
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.reasignar', entidad: 'pedidos', entidadId: p.id, ip })
    return { p, ...r }
  })
  notificarOfertas(pedidoId, salida.elegibles)
  avisar(salida.p, 'reasignado', { repartidorId: salida.anterior })
  return { id: pedidoId, estado: 'buscando' }
}

// ── Negocio relanza un pedido que se quedó sin repartidor (puede subir la tarifa) ──
export async function relanzar({ negocio, usuario, pedidoId, tarifa, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    if (tarifa !== undefined && tarifa < Number(p.tarifa)) throw invalido('La nueva tarifa no puede ser menor a la actual')
    await transicionar(conn, p, 'buscando', actor, {
      campos: tarifa !== undefined ? { tarifa } : {}, tipo: 'relanzado', datos: { tarifa: tarifa ?? Number(p.tarifa) }
    })
    // abrirRonda vuelve a ofrecerlo a quienes lo recibieron antes (salvo a quien lo rechazó).
    const elegibles = await abrirRonda(conn, p, 1)
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.relanzar', entidad: 'pedidos', entidadId: p.id, ip })
    return { p, elegibles }
  })
  notificarOfertas(pedidoId, salida.elegibles)
  avisar(salida.p, 'relanzado')
  return { id: pedidoId, estado: 'buscando', notificados: salida.elegibles.length }
}

// ── Recolección: el NEGOCIO captura el PIN que le muestra el repartidor asignado ──
export async function confirmarRecoleccion({ negocio, usuario, pedidoId, pin, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    if (p.estado !== 'asignado') throw conflicto('Este pedido no está esperando recolección', 'ESTADO_INVALIDO')
    const r = await comprobarPin(conn, p.id, 'recoleccion', pin, actor, ip)
    if (!r.ok) return { error: r }
    await transicionar(conn, p, 'en_camino', actor, { campos: { recogido_en: new Date() }, datos: { pin: 'correcto' } })
    return { p }
  })
  if (salida.error) throw errorPin(salida.error)  // el intento fallido ya quedó guardado
  avisar(salida.p, 'en_camino')
  return { id: pedidoId, estado: 'en_camino' }
}

// ── Entrega: el REPARTIDOR captura el PIN que le da el cliente ──
export async function confirmarEntrega({ usuario, repartidorId, pedidoId, pin, ip }) {
  const actor = { tipo: 'repartidor', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelRepartidor(conn, pedidoId, repartidorId)
    if (p.estado !== 'en_camino') throw conflicto('Este pedido no está en camino', 'ESTADO_INVALIDO')
    const r = await comprobarPin(conn, p.id, 'entrega', pin, actor, ip)
    if (!r.ok) return { error: r }
    const ahora = new Date()
    await transicionar(conn, p, 'entregado', actor, { campos: { entregado_en: ahora, cerrado_en: ahora }, datos: { pin: 'correcto' } })
    // El negocio paga directamente al repartidor; aquí solo se registra que hay un pago pendiente.
    await conn.execute('INSERT INTO liquidaciones (pedido_id, monto_mxn) VALUES (?, ?)', [p.id, p.tarifa])
    await programarCaducidad(conn, p.id)
    return { p }
  })
  if (salida.error) throw errorPin(salida.error)
  avisar(salida.p, 'entregado')
  return { id: pedidoId, estado: 'entregado' }
}

// ── No se pudo entregar (cliente no responde, dirección incorrecta, rechazo) ──
export async function marcarNoEntregado({ usuario, repartidorId, pedidoId, motivo, detalle, ip }) {
  const actor = { tipo: 'repartidor', usuarioId: usuario.id }
  const tipoIncidencia = { cliente_no_responde: 'cliente_no_responde', direccion_incorrecta: 'direccion_incorrecta' }[motivo] ?? 'otro'
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelRepartidor(conn, pedidoId, repartidorId)
    if (p.estado !== 'en_camino') throw conflicto('Este pedido no está en camino', 'ESTADO_INVALIDO')
    await transicionar(conn, p, 'no_entregado', actor, { datos: { motivo } })
    await conn.execute(
      `INSERT INTO incidencias (pedido_id, reportado_por_tipo, reportado_por_id, tipo, descripcion)
       VALUES (?, 'repartidor', ?, ?, ?)`, [p.id, usuario.id, tipoIncidencia, detalle || `No entregado: ${motivo}`])
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.no_entregado', entidad: 'pedidos', entidadId: p.id, ip, datos: { motivo } })
    return { p }
  })
  avisar(salida.p, 'no_entregado')
  return { id: pedidoId, estado: 'no_entregado' }
}

// ── Tras un "no entregado", el negocio decide: reintentar o recibir la devolución ──
export async function reintentarEntrega({ negocio, usuario, pedidoId, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    await transicionar(conn, p, 'en_camino', actor, { tipo: 'reintento_entrega' })
    await renovarVigencia(conn, p.id, 'entrega')
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.reintentar', entidad: 'pedidos', entidadId: p.id, ip })
    return { p }
  })
  avisar(salida.p, 'reintento_entrega')
  return { id: pedidoId, estado: 'en_camino' }
}

export async function confirmarDevolucion({ negocio, usuario, pedidoId, ip }) {
  const actor = { tipo: 'negocio', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await pedidoDelNegocio(conn, pedidoId, negocio.id)
    await transicionar(conn, p, 'devuelto', actor, { campos: { cerrado_en: new Date() } })
    await programarCaducidad(conn, p.id)
    await auditar(conn, { usuarioId: usuario.id, accion: 'pedido.devuelto', entidad: 'pedidos', entidadId: p.id, ip })
    return { p }
  })
  avisar(salida.p, 'devuelto')
  return { id: pedidoId, estado: 'devuelto' }
}

// ── Admin: cancelar en cualquier estado abierto (con motivo, auditado) ──
export async function cancelarPorAdmin({ usuario, pedidoId, motivo, ip }) {
  const actor = { tipo: 'admin', usuarioId: usuario.id }
  const salida = await transaccion(async (conn) => {
    const p = await bloquearPedido(conn, pedidoId)
    if (!['buscando', 'sin_repartidor', 'asignado'].includes(p.estado)) {
      throw conflicto('Con el paquete ya recolectado, resuélvelo con una incidencia (entregado o devuelto).', 'NO_CANCELABLE')
    }
    const previo = p.repartidor_id
    await transicionar(conn, p, 'cancelado', actor, {
      campos: { cancelado_por: 'admin', motivo_cierre: motivo, cerrado_en: new Date(), ronda_vence_en: null }, datos: { motivo }
    })
    await retirarOfertas(conn, p.id)
    await programarCaducidad(conn, p.id)
    await auditar(conn, { usuarioId: usuario.id, accion: 'admin.pedido_cancelar', entidad: 'pedidos', entidadId: p.id, ip, datos: { motivo } })
    return { p, previo }
  })
  avisar(salida.p, 'cancelado', { repartidorId: salida.previo })
  return { id: pedidoId, estado: 'cancelado' }
}

// ── Admin: regenerar un PIN bloqueado o vencido (tras verificar la situación) ──
export async function regenerarPin({ usuario, pedidoId, tipo, ip }) {
  if (!['recoleccion', 'entrega'].includes(tipo)) throw invalido('Tipo de PIN inválido')
  await transaccion(async (conn) => {
    const p = await bloquearPedido(conn, pedidoId)
    const valido = tipo === 'recoleccion' ? p.estado === 'asignado' : ['buscando', 'sin_repartidor', 'asignado', 'en_camino', 'no_entregado'].includes(p.estado)
    if (!valido) throw conflicto('En este estado no se necesita ese PIN', 'ESTADO_INVALIDO')
    await generarPin(conn, p.id, tipo)
    await registrarEvento(conn, p.id, { tipo: 'pin_regenerado', actor: { tipo: 'admin', usuarioId: usuario.id }, datos: { tipo_pin: tipo } })
    await auditar(conn, { usuarioId: usuario.id, accion: 'admin.pin_regenerar', entidad: 'pedidos', entidadId: p.id, ip, datos: { tipo } })
  })
  publicar('pedido.actualizado', { pedidoId, tipo: 'pin_regenerado' })
  return { regenerado: true }
}
