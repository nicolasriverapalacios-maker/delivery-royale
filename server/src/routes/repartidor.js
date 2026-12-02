import { Router } from 'express'
import { z } from 'zod'
import { pool, transaccion, una } from '../db/pool.js'
import { esquemas as e } from '../lib/esquemas.js'
import { validar, idParam } from '../middleware/validar.js'
import { requiereSesion, requiereRol, cargarRepartidor, requiereSuscripcion, requiereTelefonoVerificado } from '../middleware/auth.js'
import { idempotente } from '../middleware/idempotencia.js'
import { limitePin } from '../middleware/limites.js'
import { conflicto, invalido, noExiste, prohibido } from '../middleware/errores.js'
import { subida, verificarFirma } from '../lib/archivos.js'
import { distanciaM } from '../lib/geo.js'
import { publicar } from '../lib/bus.js'
import { aceptarOferta, rechazarOferta } from '../services/asignacion.js'
import * as pedidos from '../services/pedidos.js'
import { leerPin } from '../services/pins.js'
import { crearIncidencia, listarIncidencias, TIPOS_INCIDENCIA } from '../services/incidencias.js'
import { estadoSuscripcion, historialPagos } from '../services/suscripciones.js'
import { auditar } from '../services/auditoria.js'

export const repartidor = Router()
repartidor.use(requiereSesion, requiereRol('repartidor'), cargarRepartidor)

const ctx = (req) => ({ usuario: req.usuario, repartidorId: req.repartidor.id, ip: req.ip })

// ── Perfil y vehículo ──
repartidor.get('/perfil', async (req, res) => {
  const vehiculo = await una(pool, 'SELECT id, tipo, marca_modelo, color, placa FROM vehiculos WHERE repartidor_id = ? AND activo = TRUE', [req.repartidor.id])
  const [documentos] = await pool.execute(
    'SELECT id, tipo_documento, estado, motivo_rechazo, creado_en FROM verificaciones WHERE repartidor_id = ? ORDER BY id DESC', [req.repartidor.id])
  res.json({ ...req.repartidor, vehiculo, documentos, faltantes: await documentosFaltantes(req.repartidor.id) })
})

repartidor.put('/perfil', validar(z.object({ nombre: e.texto(80), apellidos: e.textoOpcional(120) })), async (req, res) => {
  await pool.execute('UPDATE repartidores SET nombre = ?, apellidos = ? WHERE id = ?', [req.datos.nombre, req.datos.apellidos, req.repartidor.id])
  res.json({ actualizado: true })
})

const MOTORIZADOS = ['motocicleta', 'automovil']

repartidor.put('/vehiculo', validar(z.object({
  tipo: z.enum(['bicicleta', 'motocicleta', 'automovil', 'a_pie']),
  marca_modelo: e.textoOpcional(80),
  color: e.textoOpcional(30),
  placa: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,15}$/, 'Placa inválida').optional().nullable()
}).refine((v) => !MOTORIZADOS.includes(v.tipo) || v.placa, { message: 'La placa es obligatoria para moto o auto', path: ['placa'] })),
async (req, res) => {
  const d = req.datos
  await transaccion(async (conn) => {
    await conn.execute('UPDATE vehiculos SET activo = FALSE WHERE repartidor_id = ? AND activo = TRUE', [req.repartidor.id])
    await conn.execute('INSERT INTO vehiculos (repartidor_id, tipo, marca_modelo, color, placa) VALUES (?, ?, ?, ?, ?)',
      [req.repartidor.id, d.tipo, d.marca_modelo, d.color, d.placa ?? null])
    // Un cambio de vehículo de un repartidor aprobado requiere volver a revisar sus documentos.
    if (req.repartidor.estado_verificacion === 'aprobado' && (await documentosFaltantes(req.repartidor.id, conn)).length) {
      await conn.execute(`UPDATE repartidores SET estado_verificacion = 'incompleto', disponible = FALSE WHERE id = ?`, [req.repartidor.id])
    }
  })
  await actualizarEstadoVerificacion(req.repartidor.id)
  res.json({ actualizado: true })
})

