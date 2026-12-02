# Estados del pedido

Implementado en [server/src/services/estados.js](../server/src/services/estados.js). Cualquier transición fuera de esta tabla responde `409 TRANSICION_INVALIDA`. Cada cambio se hace con la fila del pedido bloqueada (`SELECT … FOR UPDATE`), con guarda de estado y versión, y deja un registro en `eventos_pedido` dentro de la misma transacción.

| Desde | Hacia | Quién | Ruta | Condición del servidor |
|---|---|---|---|---|
| (nuevo) | `buscando` | Negocio | `POST /api/negocio/pedidos` | Teléfono verificado, suscripción vigente, datos válidos, folio único |
| `buscando` | `asignado` | Repartidor | `POST /api/repartidor/ofertas/:id/aceptar` | Tiene oferta pendiente, aprobado, disponible, suscripción vigente, sin otro servicio activo |
| `buscando` | `sin_repartidor` | Sistema (worker) | — | Se agotaron las rondas de `busqueda.rondas` |
| `buscando` / `sin_repartidor` / `asignado` | `cancelado` | Negocio o admin | `…/cancelar` | Antes de la recolección |
| `sin_repartidor` | `buscando` | Negocio | `…/relanzar` | Tarifa igual o mayor |
| `asignado` | `buscando` | Repartidor | `/api/repartidor/servicio/:id/cancelar` | Antes de recoger; no vuelve a recibir ese pedido |
| `asignado` | `buscando` | Negocio | `…/reasignar` | Pasaron `asignacion.max_min_llegada` minutos; abre incidencia `no_llego` |
| `asignado` | `en_camino` | Negocio | `…/recoleccion` | PIN de recolección correcto |
| `en_camino` | `entregado` | Repartidor | `/api/repartidor/servicio/:id/entrega` | PIN de entrega correcto; crea la liquidación pendiente |
| `en_camino` | `no_entregado` | Repartidor | `…/no-entregado` | Motivo obligatorio; abre incidencia |
| `no_entregado` | `en_camino` | Negocio | `…/reintentar` | Tras contactar al cliente |
| `no_entregado` | `devuelto` | Negocio | `…/devolucion` | El negocio recibió el paquete de vuelta |

`entregado`, `devuelto` y `cancelado` son finales. Al llegar a uno de ellos, el enlace del cliente caduca `seguimiento.horas_tras_cierre` horas después.

## Garantías contra la asignación duplicada

1. `SELECT … FOR UPDATE` sobre el pedido: las aceptaciones simultáneas se procesan en fila.
2. `UPDATE … WHERE estado = 'buscando' AND version = ?`: solo una puede cambiar el estado.
3. Índice único `uq_pedidos_servicio_activo`: un repartidor no puede tener dos servicios activos (`asignado`, `en_camino` o `no_entregado`), ni siquiera por error del código.
4. Cabecera `Idempotency-Key`: un reintento por mala conexión recibe la misma respuesta sin repetir la operación.

Comprobado en `server/tests/concurrencia.test.js` (20 aceptaciones simultáneas → 1 ganador). Al quitar las protecciones 1 y 2, la prueba falla: 15 de 20 "ganaban".

## PIN

| PIN | Lo ve | Lo captura | Se genera |
|---|---|---|---|
| Recolección | Solo el repartidor asignado | El negocio | Al asignar (uno nuevo en cada reasignación) |
| Entrega | Solo el cliente (enlace) | El repartidor | Al crear el pedido |

Son 6 dígitos de `crypto.randomInt`, guardados cifrados (AES-256-GCM), con vigencia (`pin.vigencia_min`) y máximo de intentos (`pin.max_intentos`). Al agotar los intentos, el PIN se bloquea, se abre una incidencia `pin_bloqueado` y solo un admin puede regenerarlo. Nunca se escriben en eventos, auditoría ni logs.
