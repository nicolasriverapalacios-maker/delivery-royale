import { pool } from '../db/pool.js'
import { param } from './parametros.js'

// Minimización de datos personales del destinatario (el cliente final no tiene cuenta).
// Tras `privacidad.dias_datos_destinatario` días de cerrado el pedido:
//   - se borra su teléfono,
//   - el nombre queda en su primera palabra (p. ej. "María Pérez" → "María"),
//   - se borran las referencias e instrucciones de la entrega.
// La dirección y el historial se conservan para atender reclamaciones y por trazabilidad.
export async function anonimizarDestinatarios(limite = 500) {
  const dias = await param('privacidad.dias_datos_destinatario')
  const [r] = await pool.execute(
    `UPDATE pedidos
        SET destinatario_telefono = NULL,
            destinatario_nombre = SUBSTRING_INDEX(TRIM(destinatario_nombre), ' ', 1),
            entrega_referencias = NULL,
            instrucciones = NULL,
            anonimizado_en = UTC_TIMESTAMP(3)
      WHERE cerrado_en IS NOT NULL AND anonimizado_en IS NULL
        AND cerrado_en < UTC_TIMESTAMP(3) - INTERVAL ? DAY
      LIMIT ${Number(limite)}`, [dias])
  return r.affectedRows
}
