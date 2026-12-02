import { Router } from 'express'
import { z } from 'zod'
import { pool, transaccion, una } from '../db/pool.js'
import { esquemas as e } from '../lib/esquemas.js'
import { validar, idParam } from '../middleware/validar.js'
import { requiereSesion, requiereRol } from '../middleware/auth.js'
import { conflicto, invalido, noExiste } from '../middleware/errores.js'
import { rutaAbsoluta } from '../lib/archivos.js'
import { publicar } from '../lib/bus.js'
import * as pedidos from '../services/pedidos.js'
import { auditar } from '../services/auditoria.js'
import { listarParametros, actualizarParametro } from '../services/parametros.js'
import { estadoSuscripcion, historialPagos, registrarPagoManual } from '../services/suscripciones.js'
import { listarIncidencias } from '../services/incidencias.js'

export const admin = Router()
admin.use(requiereSesion, requiereRol('admin'))

const paginacion = z.coerce.number().int().min(1).max(1000).default(1)
const POR_PAGINA = 50
const limiteOffset = (pagina) => `LIMIT ${POR_PAGINA} OFFSET ${(pagina - 1) * POR_PAGINA}`

// ── Estadísticas operativas ──
admin.get('/resumen', async (_req, res) => {
  const [porEstado] = await pool.query(`SELECT estado, COUNT(*) AS n FROM pedidos WHERE creado_en >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY GROUP BY estado`)
  const totales = await una(pool, `
    SELECT (SELECT COUNT(*) FROM negocios) AS negocios,
           (SELECT COUNT(*) FROM repartidores) AS repartidores,
           (SELECT COUNT(*) FROM repartidores WHERE disponible = TRUE) AS repartidores_disponibles,
           (SELECT COUNT(*) FROM repartidores WHERE estado_verificacion = 'en_revision') AS verificaciones_pendientes,
           (SELECT COUNT(*) FROM incidencias WHERE estado IN ('abierta','en_revision')) AS incidencias_abiertas,
           (SELECT COUNT(*) FROM pedidos WHERE estado IN ('buscando','asignado','en_camino','no_entregado')) AS pedidos_activos`)
  const semana = await una(pool, `
    SELECT COUNT(*) AS pedidos,
           SUM(estado = 'entregado') AS entregados,
           SUM(estado = 'cancelado') AS cancelados,
           SUM(EXISTS (SELECT 1 FROM eventos_pedido e WHERE e.pedido_id = p.id AND e.tipo = 'sin_repartidor')) AS sin_repartidor,
           ROUND(AVG(TIMESTAMPDIFF(SECOND, creado_en, asignado_en))) AS seg_promedio_asignacion,
           ROUND(AVG(TIMESTAMPDIFF(MINUTE, recogido_en, entregado_en))) AS min_promedio_entrega
      FROM pedidos p WHERE creado_en >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY`)
  res.json({ ultimas_24h: Object.fromEntries(porEstado.map((f) => [f.estado, f.n])), totales, ultimos_7_dias: semana })
})

// ── Usuarios (negocios y repartidores) ──
admin.get('/usuarios', validar(z.object({
  rol: z.enum(['negocio', 'repartidor', 'admin']).optional(),
  estado: z.enum(['activo', 'suspendido']).optional(),
  q: z.string().trim().max(80).optional(),
  pagina: paginacion
}), 'query'), async (req, res) => {
  const { rol, estado, q, pagina } = req.datos
  const f = ['1 = 1']
  const p = []
  if (rol) f.push('u.rol = ?'), p.push(rol)
  if (estado) f.push('u.estado = ?'), p.push(estado)
  if (q) f.push('(u.email LIKE ? OR u.telefono LIKE ? OR n.nombre LIKE ? OR r.nombre LIKE ?)'), p.push(...Array(4).fill(`%${q}%`))
  const [filas] = await pool.execute(
    `SELECT u.id, u.email, u.telefono, u.rol, u.estado, u.telefono_verificado_en, u.creado_en,
            COALESCE(n.nombre, CONCAT_WS(' ', r.nombre, r.apellidos)) AS nombre,
            r.estado_verificacion, r.disponible, s.estado AS suscripcion_estado, s.periodo_fin
       FROM usuarios u
       LEFT JOIN negocios n ON n.usuario_id = u.id
       LEFT JOIN repartidores r ON r.usuario_id = u.id
       LEFT JOIN suscripciones s ON s.usuario_id = u.id
      WHERE ${f.join(' AND ')} ORDER BY u.id DESC ${limiteOffset(pagina)}`, p)
  res.json(filas)
})

