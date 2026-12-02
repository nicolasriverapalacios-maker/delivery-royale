import { pool, transaccion, una } from '../db/pool.js'
import { param } from './parametros.js'
import { auditar } from './auditoria.js'
import { noExiste, invalido } from '../middleware/errores.js'

const DIA_MS = 86_400_000

// Al registrarse, cada cuenta recibe un periodo de PRUEBA (no es un pago).
export async function crearPrueba(conn, usuarioId, rol) {
  const dias = await param('suscripcion.dias_prueba')
  const plan = await una(conn, 'SELECT id FROM planes WHERE rol = ? AND activo = TRUE ORDER BY id LIMIT 1', [rol])
  const inicio = new Date()
  const fin = new Date(inicio.getTime() + dias * DIA_MS)
  await conn.execute(
    `INSERT INTO suscripciones (usuario_id, plan_id, estado, periodo_inicio, periodo_fin) VALUES (?, ?, 'prueba', ?, ?)`,
    [usuarioId, plan.id, inicio, fin]
  )
}

// Estado efectivo de la suscripción, calculado en el servidor.
export async function estadoSuscripcion(db, usuarioId) {
  const s = await una(db,
    `SELECT s.id, s.estado, s.periodo_inicio, s.periodo_fin, s.proveedor, p.nombre AS plan, p.precio_mxn
       FROM suscripciones s JOIN planes p ON p.id = s.plan_id WHERE s.usuario_id = ?`, [usuarioId])
  if (!s) return { estado: 'sin_suscripcion', vigente: false }
  const gracia = (await param('suscripcion.dias_gracia')) * DIA_MS
  const ahora = Date.now()
  const fin = new Date(s.periodo_fin).getTime()
  const activa = s.estado === 'prueba' || s.estado === 'activa'
  const enPeriodo = activa && ahora <= fin
  const enGracia = activa && !enPeriodo && ahora <= fin + gracia
  return {
    ...s,
    estado: activa && !enPeriodo && !enGracia ? 'vencida' : s.estado,
    vigente: enPeriodo || enGracia,
    en_gracia: enGracia,
    dias_restantes: Math.ceil((fin - ahora) / DIA_MS)
  }
}

export async function historialPagos(usuarioId) {
  const [filas] = await pool.execute(
    `SELECT pg.id, pg.monto_mxn, pg.estado, pg.proveedor, pg.periodo_cubierto_fin, pg.nota, pg.creado_en
       FROM pagos_suscripcion pg JOIN suscripciones s ON s.id = pg.suscripcion_id
      WHERE s.usuario_id = ? ORDER BY pg.id DESC LIMIT 50`, [usuarioId])
  return filas
}

// Pago registrado por un administrador (transferencia, efectivo…). Queda marcado como manual y auditado.
export async function registrarPagoManual({ adminId, usuarioId, meses, monto, nota, ip }) {
  if (!Number.isInteger(meses) || meses < 1 || meses > 12) throw invalido('Meses inválidos (1 a 12)')
  return transaccion(async (conn) => {
    const s = await una(conn,
      `SELECT s.id, s.periodo_fin, p.precio_mxn FROM suscripciones s JOIN planes p ON p.id = s.plan_id
        WHERE s.usuario_id = ? FOR UPDATE`, [usuarioId])
    if (!s) throw noExiste('El usuario no tiene suscripción')
    const base = Math.max(Date.now(), new Date(s.periodo_fin).getTime())
    const fin = new Date(base)
    fin.setUTCMonth(fin.getUTCMonth() + meses)
    const importe = monto ?? Number(s.precio_mxn) * meses
    await conn.execute(
      `UPDATE suscripciones SET estado = 'activa', periodo_fin = ?, proveedor = 'manual' WHERE id = ?`, [fin, s.id])
    const [r] = await conn.execute(
      `INSERT INTO pagos_suscripcion (suscripcion_id, monto_mxn, estado, proveedor, periodo_cubierto_fin, registrado_por, nota)
       VALUES (?, ?, 'aprobado', 'manual', ?, ?, ?)`, [s.id, importe, fin, adminId, nota ?? null])
    await auditar(conn, { usuarioId: adminId, accion: 'suscripcion.pago_manual', entidad: 'usuarios', entidadId: usuarioId, ip,
      datos: { pago_id: r.insertId, meses, monto: importe } })
    return { periodo_fin: fin, pago_id: r.insertId }
  })
}

// Marca como vencidas las suscripciones cuyo periodo + gracia ya terminó (lo llama el worker).
export async function marcarVencidas() {
  const gracia = await param('suscripcion.dias_gracia')
  const [r] = await pool.execute(
    `UPDATE suscripciones SET estado = 'vencida'
      WHERE estado IN ('prueba','activa') AND periodo_fin < (UTC_TIMESTAMP(3) - INTERVAL ? DAY)`, [gracia])
  if (r.affectedRows) {
    // Un repartidor con suscripción vencida deja de estar disponible.
    await pool.execute(
      `UPDATE repartidores r JOIN suscripciones s ON s.usuario_id = r.usuario_id
          SET r.disponible = FALSE WHERE s.estado = 'vencida' AND r.disponible = TRUE`)
  }
  return r.affectedRows
}
