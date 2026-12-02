import { Router } from 'express'
import { z } from 'zod'
import { pool, una } from '../db/pool.js'
import { esquemas as e } from '../lib/esquemas.js'
import { validar, idParam } from '../middleware/validar.js'
import { requiereSesion, requiereRol, cargarNegocio, requiereSuscripcion, requiereTelefonoVerificado } from '../middleware/auth.js'
import { idempotente } from '../middleware/idempotencia.js'
import { limitePin } from '../middleware/limites.js'
import { conflicto, invalido, noExiste } from '../middleware/errores.js'
import * as pedidos from '../services/pedidos.js'
import { crearEnlace, enlaceVigente } from '../services/seguimiento.js'
import { crearIncidencia, listarIncidencias, TIPOS_INCIDENCIA } from '../services/incidencias.js'
import { estadoSuscripcion, historialPagos } from '../services/suscripciones.js'
import { auditar } from '../services/auditoria.js'
import { transaccion } from '../db/pool.js'
import { bloquearPedido, ESTADOS_ABIERTOS } from '../services/estados.js'
import { publicar } from '../lib/bus.js'

export const negocio = Router()
negocio.use(requiereSesion, requiereRol('negocio'), cargarNegocio)

const ctx = (req) => ({ negocio: req.negocio, usuario: req.usuario, ip: req.ip })

// ── Perfil del establecimiento ──
negocio.get('/perfil', (req, res) => res.json(req.negocio))

negocio.put('/perfil', validar(z.object({
  nombre: e.texto(120),
  giro: e.textoOpcional(60),
  telefono_contacto: e.telefono.optional().nullable(),
  direccion: e.texto(255),
  referencias: e.textoOpcional(255),
  lat: e.lat,
  lng: e.lng
})), async (req, res) => {
  const d = req.datos
  await pool.execute(
    `UPDATE negocios SET nombre = ?, giro = ?, telefono_contacto = ?, direccion = ?, referencias = ?, lat = ?, lng = ? WHERE id = ?`,
    [d.nombre, d.giro, d.telefono_contacto ?? null, d.direccion, d.referencias, d.lat, d.lng, req.negocio.id])
  await auditar(pool, { usuarioId: req.usuario.id, accion: 'negocio.perfil', entidad: 'negocios', entidadId: req.negocio.id, ip: req.ip })
  res.json(await una(pool, 'SELECT * FROM negocios WHERE id = ?', [req.negocio.id]))
})

negocio.get('/resumen', async (req, res) => {
  const [porEstado] = await pool.execute(
    `SELECT estado, COUNT(*) AS n FROM pedidos WHERE negocio_id = ? AND creado_en >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY GROUP BY estado`,
    [req.negocio.id])
  const pendientes = await una(pool,
    `SELECT COUNT(*) AS n, COALESCE(SUM(l.monto_mxn), 0) AS total FROM liquidaciones l JOIN pedidos p ON p.id = l.pedido_id
      WHERE p.negocio_id = ? AND l.estado IN ('pendiente','reportado_pagado')`, [req.negocio.id])
  res.json({ ultimas_24h: Object.fromEntries(porEstado.map((f) => [f.estado, f.n])), liquidaciones_pendientes: pendientes })
})

// ── Pedidos ──
const lugar = z.object({ direccion: e.texto(255), referencias: e.textoOpcional(255), lat: e.lat, lng: e.lng })
const esquemaPedido = z.object({
  folio_externo: e.texto(40),
  recoleccion: lugar.optional(),
  entrega: lugar,
  destinatario: z.object({ nombre: e.texto(80), telefono: e.telefono.optional().nullable() }),
  descripcion_paquete: e.textoOpcional(160),
  instrucciones: e.textoOpcional(500),
  tarifa: e.dinero
})

negocio.post('/pedidos', requiereTelefonoVerificado, requiereSuscripcion, idempotente(), validar(esquemaPedido), async (req, res) => {
  const d = req.datos
  if (!d.recoleccion) {
    const n = req.negocio
    if (n.lat === null || !n.direccion) throw invalido('Registra la dirección y ubicación de tu negocio o indica el punto de recolección')
    d.recoleccion = { direccion: n.direccion, referencias: n.referencias, lat: Number(n.lat), lng: Number(n.lng) }
  }
  d.destinatario.telefono ??= null
  res.status(201).json(await pedidos.crearPedido({ ...ctx(req), datos: d }))
})