admin.get('/usuarios/:id', async (req, res) => {
  const id = idParam(req)
  const u = await una(pool, 'SELECT id, email, telefono, rol, estado, telefono_verificado_en, creado_en FROM usuarios WHERE id = ?', [id])
  if (!u) throw noExiste('Usuario no encontrado')
  const negocio = await una(pool, 'SELECT * FROM negocios WHERE usuario_id = ?', [id])
  const repartidor = await una(pool, 'SELECT * FROM repartidores WHERE usuario_id = ?', [id])
  const vehiculo = repartidor ? await una(pool, 'SELECT * FROM vehiculos WHERE repartidor_id = ? AND activo = TRUE', [repartidor.id]) : null
  const [documentos] = repartidor
    ? await pool.execute('SELECT id, tipo_documento, estado, motivo_rechazo, creado_en, revisado_en FROM verificaciones WHERE repartidor_id = ? ORDER BY id DESC', [repartidor.id])
    : [[]]
  const [auditoria] = await pool.execute('SELECT id, accion, entidad, entidad_id, ip, creado_en FROM auditoria WHERE usuario_id = ? ORDER BY id DESC LIMIT 50', [id])
  res.json({
    usuario: u, negocio, repartidor, vehiculo, documentos, auditoria,
    suscripcion: u.rol === 'admin' ? null : await estadoSuscripcion(pool, id),
    pagos: await historialPagos(id)
  })
})

admin.patch('/usuarios/:id/estado', validar(z.object({ estado: z.enum(['activo', 'suspendido']), motivo: e.texto(255) })), async (req, res) => {
  const id = idParam(req)
  if (id === req.usuario.id) throw conflicto('No puedes cambiar el estado de tu propia cuenta', 'PROPIA_CUENTA')
  const { estado, motivo } = req.datos
  await transaccion(async (conn) => {
    const [r] = await conn.execute('UPDATE usuarios SET estado = ? WHERE id = ?', [estado, id])
    if (!r.affectedRows) throw noExiste('Usuario no encontrado')
    if (estado === 'suspendido') {
      await conn.execute('UPDATE repartidores SET disponible = FALSE WHERE usuario_id = ?', [id])
      await conn.execute(`UPDATE ofertas o JOIN repartidores r ON r.id = o.repartidor_id SET o.respuesta = 'retirada'
                           WHERE r.usuario_id = ? AND o.respuesta = 'pendiente'`, [id])
      // Cierra todas sus sesiones abiertas.
      await conn.execute("DELETE FROM sesiones WHERE JSON_EXTRACT(data, '$.usuarioId') = ?", [id])
    }
    await auditar(conn, { usuarioId: req.usuario.id, accion: `admin.usuario_${estado}`, entidad: 'usuarios', entidadId: id, ip: req.ip, datos: { motivo } })
  })
  if (estado === 'suspendido') publicar('usuario.suspendido', { usuarioId: id })
  res.json({ id, estado })
})

// Verificación manual del teléfono (mientras no haya proveedor de SMS): el admin llama al número
// registrado, confirma que responde la persona y lo marca. Queda auditado con el motivo.
admin.post('/usuarios/:id/telefono-verificado', validar(z.object({ motivo: e.texto(255) })), async (req, res) => {
  const id = idParam(req)
  const [r] = await pool.execute(
    `UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ? AND rol <> 'admin' AND telefono_verificado_en IS NULL`, [id])
  if (!r.affectedRows) throw conflicto('El usuario no existe o su teléfono ya está verificado', 'YA_VERIFICADO')
  await auditar(pool, { usuarioId: req.usuario.id, accion: 'admin.telefono_verificado', entidad: 'usuarios', entidadId: id, ip: req.ip, datos: { motivo: req.datos.motivo } })
  res.json({ id, telefono_verificado: true })
})

