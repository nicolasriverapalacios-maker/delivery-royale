import { conflicto, noExiste } from '../middleware/errores.js'

// Máquina de estados del pedido. Cualquier transición que no esté aquí se rechaza con 409.
// Documentada en docs/estados.md.
export const TRANSICIONES = Object.freeze({
  buscando:       ['asignado', 'sin_repartidor', 'cancelado'],
  sin_repartidor: ['buscando', 'cancelado'],
  asignado:       ['en_camino', 'buscando', 'cancelado'],
  en_camino:      ['entregado', 'no_entregado'],
  no_entregado:   ['en_camino', 'devuelto'],
  entregado:      [],
  devuelto:       [],
  cancelado:      []
})

export const ESTADOS_ABIERTOS = ['buscando', 'sin_repartidor', 'asignado', 'en_camino', 'no_entregado']
export const ESTADOS_CERRADOS = ['entregado', 'devuelto', 'cancelado']

export function puedeTransicionar(desde, hacia) {
  return TRANSICIONES[desde]?.includes(hacia) ?? false
}

// Columnas que una transición puede modificar junto con el estado (lista blanca).
const CAMPOS_PERMITIDOS = new Set([
  'repartidor_id', 'asignado_en', 'recogido_en', 'entregado_en', 'cerrado_en', 'cancelado_por',
  'motivo_cierre', 'ronda', 'radio_km', 'ronda_vence_en', 'tarifa'
])

// Bloquea la fila del pedido hasta el fin de la transacción. Todas las operaciones
// sobre un pedido empiezan aquí, así se serializan las que compiten por él.
export async function bloquearPedido(conn, pedidoId) {
  const [filas] = await conn.execute('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [pedidoId])
  if (!filas[0]) throw noExiste('Pedido no encontrado')
  return filas[0]
}

export async function registrarEvento(conn, pedidoId, { tipo, anterior = null, nuevo = null, actor, datos = null }) {
  await conn.execute(
    `INSERT INTO eventos_pedido (pedido_id, tipo, estado_anterior, estado_nuevo, actor_tipo, actor_usuario_id, datos)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [pedidoId, tipo, anterior, nuevo, actor.tipo, actor.usuarioId ?? null, datos ? JSON.stringify(datos) : null]
  )
}

// Cambia el estado de un pedido ya bloqueado, con guarda de estado y versión, y registra el evento.
export async function transicionar(conn, pedido, nuevo, actor, { campos = {}, tipo, datos } = {}) {
  if (!puedeTransicionar(pedido.estado, nuevo)) {
    throw conflicto(`No se puede pasar de "${pedido.estado}" a "${nuevo}"`, 'TRANSICION_INVALIDA',
      { estado_actual: pedido.estado })
  }
  const columnas = Object.keys(campos)
  for (const c of columnas) if (!CAMPOS_PERMITIDOS.has(c)) throw new Error(`Campo no permitido en transición: ${c}`)

  const sets = ['estado = ?', 'version = version + 1', ...columnas.map((c) => `${c} = ?`)].join(', ')
  const [r] = await conn.execute(
    `UPDATE pedidos SET ${sets} WHERE id = ? AND estado = ? AND version = ?`,
    [nuevo, ...columnas.map((c) => campos[c]), pedido.id, pedido.estado, pedido.version]
  )
  if (r.affectedRows !== 1) throw conflicto('El pedido cambió mientras tanto. Actualiza la página.', 'PEDIDO_CAMBIO')

  await registrarEvento(conn, pedido.id, { tipo: tipo ?? nuevo, anterior: pedido.estado, nuevo, actor, datos })
  Object.assign(pedido, campos, { estado: nuevo, version: pedido.version + 1 })
  return pedido
}