negocio.get('/pedidos', validar(z.object({
  estado: z.enum(['abiertos', 'buscando', 'sin_repartidor', 'asignado', 'en_camino', 'entregado', 'no_entregado', 'devuelto', 'cancelado']).optional(),
  q: z.string().trim().max(40).optional(),
  pagina: z.coerce.number().int().min(1).max(1000).default(1)
}), 'query'), async (req, res) => {
  const { estado, q, pagina } = req.datos
  const filtros = ['p.negocio_id = ?']
  const params = [req.negocio.id]
  if (estado === 'abiertos') filtros.push(`p.estado IN (${ESTADOS_ABIERTOS.map(() => '?').join(',')})`), params.push(...ESTADOS_ABIERTOS)
  else if (estado) filtros.push('p.estado = ?'), params.push(estado)
  if (q) filtros.push('(p.folio_externo LIKE ? OR p.destinatario_nombre LIKE ?)'), params.push(`%${q}%`, `%${q}%`)
  const porPagina = 25
  const [filas] = await pool.execute(
    `SELECT p.id, p.folio_externo, p.estado, p.tarifa, p.entrega_direccion, p.destinatario_nombre, p.ronda, p.radio_km,
            p.creado_en, p.asignado_en, p.recogido_en, p.entregado_en, p.cerrado_en,
            r.nombre AS repartidor_nombre,
            (SELECT COUNT(*) FROM ofertas o WHERE o.pedido_id = p.id AND o.respuesta = 'pendiente') AS ofertas_pendientes
       FROM pedidos p LEFT JOIN repartidores r ON r.id = p.repartidor_id
      WHERE ${filtros.join(' AND ')}
      ORDER BY p.id DESC LIMIT ${porPagina + 1} OFFSET ${(pagina - 1) * porPagina}`, params)
  res.json({ pedidos: filas.slice(0, porPagina), pagina, hay_mas: filas.length > porPagina })
})

negocio.get('/pedidos/:id', async (req, res) => {
  const id = idParam(req)
  const p = await una(pool, 'SELECT * FROM pedidos WHERE id = ? AND negocio_id = ?', [id, req.negocio.id])
  if (!p) throw noExiste('Pedido no encontrado')
  const repartidor = p.repartidor_id ? await una(pool,
    `SELECT r.id, r.nombre, r.apellidos, u.telefono, r.lat, r.lng, r.ubicacion_en,
            v.tipo AS vehiculo_tipo, v.marca_modelo AS vehiculo_modelo, v.color AS vehiculo_color, v.placa AS vehiculo_placa
       FROM repartidores r JOIN usuarios u ON u.id = r.usuario_id
       LEFT JOIN vehiculos v ON v.repartidor_id = r.id AND v.activo = TRUE WHERE r.id = ?`, [p.repartidor_id]) : null
  // Ubicación y teléfono del repartidor: solo mientras el servicio está activo.
  if (repartidor && !['asignado', 'en_camino', 'no_entregado'].includes(p.estado)) {
    repartidor.lat = repartidor.lng = repartidor.ubicacion_en = repartidor.telefono = null
  }
  const [eventos] = await pool.execute(
    'SELECT id, tipo, estado_anterior, estado_nuevo, actor_tipo, datos, creado_en FROM eventos_pedido WHERE pedido_id = ? ORDER BY id', [id])
  const liquidacion = await una(pool, 'SELECT id, monto_mxn, estado, metodo, reportado_en, confirmado_en FROM liquidaciones WHERE pedido_id = ?', [id])
  const incidencias = await listarIncidencias('i.pedido_id = ?', [id])
  const ofertas = await una(pool,
    `SELECT COUNT(*) AS enviadas, SUM(respuesta = 'pendiente') AS pendientes, SUM(respuesta = 'rechazada') AS rechazadas
       FROM ofertas WHERE pedido_id = ?`, [id])
  res.json({ pedido: p, repartidor, eventos, liquidacion, incidencias, ofertas, enlace: await enlaceVigente(pool, id) })
})

const motivo = z.object({ motivo: e.texto(255) })

negocio.post('/pedidos/:id/cancelar', validar(motivo), async (req, res) =>
  res.json(await pedidos.cancelarPorNegocio({ ...ctx(req), pedidoId: idParam(req), motivo: req.datos.motivo })))

negocio.post('/pedidos/:id/reasignar', async (req, res) =>
  res.json(await pedidos.reasignarPorNegocio({ ...ctx(req), pedidoId: idParam(req) })))

negocio.post('/pedidos/:id/relanzar', requiereSuscripcion, validar(z.object({ tarifa: e.dinero.optional() })), async (req, res) =>
  res.json(await pedidos.relanzar({ ...ctx(req), pedidoId: idParam(req), tarifa: req.datos.tarifa })))

