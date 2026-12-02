import { cifrar, descifrar, codigoNumerico, igualSeguro } from '../lib/cripto.js'
import { param } from './parametros.js'
import { registrarEvento } from './estados.js'
import { auditar } from './auditoria.js'
import { una } from '../db/pool.js'

// PIN de recolección: lo ve SOLO el repartidor asignado; el negocio lo captura al entregar el paquete.
// PIN de entrega: lo ve SOLO el cliente (enlace de seguimiento); el repartidor lo captura al entregar.
// Se guardan cifrados, con vigencia y límite de intentos. Nunca se escriben en logs ni auditoría.

async function vencimiento() {
  const min = await param('pin.vigencia_min')
  return new Date(Date.now() + min * 60_000)
}

// Crea (o reemplaza) el PIN de un tipo. Reemplazar invalida el anterior: se usa al reasignar.
export async function generarPin(conn, pedidoId, tipo) {
  const pin = codigoNumerico(6)
  await conn.execute(
    `INSERT INTO pins (pedido_id, tipo, pin_cifrado, expira_en) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE pin_cifrado = VALUES(pin_cifrado), expira_en = VALUES(expira_en),
                             intentos = 0, bloqueado_en = NULL, usado_en = NULL`,
    [pedidoId, tipo, cifrar(pin), await vencimiento()]
  )
}

// Extiende la vigencia sin cambiar el valor (p. ej. el PIN de entrega cuando se asigna repartidor).
export async function renovarVigencia(conn, pedidoId, tipo) {
  await conn.execute('UPDATE pins SET expira_en = ? WHERE pedido_id = ? AND tipo = ? AND usado_en IS NULL',
    [await vencimiento(), pedidoId, tipo])
}

export async function eliminarPin(conn, pedidoId, tipo) {
  await conn.execute('DELETE FROM pins WHERE pedido_id = ? AND tipo = ?', [pedidoId, tipo])
}

// Devuelve el PIN en claro y su estado, para mostrarlo a quien corresponde.
export async function leerPin(db, pedidoId, tipo) {
  const p = await una(db, 'SELECT pin_cifrado, expira_en, bloqueado_en, usado_en FROM pins WHERE pedido_id = ? AND tipo = ?', [pedidoId, tipo])
  if (!p) return null
  const estado = p.usado_en ? 'usado' : p.bloqueado_en ? 'bloqueado' : new Date(p.expira_en) < new Date() ? 'vencido' : 'vigente'
  return { pin: estado === 'vigente' ? descifrar(p.pin_cifrado) : null, estado, expira_en: p.expira_en }
}

// Comprueba un PIN dentro de la transacción del llamador (que ya bloqueó el pedido).
// NO lanza en caso de PIN incorrecto: devuelve el resultado para que el llamador confirme
// la transacción (guardando el intento) y DESPUÉS responda con el error.
export async function comprobarPin(conn, pedidoId, tipo, intento, actor, ip) {
  const [filas] = await conn.execute('SELECT * FROM pins WHERE pedido_id = ? AND tipo = ? FOR UPDATE', [pedidoId, tipo])
  const p = filas[0]
  if (!p) return { ok: false, motivo: 'inexistente' }
  if (p.usado_en) return { ok: false, motivo: 'usado' }
  if (p.bloqueado_en) return { ok: false, motivo: 'bloqueado' }
  if (new Date(p.expira_en) < new Date()) return { ok: false, motivo: 'vencido' }

  if (igualSeguro(descifrar(p.pin_cifrado), intento)) {
    await conn.execute('UPDATE pins SET usado_en = UTC_TIMESTAMP(3) WHERE id = ?', [p.id])
    return { ok: true }
  }

  const max = await param('pin.max_intentos')
  const intentos = p.intentos + 1
  const bloquear = intentos >= max
  await conn.execute('UPDATE pins SET intentos = ?, bloqueado_en = IF(?, UTC_TIMESTAMP(3), NULL) WHERE id = ?', [intentos, bloquear, p.id])
  await registrarEvento(conn, pedidoId, { tipo: bloquear ? 'pin_bloqueado' : 'pin_incorrecto', actor, datos: { tipo_pin: tipo, intentos } })
  if (bloquear) {
    // Posible intento de fraude: queda registrado y se abre una incidencia para el administrador.
    await conn.execute(
      `INSERT INTO incidencias (pedido_id, reportado_por_tipo, tipo, descripcion)
       VALUES (?, 'sistema', 'pin_bloqueado', ?)`,
      [pedidoId, `PIN de ${tipo} bloqueado tras ${intentos} intentos fallidos.`])
    await auditar(conn, { usuarioId: actor.usuarioId, accion: 'pin.bloqueado', entidad: 'pedidos', entidadId: pedidoId, ip, datos: { tipo } })
  }
  return { ok: false, motivo: bloquear ? 'bloqueado' : 'incorrecto', restantes: Math.max(0, max - intentos) }
}

export function mensajePin(resultado) {
  switch (resultado.motivo) {
    case 'incorrecto': return `PIN incorrecto. Te quedan ${resultado.restantes} intento(s).`
    case 'bloqueado': return 'El PIN se bloqueó por demasiados intentos. Soporte fue notificado.'
    case 'vencido': return 'El PIN venció. Pide a soporte que lo renueve.'
    case 'usado': return 'Este PIN ya se utilizó.'
    default: return 'No hay un PIN activo para este pedido.'
  }
}