// ── Verificación de repartidores ──
admin.get('/verificaciones', async (_req, res) => {
  const [filas] = await pool.query(
    `SELECT r.id AS repartidor_id, r.usuario_id, CONCAT_WS(' ', r.nombre, r.apellidos) AS nombre, r.estado_verificacion, u.email, u.telefono,
            v.tipo AS vehiculo_tipo, v.placa,
            (SELECT COUNT(*) FROM verificaciones x WHERE x.repartidor_id = r.id AND x.estado = 'pendiente') AS documentos_pendientes
       FROM repartidores r JOIN usuarios u ON u.id = r.usuario_id
       LEFT JOIN vehiculos v ON v.repartidor_id = r.id AND v.activo = TRUE
      WHERE r.estado_verificacion = 'en_revision' ORDER BY r.actualizado_en`)
  res.json(filas)
})

// Entrega el archivo privado solo al administrador.
admin.get('/documentos/:id/archivo', async (req, res) => {
  const d = await una(pool, 'SELECT archivo_ruta, mime, repartidor_id FROM verificaciones WHERE id = ?', [idParam(req)])
  if (!d) throw noExiste('Documento no encontrado')
  await auditar(pool, { usuarioId: req.usuario.id, accion: 'admin.documento_ver', entidad: 'verificaciones', entidadId: Number(req.params.id), ip: req.ip })
  res.set('Cache-Control', 'private, no-store')
  // El archivo lo subió un tercero: se aísla con CSP "sandbox" y los PDF se descargan en lugar de abrirse.
  res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
  res.set('Content-Disposition', `${d.mime === 'application/pdf' ? 'attachment' : 'inline'}; filename="documento-${req.params.id}${d.mime === 'application/pdf' ? '.pdf' : ''}"`)
  res.type(d.mime).sendFile(rutaAbsoluta(d.archivo_ruta))
})

admin.patch('/documentos/:id', validar(z.object({ estado: z.enum(['aprobado', 'rechazado']), motivo: e.textoOpcional(255) })
  .refine((v) => v.estado === 'aprobado' || v.motivo, { message: 'Indica el motivo del rechazo', path: ['motivo'] })), async (req, res) => {
  const id = idParam(req)
  const [r] = await pool.execute(
    `UPDATE verificaciones SET estado = ?, motivo_rechazo = ?, revisado_por = ?, revisado_en = UTC_TIMESTAMP(3) WHERE id = ?`,
    [req.datos.estado, req.datos.motivo, req.usuario.id, id])
  if (!r.affectedRows) throw noExiste('Documento no encontrado')
  await auditar(pool, { usuarioId: req.usuario.id, accion: `admin.documento_${req.datos.estado}`, entidad: 'verificaciones', entidadId: id, ip: req.ip })
  res.json({ id, estado: req.datos.estado })
})

admin.patch('/repartidores/:id/verificacion', validar(z.object({ estado: z.enum(['aprobado', 'rechazado']), motivo: e.textoOpcional(255) })
  .refine((v) => v.estado === 'aprobado' || v.motivo, { message: 'Indica el motivo del rechazo', path: ['motivo'] })), async (req, res) => {
  const id = idParam(req)
  const { estado, motivo } = req.datos
  await transaccion(async (conn) => {
    const r = await una(conn, 'SELECT id, estado_verificacion FROM repartidores WHERE id = ? FOR UPDATE', [id])
    if (!r) throw noExiste('Repartidor no encontrado')
    if (estado === 'aprobado') {
      const pend = await una(conn, `SELECT COUNT(*) AS n FROM verificaciones WHERE repartidor_id = ? AND estado = 'pendiente'`, [id])
      const veh = await una(conn, 'SELECT id FROM vehiculos WHERE repartidor_id = ? AND activo = TRUE', [id])
      if (pend.n > 0) throw conflicto('Revisa primero todos los documentos pendientes', 'DOCUMENTOS_PENDIENTES')
      if (!veh) throw conflicto('El repartidor no ha registrado su vehículo', 'SIN_VEHICULO')
    }
    await conn.execute('UPDATE repartidores SET estado_verificacion = ?, disponible = IF(? = \'aprobado\', disponible, FALSE) WHERE id = ?', [estado, estado, id])
    await auditar(conn, { usuarioId: req.usuario.id, accion: `admin.repartidor_${estado}`, entidad: 'repartidores', entidadId: id, ip: req.ip, datos: { motivo } })
  })
  res.json({ id, estado_verificacion: estado })
})