// ── Documentos de verificación ──
async function documentosFaltantes(repartidorId, db = pool) {
  const v = await una(db, 'SELECT tipo FROM vehiculos WHERE repartidor_id = ? AND activo = TRUE', [repartidorId])
  const requeridos = ['identificacion', 'selfie', ...(v && MOTORIZADOS.includes(v.tipo) ? ['licencia', 'tarjeta_circulacion'] : [])]
  const [docs] = await db.execute(
    `SELECT DISTINCT tipo_documento FROM verificaciones WHERE repartidor_id = ? AND estado IN ('pendiente','aprobado')`, [repartidorId])
  const tiene = new Set(docs.map((d) => d.tipo_documento))
  return [...(v ? [] : ['vehiculo']), ...requeridos.filter((t) => !tiene.has(t))]
}

// Cuando el expediente está completo pasa a revisión del administrador.
async function actualizarEstadoVerificacion(repartidorId) {
  const faltan = await documentosFaltantes(repartidorId)
  if (!faltan.length) {
    await pool.execute(`UPDATE repartidores SET estado_verificacion = 'en_revision' WHERE id = ? AND estado_verificacion IN ('incompleto','rechazado')`, [repartidorId])
  }
}

const archivoDoc = subida('verificaciones')

repartidor.post('/documentos', archivoDoc.single('archivo'), async (req, res) => {
  const tipo = z.enum(['identificacion', 'selfie', 'licencia', 'tarjeta_circulacion', 'comprobante_domicilio']).safeParse(req.body?.tipo_documento)
  if (!tipo.success) throw invalido('Tipo de documento inválido')
  const ruta = await verificarFirma(req.file)
  const [r] = await pool.execute(
    'INSERT INTO verificaciones (repartidor_id, tipo_documento, archivo_ruta, mime) VALUES (?, ?, ?, ?)',
    [req.repartidor.id, tipo.data, ruta, req.file.mimetype])
  await auditar(pool, { usuarioId: req.usuario.id, accion: 'verificacion.documento', entidad: 'verificaciones', entidadId: r.insertId, ip: req.ip, datos: { tipo: tipo.data } })
  await actualizarEstadoVerificacion(req.repartidor.id)
  res.status(201).json({ id: r.insertId, estado: 'pendiente', faltantes: await documentosFaltantes(req.repartidor.id) })
})

// ── Disponibilidad y ubicación ──
repartidor.patch('/disponibilidad', validar(z.object({ disponible: z.boolean() })), async (req, res) => {
  const { disponible } = req.datos
  if (disponible) {
    if (!req.usuario.telefono_verificado_en) throw prohibido('Verifica tu teléfono para continuar', 'TELEFONO_NO_VERIFICADO')
    if (req.repartidor.estado_verificacion !== 'aprobado') throw prohibido('Tu cuenta aún no está verificada', 'NO_VERIFICADO')
    if (!(await estadoSuscripcion(pool, req.usuario.id)).vigente) throw prohibido('Tu suscripción no está vigente', 'SUSCRIPCION_VENCIDA')
  }
  await pool.execute('UPDATE repartidores SET disponible = ? WHERE id = ?', [disponible, req.repartidor.id])
  if (!disponible) {
    // Al desconectarse, se retiran sus ofertas pendientes.
    await pool.execute(`UPDATE ofertas SET respuesta = 'retirada', respondida_en = UTC_TIMESTAMP(3) WHERE repartidor_id = ? AND respuesta = 'pendiente'`, [req.repartidor.id])
  }
  res.json({ disponible })
})

repartidor.post('/ubicacion', validar(z.object({
  lat: e.lat, lng: e.lng,
  precision_m: z.coerce.number().min(0).max(5000).optional(),
  registrada_en: z.coerce.date().optional()
})), async (req, res) => {
  const d = req.datos
  const cuando = d.registrada_en ?? new Date()
  const desfase = Date.now() - cuando.getTime()
  if (desfase < -60_000 || desfase > 15 * 60_000) throw invalido('La hora de la ubicación no es válida')

  const servicio = await una(pool, `SELECT id, negocio_id, estado FROM pedidos WHERE servicio_activo_de = ?`, [req.repartidor.id])
  if (!req.repartidor.disponible && !servicio) throw conflicto('Activa tu disponibilidad para compartir tu ubicación', 'NO_DISPONIBLE')

  // Solo se guarda la más reciente (los puntos atrasados de una reconexión no la sobrescriben).
  await pool.execute(
    `UPDATE repartidores SET lat = ?, lng = ?, ubicacion_precision_m = ?, ubicacion_en = ?
      WHERE id = ? AND (ubicacion_en IS NULL OR ubicacion_en <= ?)`,
    [d.lat, d.lng, d.precision_m ? Math.round(d.precision_m) : null, cuando, req.repartidor.id, cuando])
  if (servicio) {
    await pool.execute('INSERT INTO ubicaciones (repartidor_id, pedido_id, lat, lng, precision_m, registrada_en) VALUES (?, ?, ?, ?, ?, ?)',
      [req.repartidor.id, servicio.id, d.lat, d.lng, d.precision_m ? Math.round(d.precision_m) : null, cuando])
    publicar('ubicacion', { pedidoId: servicio.id, negocioId: servicio.negocio_id, lat: d.lat, lng: d.lng, en: cuando })
  }
  res.status(202).json({ recibida: true })
})

