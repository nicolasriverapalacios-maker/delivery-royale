import { pool, una } from '../db/pool.js'
import { publicar } from '../lib/bus.js'
import { conflicto } from '../middleware/errores.js'
import { registrarEvento } from './estados.js'

export const TIPOS_INCIDENCIA = ['no_llego', 'paquete_danado', 'paquete_extraviado', 'no_recibido', 'direccion_incorrecta',
  'cliente_no_responde', 'cobro', 'conducta', 'otro']
export const TIPOS_INCIDENCIA_CLIENTE = ['no_recibido', 'paquete_danado', 'conducta', 'otro']

// Crea una incidencia sobre un pedido. Quien llama ya comprobó que la persona tiene relación con el pedido.
export async function crearIncidencia({ pedidoId, reportadoPorTipo, reportadoPorId = null, tipo, descripcion }) {
  // Freno al abuso: máximo 5 incidencias abiertas por pedido y por tipo de reportante.
  const abiertas = await una(pool,
    `SELECT COUNT(*) AS n FROM incidencias WHERE pedido_id = ? AND reportado_por_tipo = ? AND estado IN ('abierta','en_revision')`,
    [pedidoId, reportadoPorTipo])
  if (abiertas.n >= 5) throw conflicto('Ya hay varias incidencias abiertas para este pedido; soporte las está revisando.', 'DEMASIADAS_INCIDENCIAS')

  const [r] = await pool.execute(
    `INSERT INTO incidencias (pedido_id, reportado_por_tipo, reportado_por_id, tipo, descripcion) VALUES (?, ?, ?, ?, ?)`,
    [pedidoId, reportadoPorTipo, reportadoPorId, tipo, descripcion])
  await registrarEvento(pool, pedidoId, {
    tipo: 'incidencia', actor: { tipo: reportadoPorTipo, usuarioId: reportadoPorId }, datos: { incidencia_id: r.insertId, tipo }
  })
  publicar('incidencia.nueva', { incidenciaId: r.insertId, pedidoId, tipo })
  return { id: r.insertId, estado: 'abierta' }
}

export async function listarIncidencias(where, params) {
  const [filas] = await pool.execute(
    `SELECT i.id, i.pedido_id, p.folio_externo, i.reportado_por_tipo, i.tipo, i.descripcion, i.estado, i.resolucion,
            i.creado_en, i.resuelta_en
       FROM incidencias i JOIN pedidos p ON p.id = i.pedido_id
      WHERE ${where} ORDER BY i.id DESC LIMIT 100`, params)
  return filas
}