// ── Pedidos ──
admin.get('/pedidos', validar(z.object({
  estado: z.enum(['buscando', 'sin_repartidor', 'asignado', 'en_camino', 'entregado', 'no_entregado', 'devuelto', 'cancelado']).optional(),
  negocio_id: z.coerce.number().int().positive().optional(),
  repartidor_id: z.coerce.number().int().positive().optional(),
  pagina: paginacion
}), 'query'), async (req, res) => {
  const { estado, negocio_id, repartidor_id, pagina } = req.datos
  const f = ['1 = 1']
  const p = []
  if (estado) f.push('p.estado = ?'), p.push(estado)
  if (negocio_id) f.push('p.negocio_id = ?'), p.push(negocio_id)
  if (repartidor_id) f.push('p.repartidor_id = ?'), p.push(repartidor_id)
  const [filas] = await pool.execute(
    `SELECT p.id, p.folio_externo, p.estado, p.tarifa, p.ronda, p.creado_en, p.asignado_en, p.entregado_en, p.cerrado_en,
            n.nombre AS negocio_nombre, r.nombre AS repartidor_nombre,
            (SELECT COUNT(*) FROM incidencias i WHERE i.pedido_id = p.id AND i.estado IN ('abierta','en_revision')) AS incidencias_abiertas
       FROM pedidos p JOIN negocios n ON n.id = p.negocio_id LEFT JOIN repartidores r ON r.id = p.repartidor_id
      WHERE ${f.join(' AND ')} ORDER BY p.id DESC ${limiteOffset(pagina)}`, p)
  res.json(filas)
})

admin.get('/pedidos/:id', async (req, res) => {
  const id = idParam(req)
  const pedido = await una(pool,
    `SELECT p.*, n.nombre AS negocio_nombre, r.nombre AS repartidor_nombre FROM pedidos p
       JOIN negocios n ON n.id = p.negocio_id LEFT JOIN repartidores r ON r.id = p.repartidor_id WHERE p.id = ?`, [id])
  if (!pedido) throw noExiste('Pedido no encontrado')
  const [eventos] = await pool.execute('SELECT * FROM eventos_pedido WHERE pedido_id = ? ORDER BY id', [id])
  const [ofertas] = await pool.execute(
    `SELECT o.repartidor_id, r.nombre, o.ronda, o.distancia_m, o.respuesta, o.enviada_en, o.respondida_en
       FROM ofertas o JOIN repartidores r ON r.id = o.repartidor_id WHERE o.pedido_id = ? ORDER BY o.enviada_en`, [id])
  const [pins] = await pool.execute('SELECT tipo, intentos, expira_en, bloqueado_en, usado_en FROM pins WHERE pedido_id = ?', [id])
  const [ubicaciones] = await pool.execute('SELECT lat, lng, precision_m, registrada_en FROM ubicaciones WHERE pedido_id = ? ORDER BY registrada_en DESC LIMIT 200', [id])
  const liquidacion = await una(pool, 'SELECT * FROM liquidaciones WHERE pedido_id = ?', [id])
  res.json({ pedido, eventos, ofertas, pins, ubicaciones, liquidacion, incidencias: await listarIncidencias('i.pedido_id = ?', [id]) })
})

admin.post('/pedidos/:id/cancelar', validar(z.object({ motivo: e.texto(255) })), async (req, res) =>
  res.json(await pedidos.cancelarPorAdmin({ usuario: req.usuario, pedidoId: idParam(req), motivo: req.datos.motivo, ip: req.ip })))

admin.post('/pedidos/:id/pins/:tipo/regenerar', async (req, res) =>
  res.json(await pedidos.regenerarPin({ usuario: req.usuario, pedidoId: idParam(req), tipo: req.params.tipo, ip: req.ip })))