// ── Ofertas ──
repartidor.get('/ofertas', async (req, res) => {
  const [filas] = await pool.execute(
    `SELECT o.pedido_id, o.ronda, o.distancia_m, o.enviada_en, p.tarifa, p.ronda_vence_en,
            p.recoleccion_direccion, p.recoleccion_lat, p.recoleccion_lng, p.entrega_lat, p.entrega_lng,
            p.descripcion_paquete, n.nombre AS negocio_nombre
       FROM ofertas o JOIN pedidos p ON p.id = o.pedido_id JOIN negocios n ON n.id = p.negocio_id
      WHERE o.repartidor_id = ? AND o.respuesta = 'pendiente' AND p.estado = 'buscando'
      ORDER BY o.enviada_en DESC`, [req.repartidor.id])
  // Antes de aceptar solo se muestra la distancia del trayecto, no la dirección exacta del cliente.
  res.json(filas.map(({ entrega_lat, entrega_lng, ...o }) => ({
    ...o, trayecto_m: Math.round(distanciaM(o.recoleccion_lat, o.recoleccion_lng, entrega_lat, entrega_lng))
  })))
})

repartidor.post('/ofertas/:pedidoId/aceptar', requiereTelefonoVerificado, requiereSuscripcion, idempotente(), async (req, res) =>
  res.json(await aceptarOferta({ ...ctx(req), pedidoId: idParam(req, 'pedidoId') })))

repartidor.post('/ofertas/:pedidoId/rechazar', async (req, res) =>
  res.json(await rechazarOferta({ repartidorId: req.repartidor.id, pedidoId: idParam(req, 'pedidoId') })))

// ── Servicio activo ──
repartidor.get('/servicio', async (req, res) => {
  const p = await una(pool,
    `SELECT p.id, p.folio_externo, p.estado, p.tarifa, p.recoleccion_direccion, p.recoleccion_referencias, p.recoleccion_lat, p.recoleccion_lng,
            p.entrega_direccion, p.entrega_referencias, p.entrega_lat, p.entrega_lng, p.destinatario_nombre, p.destinatario_telefono,
            p.descripcion_paquete, p.instrucciones, p.asignado_en, p.recogido_en,
            n.nombre AS negocio_nombre, n.telefono_contacto AS negocio_telefono
       FROM pedidos p JOIN negocios n ON n.id = p.negocio_id WHERE p.servicio_activo_de = ?`, [req.repartidor.id])
  if (!p) return res.json(null)
  // El PIN de recolección solo es visible mientras hay que recoger el paquete.
  const pin = p.estado === 'asignado' ? await leerPin(pool, p.id, 'recoleccion') : null
  res.json({ ...p, pin_recoleccion: pin?.pin ?? null, pin_recoleccion_estado: pin?.estado ?? null })
})

repartidor.post('/servicio/:id/cancelar', validar(z.object({ motivo: e.texto(255) })), async (req, res) =>
  res.json(await pedidos.liberarPorRepartidor({ ...ctx(req), pedidoId: idParam(req), motivo: req.datos.motivo })))

repartidor.post('/servicio/:id/entrega', limitePin, validar(z.object({ pin: e.pin })), async (req, res) =>
  res.json(await pedidos.confirmarEntrega({ ...ctx(req), pedidoId: idParam(req), pin: req.datos.pin })))

