// Consultas SQL representativas del sistema (copiadas del código fuente) y, cuando se puede, su ejecución real.
const caja = (lat, lng, km) => ({
  latMin: lat - km / 111.32, latMax: lat + km / 111.32,
  lngMin: lng - km / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01)), lngMax: lng + km / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01))
})

export const CONSULTAS = [
  {
    titulo: 'Repartidores elegibles para un pedido',
    archivo: 'server/src/services/busqueda.js',
    descripcion: 'Es la consulta que decide a quién se le ofrece un pedido. Calcula la distancia real con ST_Distance_Sphere, pero antes recorta con una "caja" de latitud y longitud para que el índice de repartidores descarte rápido a los que están lejos. Solo regresan repartidores aprobados, disponibles, con teléfono verificado, suscripción vigente (o en días de gracia), ubicación reciente y sin otro servicio activo. También excluye a quien ya recibió ese pedido y lo aceptó, rechazó o sigue pendiente.',
    sql: `SELECT r.id, r.usuario_id,
       ROUND(ST_Distance_Sphere(POINT(r.lng, r.lat), POINT(?, ?))) AS distancia_m
  FROM repartidores r
  JOIN usuarios u ON u.id = r.usuario_id AND u.estado = 'activo'
                 AND u.telefono_verificado_en IS NOT NULL
  JOIN suscripciones s ON s.usuario_id = r.usuario_id
                      AND s.estado IN ('prueba','activa')
                      AND s.periodo_fin > UTC_TIMESTAMP(3) - INTERVAL ? DAY
 WHERE r.estado_verificacion = 'aprobado' AND r.disponible = TRUE
   AND r.ubicacion_en >= UTC_TIMESTAMP(3) - INTERVAL ? SECOND
   AND r.lat BETWEEN ? AND ? AND r.lng BETWEEN ? AND ?
   AND NOT EXISTS (SELECT 1 FROM pedidos p2 WHERE p2.servicio_activo_de = r.id)
   AND NOT EXISTS (SELECT 1 FROM ofertas o
                    WHERE o.pedido_id = ? AND o.repartidor_id = r.id
                      AND o.respuesta IN ('pendiente','rechazada','aceptada'))
HAVING distancia_m <= ?
 ORDER BY distancia_m
 LIMIT 50`,
    correr: async (db, c) => {
      const k = caja(c.lat, c.lng, 5)
      const [f] = await db.execute(
        `SELECT r.id, r.nombre, ROUND(ST_Distance_Sphere(POINT(r.lng, r.lat), POINT(?, ?))) AS distancia_m
           FROM repartidores r JOIN usuarios u ON u.id = r.usuario_id AND u.estado = 'activo' AND u.telefono_verificado_en IS NOT NULL
           JOIN suscripciones s ON s.usuario_id = r.usuario_id AND s.estado IN ('prueba','activa') AND s.periodo_fin > UTC_TIMESTAMP(3) - INTERVAL ? DAY
          WHERE r.estado_verificacion = 'aprobado' AND r.disponible = TRUE AND r.ubicacion_en >= UTC_TIMESTAMP(3) - INTERVAL ? SECOND
            AND r.lat BETWEEN ? AND ? AND r.lng BETWEEN ? AND ?
            AND NOT EXISTS (SELECT 1 FROM pedidos p2 WHERE p2.servicio_activo_de = r.id)
         HAVING distancia_m <= ? ORDER BY distancia_m LIMIT 50`,
        [c.lng, c.lat, 3, 300, k.latMin, k.latMax, k.lngMin, k.lngMax, 5000])
      return { nota: 'Con el punto de recolección de la Taquería La Royale y un radio de 5 km.', filas: f }
    }
  },
  {
    titulo: 'Bloqueo del pedido y cambio de estado (asignación atómica)',
    archivo: 'server/src/services/estados.js y asignacion.js',
    descripcion: 'Estas dos sentencias, dentro de una misma transacción, son las que impiden que dos repartidores se queden con el mismo pedido. La primera bloquea la fila del pedido: cualquier otra transacción que quiera la misma fila espera. La segunda solo cambia el estado si el pedido sigue en "buscando" y la versión es la que se leyó. Si el UPDATE no afecta ninguna fila, alguien se adelantó y el servidor responde 409.',
    sql: `-- 1) Bloqueo de la fila durante la transacción
SELECT * FROM pedidos WHERE id = ? FOR UPDATE;

-- 2) Cambio de estado con guarda de estado y versión
UPDATE pedidos
   SET estado = 'asignado', version = version + 1,
       repartidor_id = ?, asignado_en = ?, ronda_vence_en = NULL
 WHERE id = ? AND estado = 'buscando' AND version = ?;
-- affectedRows = 1  -> este repartidor ganó
-- affectedRows = 0  -> otro se adelantó (409)`
  },
  {
    titulo: 'Un repartidor no puede tener dos servicios activos',
    archivo: 'database/migrations/002_esquema_operativo.sql',
    descripcion: 'No es una consulta sino una definición de tabla, pero hace el mismo trabajo que una validación. La columna servicio_activo_de vale el id del repartidor mientras el pedido está asignado, en camino o no entregado, y NULL en cualquier otro caso. Como MySQL permite varios NULL en un índice único pero no dos valores iguales, la base rechaza un segundo servicio activo para el mismo repartidor aunque el código de la aplicación tuviera un error.',
    sql: `servicio_activo_de BIGINT UNSIGNED GENERATED ALWAYS AS
  (IF(estado IN ('asignado','en_camino','no_entregado'), repartidor_id, NULL)) STORED,
UNIQUE KEY uq_pedidos_servicio_activo (servicio_activo_de),`
  },
  {
    titulo: 'Ofertas pendientes de un repartidor',
    archivo: 'server/src/routes/repartidor.js',
    descripcion: 'Lista lo que ve el repartidor en su pantalla principal. Une la oferta con el pedido y con el negocio y deja solo las ofertas pendientes de pedidos que todavía se están buscando. No incluye la dirección exacta del cliente: antes de aceptar solo se calcula la distancia del trayecto.',
    sql: `SELECT o.pedido_id, o.ronda, o.distancia_m, o.enviada_en, p.tarifa, p.ronda_vence_en,
       p.recoleccion_direccion, p.recoleccion_lat, p.recoleccion_lng,
       p.entrega_lat, p.entrega_lng, p.descripcion_paquete, n.nombre AS negocio_nombre
  FROM ofertas o
  JOIN pedidos p ON p.id = o.pedido_id
  JOIN negocios n ON n.id = p.negocio_id
 WHERE o.repartidor_id = ? AND o.respuesta = 'pendiente' AND p.estado = 'buscando'
 ORDER BY o.enviada_en DESC`,
    correr: async (db, c) => {
      const [f] = await db.execute(
        `SELECT o.pedido_id, o.ronda, o.distancia_m, p.tarifa, n.nombre AS negocio_nombre
           FROM ofertas o JOIN pedidos p ON p.id = o.pedido_id JOIN negocios n ON n.id = p.negocio_id
          WHERE o.repartidor_id = ? AND o.respuesta = 'pendiente' AND p.estado = 'buscando' ORDER BY o.enviada_en DESC`, [c.repSofia])
      return { nota: 'Oferta pendiente de Sofía Ramírez.', filas: f }
    }
  },
  {
    titulo: 'Pedidos de un negocio con ofertas pendientes',
    archivo: 'server/src/routes/negocio.js',
    descripcion: 'Alimenta el tablero de pedidos activos. Siempre filtra por negocio_id, que sale de la sesión y no de la petición, de modo que un negocio nunca ve pedidos de otro. La subconsulta cuenta cuántos repartidores todavía no responden. El LIMIT lleva uno de más para saber si hay otra página sin hacer un COUNT aparte.',
    sql: `SELECT p.id, p.folio_externo, p.estado, p.tarifa, p.entrega_direccion,
       p.destinatario_nombre, p.ronda, p.radio_km, p.creado_en,
       r.nombre AS repartidor_nombre,
       (SELECT COUNT(*) FROM ofertas o
         WHERE o.pedido_id = p.id AND o.respuesta = 'pendiente') AS ofertas_pendientes
  FROM pedidos p
  LEFT JOIN repartidores r ON r.id = p.repartidor_id
 WHERE p.negocio_id = ?
   AND p.estado IN ('buscando','sin_repartidor','asignado','en_camino','no_entregado')
 ORDER BY p.id DESC
 LIMIT 26 OFFSET 0`,
    correr: async (db) => {
      const [f] = await db.execute(
        `SELECT p.folio_externo, p.estado, p.tarifa, r.nombre AS repartidor_nombre,
                (SELECT COUNT(*) FROM ofertas o WHERE o.pedido_id = p.id AND o.respuesta = 'pendiente') AS ofertas_pendientes
           FROM pedidos p LEFT JOIN repartidores r ON r.id = p.repartidor_id
          WHERE p.negocio_id = 1 AND p.estado IN ('buscando','sin_repartidor','asignado','en_camino','no_entregado') ORDER BY p.id DESC LIMIT 26`)
      return { filas: f }
    }
  },
  {
    titulo: 'Ganancias de un repartidor',
    archivo: 'server/src/routes/repartidor.js',
    descripcion: 'Resume en una sola consulta lo que ve el repartidor en la pantalla de ganancias. Usa SUM(IF(...)) para separar lo cobrado, lo que está por cobrar, lo disputado y lo de los últimos 7 días, sin hacer varias consultas.',
    sql: `SELECT COUNT(*) AS entregas,
       COALESCE(SUM(l.monto_mxn), 0) AS total,
       COALESCE(SUM(IF(l.estado = 'confirmado', l.monto_mxn, 0)), 0) AS cobrado,
       COALESCE(SUM(IF(l.estado IN ('pendiente','reportado_pagado'), l.monto_mxn, 0)), 0) AS por_cobrar,
       COALESCE(SUM(IF(l.estado = 'disputado', l.monto_mxn, 0)), 0) AS en_disputa,
       COALESCE(SUM(IF(p.entregado_en >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY, l.monto_mxn, 0)), 0) AS ultimos_7_dias
  FROM liquidaciones l
  JOIN pedidos p ON p.id = l.pedido_id
 WHERE p.repartidor_id = ?`,
    correr: async (db, c) => {
      const [f] = await db.execute(
        `SELECT COUNT(*) AS entregas, COALESCE(SUM(l.monto_mxn), 0) AS total,
                COALESCE(SUM(IF(l.estado = 'confirmado', l.monto_mxn, 0)), 0) AS cobrado,
                COALESCE(SUM(IF(l.estado IN ('pendiente','reportado_pagado'), l.monto_mxn, 0)), 0) AS por_cobrar,
                COALESCE(SUM(IF(l.estado = 'disputado', l.monto_mxn, 0)), 0) AS en_disputa
           FROM liquidaciones l JOIN pedidos p ON p.id = l.pedido_id WHERE p.repartidor_id = ?`, [c.repAna])
      return { nota: 'Repartidora Ana Martínez.', filas: f }
    }
  },
  {
    titulo: 'Indicadores del resumen del administrador',
    archivo: 'server/src/routes/admin.js',
    descripcion: 'Seis subconsultas escalares en un solo SELECT, una por indicador. Se hace así para que el resumen sea una sola ida a la base de datos. Las dos últimas tarjetas, las de abajo, usan otra consulta de agregación con promedios de tiempo.',
    sql: `SELECT (SELECT COUNT(*) FROM negocios) AS negocios,
       (SELECT COUNT(*) FROM repartidores) AS repartidores,
       (SELECT COUNT(*) FROM repartidores WHERE disponible = TRUE) AS repartidores_disponibles,
       (SELECT COUNT(*) FROM repartidores WHERE estado_verificacion = 'en_revision') AS verificaciones_pendientes,
       (SELECT COUNT(*) FROM incidencias WHERE estado IN ('abierta','en_revision')) AS incidencias_abiertas,
       (SELECT COUNT(*) FROM pedidos
         WHERE estado IN ('buscando','asignado','en_camino','no_entregado')) AS pedidos_activos;

SELECT COUNT(*) AS pedidos,
       SUM(estado = 'entregado') AS entregados,
       SUM(estado = 'cancelado') AS cancelados,
       ROUND(AVG(TIMESTAMPDIFF(SECOND, creado_en, asignado_en))) AS seg_promedio_asignacion,
       ROUND(AVG(TIMESTAMPDIFF(MINUTE, recogido_en, entregado_en))) AS min_promedio_entrega
  FROM pedidos
 WHERE creado_en >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY;`,
    correr: async (db) => {
      const [f] = await db.query(
        `SELECT (SELECT COUNT(*) FROM negocios) AS negocios, (SELECT COUNT(*) FROM repartidores) AS repartidores,
                (SELECT COUNT(*) FROM repartidores WHERE disponible = TRUE) AS disponibles,
                (SELECT COUNT(*) FROM repartidores WHERE estado_verificacion = 'en_revision') AS verificaciones,
                (SELECT COUNT(*) FROM incidencias WHERE estado IN ('abierta','en_revision')) AS incidencias_abiertas,
                (SELECT COUNT(*) FROM pedidos WHERE estado IN ('buscando','asignado','en_camino','no_entregado')) AS pedidos_activos`)
      return { filas: f }
    }
  },
  {
    titulo: 'Rondas de búsqueda vencidas',
    archivo: 'server/src/services/busqueda.js',
    descripcion: 'El worker corre cada 5 segundos. Primero busca pedidos cuya ronda ya venció y, para cada uno, vuelve a leerlo bloqueado con SKIP LOCKED: si otra transacción lo tiene en ese momento (por ejemplo, un repartidor aceptándolo), el worker lo salta en lugar de esperar o de pisarlo.',
    sql: `SELECT id FROM pedidos
 WHERE estado = 'buscando' AND ronda_vence_en <= UTC_TIMESTAMP(3)
 ORDER BY ronda_vence_en LIMIT 25;

SELECT * FROM pedidos
 WHERE id = ? AND estado = 'buscando' AND ronda_vence_en <= UTC_TIMESTAMP(3)
   FOR UPDATE SKIP LOCKED;`
  },
  {
    titulo: 'Alerta de repartidor que no llega',
    archivo: 'server/src/services/vigilancia.js',
    descripcion: 'Busca pedidos asignados desde hace más minutos de los permitidos por el parámetro asignacion.max_min_llegada y que todavía no tengan registrada la alerta. El NOT EXISTS evita que se avise una y otra vez por el mismo retraso.',
    sql: `SELECT p.id, p.negocio_id, p.repartidor_id,
       TIMESTAMPDIFF(MINUTE, p.asignado_en, UTC_TIMESTAMP(3)) AS minutos
  FROM pedidos p
 WHERE p.estado = 'asignado'
   AND p.asignado_en < UTC_TIMESTAMP(3) - INTERVAL ? MINUTE
   AND NOT EXISTS (SELECT 1 FROM eventos_pedido e
                    WHERE e.pedido_id = p.id AND e.tipo = 'alerta_retraso'
                      AND e.creado_en >= p.asignado_en)
 LIMIT 50`,
    correr: async (db) => {
      const [f] = await db.execute(
        `SELECT p.folio_externo, p.estado, TIMESTAMPDIFF(MINUTE, p.asignado_en, UTC_TIMESTAMP(3)) AS minutos_asignado
           FROM pedidos p WHERE p.estado = 'asignado' AND p.asignado_en < UTC_TIMESTAMP(3) - INTERVAL 25 MINUTE LIMIT 50`)
      return { nota: 'Con el límite de 25 minutos que trae el sistema. Esta consulta no excluye las alertas ya registradas.', filas: f }
    }
  },
  {
    titulo: 'Comprobación de un PIN',
    archivo: 'server/src/services/pins.js',
    descripcion: 'El PIN se descifra en el servidor y se compara con el que escribió la persona. Antes se bloquea la fila del PIN para que dos intentos al mismo tiempo no se salten el límite. Cada intento fallido suma uno y, al llegar al máximo, el PIN queda bloqueado.',
    sql: `SELECT * FROM pins WHERE pedido_id = ? AND tipo = ? FOR UPDATE;

-- PIN correcto
UPDATE pins SET usado_en = UTC_TIMESTAMP(3) WHERE id = ?;

-- PIN incorrecto (el bloqueo ocurre al llegar al máximo de intentos)
UPDATE pins
   SET intentos = ?, bloqueado_en = IF(?, UTC_TIMESTAMP(3), NULL)
 WHERE id = ?;`
  },
  {
    titulo: 'Idempotencia de una petición',
    archivo: 'server/src/middleware/idempotencia.js',
    descripcion: 'Si el cliente repite una petición con la misma Idempotency-Key, la llave primaria (usuario, clave) hace que solo la primera pueda insertar. Las siguientes reciben la respuesta guardada en lugar de repetir la operación, que es lo que se necesita cuando la señal del teléfono falla justo al aceptar un pedido.',
    sql: `INSERT INTO idempotencia (usuario_id, clave, ruta) VALUES (?, ?, ?);
-- Si ya existía (ER_DUP_ENTRY):
SELECT ruta, estado_http, respuesta FROM idempotencia
 WHERE usuario_id = ? AND clave = ?;
-- Al terminar la operación se guarda la respuesta:
UPDATE idempotencia SET estado_http = ?, respuesta = CAST(? AS JSON)
 WHERE usuario_id = ? AND clave = ?;`
  },
  {
    titulo: 'Suscripciones vencidas',
    archivo: 'server/src/services/suscripciones.js',
    descripcion: 'Una tarea periódica marca como vencidas las suscripciones cuyo periodo terminó hace más días de los de gracia. Después apaga la disponibilidad de los repartidores cuya suscripción acaba de vencer, para que dejen de recibir ofertas.',
    sql: `UPDATE suscripciones SET estado = 'vencida'
 WHERE estado IN ('prueba','activa')
   AND periodo_fin < (UTC_TIMESTAMP(3) - INTERVAL ? DAY);

UPDATE repartidores r JOIN suscripciones s ON s.usuario_id = r.usuario_id
   SET r.disponible = FALSE
 WHERE s.estado = 'vencida' AND r.disponible = TRUE;`
  },
  {
    titulo: 'Anonimización de datos del cliente',
    archivo: 'server/src/services/privacidad.js',
    descripcion: 'Pasados los días que indica el parámetro privacidad.dias_datos_destinatario desde que se cerró el pedido, se borra el teléfono del destinatario, el nombre queda solo con su primera palabra y se eliminan las referencias e instrucciones. La dirección y el historial se conservan por si hay una reclamación.',
    sql: `UPDATE pedidos
   SET destinatario_telefono = NULL,
       destinatario_nombre = SUBSTRING_INDEX(TRIM(destinatario_nombre), ' ', 1),
       entrega_referencias = NULL,
       instrucciones = NULL,
       anonimizado_en = UTC_TIMESTAMP(3)
 WHERE cerrado_en IS NOT NULL AND anonimizado_en IS NULL
   AND cerrado_en < UTC_TIMESTAMP(3) - INTERVAL ? DAY
 LIMIT 500`
  },
  {
    titulo: 'Auditoría que no se puede modificar',
    archivo: 'database/endurecimiento/inmutables.sql',
    descripcion: 'Dos triggers hacen que ni siquiera el usuario con el que se conecta la aplicación pueda cambiar o borrar la auditoría. Solo se puede modificar activando una variable de mantenimiento en la conexión, algo que el código de la aplicación nunca hace.',
    sql: `CREATE TRIGGER auditoria_sin_cambios BEFORE UPDATE ON auditoria FOR EACH ROW
BEGIN
  IF @dr_mantenimiento IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La auditoría no se puede modificar';
  END IF;
END;

CREATE TRIGGER auditoria_sin_borrar BEFORE DELETE ON auditoria FOR EACH ROW
BEGIN
  IF @dr_mantenimiento IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La auditoría no se puede borrar';
  END IF;
END;`
  }
]