// ── Incidencias y reclamaciones ──
admin.get('/incidencias', validar(z.object({ estado: z.enum(['abierta', 'en_revision', 'resuelta', 'descartada']).optional() }), 'query'), async (req, res) =>
  res.json(req.datos.estado
    ? await listarIncidencias('i.estado = ?', [req.datos.estado])
    : await listarIncidencias(`i.estado IN ('abierta','en_revision')`, [])))

admin.patch('/incidencias/:id', validar(z.object({
  estado: z.enum(['en_revision', 'resuelta', 'descartada']),
  resolucion: e.textoOpcional(1000)
}).refine((v) => v.estado === 'en_revision' || v.resolucion, { message: 'Describe la resolución', path: ['resolucion'] })), async (req, res) => {
  const id = idParam(req)
  const { estado, resolucion } = req.datos
  const [r] = await pool.execute(
    `UPDATE incidencias SET estado = ?, resolucion = COALESCE(?, resolucion), asignada_a = ?,
            resuelta_en = IF(? IN ('resuelta','descartada'), UTC_TIMESTAMP(3), NULL)
      WHERE id = ? AND estado IN ('abierta','en_revision')`, [estado, resolucion, req.usuario.id, estado, id])
  if (!r.affectedRows) throw conflicto('La incidencia no existe o ya está cerrada', 'INCIDENCIA_CERRADA')
  await auditar(pool, { usuarioId: req.usuario.id, accion: `admin.incidencia_${estado}`, entidad: 'incidencias', entidadId: id, ip: req.ip })
  res.json({ id, estado })
})

// ── Suscripciones ──
admin.get('/suscripciones', validar(z.object({ estado: z.enum(['prueba', 'activa', 'vencida', 'cancelada']).optional(), pagina: paginacion }), 'query'), async (req, res) => {
  const { estado, pagina } = req.datos
  const [filas] = await pool.execute(
    `SELECT s.id, s.usuario_id, u.email, u.rol, s.estado, s.periodo_inicio, s.periodo_fin, s.proveedor, p.nombre AS plan, p.precio_mxn
       FROM suscripciones s JOIN usuarios u ON u.id = s.usuario_id JOIN planes p ON p.id = s.plan_id
      ${estado ? 'WHERE s.estado = ?' : ''} ORDER BY s.periodo_fin ${limiteOffset(pagina)}`, estado ? [estado] : [])
  res.json(filas)
})

admin.post('/usuarios/:id/pagos-manuales', validar(z.object({
  meses: z.coerce.number().int().min(1).max(12),
  monto: z.coerce.number().positive().max(100000).optional(),
  nota: e.texto(255)   // referencia de la transferencia, recibo, etc.
})), async (req, res) => {
  const r = await registrarPagoManual({ adminId: req.usuario.id, usuarioId: idParam(req), ...req.datos, ip: req.ip })
  res.status(201).json(r)
})

// ── Parámetros del sistema ──
admin.get('/parametros', async (_req, res) => res.json(await listarParametros()))

admin.put('/parametros/:clave', validar(z.object({ valor: z.unknown() })), async (req, res) => {
  const ok = await actualizarParametro(req.params.clave, req.datos.valor, req.usuario.id, req.ip)
  if (ok === null) throw noExiste('Parámetro no encontrado')
  if (!ok) throw invalido('Valor fuera de rango para este parámetro')
  res.json({ clave: req.params.clave, valor: req.datos.valor })
})

// ── Auditoría ──
admin.get('/auditoria', validar(z.object({
  accion: z.string().trim().max(80).optional(),
  usuario_id: z.coerce.number().int().positive().optional(),
  pagina: paginacion
}), 'query'), async (req, res) => {
  const { accion, usuario_id, pagina } = req.datos
  const f = ['1 = 1']
  const p = []
  if (accion) f.push('a.accion LIKE ?'), p.push(`${accion}%`)
  if (usuario_id) f.push('a.usuario_id = ?'), p.push(usuario_id)
  const [filas] = await pool.execute(
    `SELECT a.id, a.usuario_id, u.email, a.accion, a.entidad, a.entidad_id, a.ip, a.datos, a.creado_en
       FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id
      WHERE ${f.join(' AND ')} ORDER BY a.id DESC ${limiteOffset(pagina)}`, p)
  res.json(filas)
})