repartidor.post('/servicio/:id/no-entregado', validar(z.object({
  motivo: z.enum(['cliente_no_responde', 'direccion_incorrecta', 'rechazado', 'otro']),
  detalle: e.textoOpcional(1000)
})), async (req, res) =>
  res.json(await pedidos.marcarNoEntregado({ ...ctx(req), pedidoId: idParam(req), ...req.datos })))

// ── Historial, ganancias y liquidaciones ──
repartidor.get('/historial', async (req, res) => {
  const [filas] = await pool.execute(
    `SELECT p.id, p.folio_externo, p.estado, p.tarifa, p.asignado_en, p.entregado_en, p.cerrado_en, n.nombre AS negocio_nombre,
            l.estado AS liquidacion_estado
       FROM pedidos p JOIN negocios n ON n.id = p.negocio_id LEFT JOIN liquidaciones l ON l.pedido_id = p.id
      WHERE p.repartidor_id = ? ORDER BY p.id DESC LIMIT 100`, [req.repartidor.id])
  res.json(filas)
})

repartidor.get('/ganancias', async (req, res) => {
  const fila = await una(pool,
    `SELECT COUNT(*) AS entregas,
            COALESCE(SUM(l.monto_mxn), 0) AS total,
            COALESCE(SUM(IF(l.estado = 'confirmado', l.monto_mxn, 0)), 0) AS cobrado,
            COALESCE(SUM(IF(l.estado IN ('pendiente','reportado_pagado'), l.monto_mxn, 0)), 0) AS por_cobrar,
            COALESCE(SUM(IF(l.estado = 'disputado', l.monto_mxn, 0)), 0) AS en_disputa,
            COALESCE(SUM(IF(p.entregado_en >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY, l.monto_mxn, 0)), 0) AS ultimos_7_dias
       FROM liquidaciones l JOIN pedidos p ON p.id = l.pedido_id WHERE p.repartidor_id = ?`, [req.repartidor.id])
  res.json(fila)
})

repartidor.get('/liquidaciones', async (req, res) => {
  const [filas] = await pool.execute(
    `SELECT l.id, l.pedido_id, p.folio_externo, n.nombre AS negocio_nombre, l.monto_mxn, l.estado, l.metodo, l.reportado_en, l.confirmado_en, l.nota, l.creado_en
       FROM liquidaciones l JOIN pedidos p ON p.id = l.pedido_id JOIN negocios n ON n.id = p.negocio_id
      WHERE p.repartidor_id = ? ORDER BY l.id DESC LIMIT 200`, [req.repartidor.id])
  res.json(filas)
})

repartidor.post('/liquidaciones/:id/reportar-pago', validar(z.object({ metodo: z.enum(['efectivo', 'transferencia', 'otro']) })), async (req, res) => {
  const id = idParam(req)
  const [r] = await pool.execute(
    `UPDATE liquidaciones l JOIN pedidos p ON p.id = l.pedido_id
        SET l.estado = 'reportado_pagado', l.metodo = ?, l.reportado_en = UTC_TIMESTAMP(3)
      WHERE l.id = ? AND p.repartidor_id = ? AND l.estado = 'pendiente'`, [req.datos.metodo, id, req.repartidor.id])
  if (!r.affectedRows) throw conflicto('Esta liquidación no está pendiente', 'LIQUIDACION_ESTADO')
  res.json({ id, estado: 'reportado_pagado' })
})

// ── Incidencias ──
repartidor.post('/pedidos/:id/incidencias', validar(z.object({ tipo: z.enum(TIPOS_INCIDENCIA), descripcion: e.texto(1000, 5) })), async (req, res) => {
  const id = idParam(req)
  const p = await una(pool, 'SELECT id FROM pedidos WHERE id = ? AND repartidor_id = ?', [id, req.repartidor.id])
  if (!p) throw noExiste('Pedido no encontrado')
  res.status(201).json(await crearIncidencia({ pedidoId: id, reportadoPorTipo: 'repartidor', reportadoPorId: req.usuario.id, ...req.datos }))
})

repartidor.get('/incidencias', async (req, res) =>
  res.json(await listarIncidencias('i.reportado_por_id = ?', [req.usuario.id])))

// ── Suscripción ──
repartidor.get('/suscripcion', async (req, res) =>
  res.json({ ...(await estadoSuscripcion(pool, req.usuario.id)), pagos: await historialPagos(req.usuario.id) }))