negocio.post('/pedidos/:id/recoleccion', limitePin, validar(z.object({ pin: e.pin })), async (req, res) =>
  res.json(await pedidos.confirmarRecoleccion({ ...ctx(req), pedidoId: idParam(req), pin: req.datos.pin })))

negocio.post('/pedidos/:id/reintentar', async (req, res) =>
  res.json(await pedidos.reintentarEntrega({ ...ctx(req), pedidoId: idParam(req) })))

negocio.post('/pedidos/:id/devolucion', async (req, res) =>
  res.json(await pedidos.confirmarDevolucion({ ...ctx(req), pedidoId: idParam(req) })))

// Genera un enlace nuevo y anula el anterior (por si se compartió con quien no debía).
negocio.post('/pedidos/:id/enlace', async (req, res) => {
  const id = idParam(req)
  const url = await transaccion(async (conn) => {
    const p = await bloquearPedido(conn, id)
    if (p.negocio_id !== req.negocio.id) throw noExiste('Pedido no encontrado')
    if (!ESTADOS_ABIERTOS.includes(p.estado)) throw conflicto('El pedido ya está cerrado', 'PEDIDO_CERRADO')
    const nueva = await crearEnlace(conn, id)
    await auditar(conn, { usuarioId: req.usuario.id, accion: 'pedido.enlace_regenerado', entidad: 'pedidos', entidadId: id, ip: req.ip })
    return nueva
  })
  publicar('enlace.revocado', { pedidoId: id })
  res.json({ url })
})

negocio.post('/pedidos/:id/incidencias', validar(z.object({ tipo: z.enum(TIPOS_INCIDENCIA), descripcion: e.texto(1000, 5) })), async (req, res) => {
  const id = idParam(req)
  const p = await una(pool, 'SELECT id FROM pedidos WHERE id = ? AND negocio_id = ?', [id, req.negocio.id])
  if (!p) throw noExiste('Pedido no encontrado')
  res.status(201).json(await crearIncidencia({ pedidoId: id, reportadoPorTipo: 'negocio', reportadoPorId: req.usuario.id, ...req.datos }))
})

negocio.get('/incidencias', async (req, res) => res.json(await listarIncidencias('p.negocio_id = ?', [req.negocio.id])))

// ── Liquidaciones: el negocio paga directamente al repartidor; aquí se registra el estado ──
negocio.get('/liquidaciones', async (req, res) => {
  const [filas] = await pool.execute(
    `SELECT l.id, l.pedido_id, p.folio_externo, l.monto_mxn, l.estado, l.metodo, l.reportado_en, l.confirmado_en, l.nota, l.creado_en,
            r.nombre AS repartidor_nombre
       FROM liquidaciones l JOIN pedidos p ON p.id = l.pedido_id JOIN repartidores r ON r.id = p.repartidor_id
      WHERE p.negocio_id = ? ORDER BY l.id DESC LIMIT 200`, [req.negocio.id])
  res.json(filas)
})

async function cambiarLiquidacion(req, nuevo, permitidos, nota) {
  const id = idParam(req)
  const [r] = await pool.execute(
    `UPDATE liquidaciones l JOIN pedidos p ON p.id = l.pedido_id
        SET l.estado = ?, l.confirmado_en = IF(? = 'confirmado', UTC_TIMESTAMP(3), l.confirmado_en), l.nota = COALESCE(?, l.nota)
      WHERE l.id = ? AND p.negocio_id = ? AND l.estado IN (${permitidos.map(() => '?').join(',')})`,
    [nuevo, nuevo, nota ?? null, id, req.negocio.id, ...permitidos])
  if (!r.affectedRows) throw conflicto('Esta liquidación no se puede modificar así', 'LIQUIDACION_ESTADO')
  await auditar(pool, { usuarioId: req.usuario.id, accion: `liquidacion.${nuevo}`, entidad: 'liquidaciones', entidadId: id, ip: req.ip })
  return { id, estado: nuevo }
}

negocio.post('/liquidaciones/:id/confirmar', validar(z.object({ nota: e.textoOpcional(255) })), async (req, res) =>
  res.json(await cambiarLiquidacion(req, 'confirmado', ['pendiente', 'reportado_pagado', 'disputado'], req.datos.nota)))

negocio.post('/liquidaciones/:id/disputar', validar(z.object({ nota: e.texto(255) })), async (req, res) =>
  res.json(await cambiarLiquidacion(req, 'disputado', ['reportado_pagado'], req.datos.nota)))

// ── Suscripción ──
negocio.get('/suscripcion', async (req, res) =>
  res.json({ ...(await estadoSuscripcion(pool, req.usuario.id)), pagos: await historialPagos(req.usuario.id) }))
