# API REST

Base: `/api`. Todo es JSON. Reglas comunes:
- **Sesión:** cookie `dr.sid` (`HttpOnly`). Se obtiene con `POST /api/auth/login` o `/registro`.
- **CSRF:** toda petición que no sea `GET` lleva la cabecera `x-dr-csrf: 1`.
- **Idempotencia:** `POST /negocio/pedidos` y `POST /repartidor/ofertas/:id/aceptar` aceptan `Idempotency-Key`. Un reintento con la misma clave devuelve la misma respuesta sin repetir la operación.
- **Errores:** `{ "error": "mensaje para la persona", "codigo": "CODIGO", "detalles": [...] }`. Códigos HTTP:

| Código | Significado |
|---|---|
| 400 | Datos inválidos o PIN incorrecto |
| 401 | Sin sesión |
| 402 | Suscripción vencida |
| 403 | Rol no permitido |
| 404 | No existe o es ajeno |
| 409 | Transición inválida, ya asignado o duplicado |
| 410 | Enlace caducado |
| 423 | PIN bloqueado |
| 429 | Demasiados intentos |
| 503 | Servicio externo no configurado |

Ejemplos completos de cada ruta: las pruebas en [server/tests](../server/tests).

## Autenticación — `/api/auth`

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/registro` | `{ rol: 'negocio'\|'repartidor', email, password, telefono, nombre, giro?\|apellidos? }`. Crea la cuenta, su perfil y 14 días de prueba; abre sesión. |
| POST | `/login` | `{ email, password }` |
| POST | `/logout` | Cierra la sesión |
| GET | `/yo` | Usuario actual, perfil (negocio o repartidor) y suscripción |
| POST | `/password` | `{ actual, nueva }`; cierra las demás sesiones |
| POST | `/telefono/enviar` | Envía el código por SMS (en desarrollo se imprime en la consola) |
| POST | `/telefono/verificar` | `{ codigo }` |

## Negocio — `/api/negocio` (rol negocio)

| Método | Ruta | Descripción |
|---|---|---|
| GET / PUT | `/perfil` | Datos y ubicación del establecimiento |
| GET | `/resumen` | Pedidos de las últimas 24 h por estado y pagos pendientes |
| POST | `/pedidos` | Publica una entrega (teléfono verificado + suscripción vigente). Devuelve `id`, `enlace_seguimiento` y `notificados` |
| GET | `/pedidos?estado=&q=&pagina=` | Lista; `estado=abiertos` para los activos |
| GET | `/pedidos/:id` | Detalle: repartidor, eventos, liquidación, incidencias, ofertas y enlace |
| POST | `/pedidos/:id/cancelar` | `{ motivo }`, solo antes de la recolección |
| POST | `/pedidos/:id/reasignar` | Si el repartidor no llegó a tiempo |
| POST | `/pedidos/:id/relanzar` | `{ tarifa? }`, desde "sin repartidor" |
| POST | `/pedidos/:id/recoleccion` | `{ pin }`, el PIN que dicta el repartidor |
| POST | `/pedidos/:id/reintentar` | Tras "no entregado" |
| POST | `/pedidos/:id/devolucion` | Confirma que el paquete regresó |
| POST | `/pedidos/:id/enlace` | Genera un enlace nuevo y anula el anterior |
| POST | `/pedidos/:id/incidencias` | `{ tipo, descripcion }` |
| GET | `/incidencias` | Incidencias de sus pedidos |
| GET | `/liquidaciones` | Pagos a repartidores |
| POST | `/liquidaciones/:id/confirmar` | `{ nota? }` |
| POST | `/liquidaciones/:id/disputar` | `{ nota }` |
| GET | `/suscripcion` | Estado y pagos |

## Repartidor — `/api/repartidor` (rol repartidor)

| Método | Ruta | Descripción |
|---|---|---|
| GET / PUT | `/perfil` | Perfil, vehículo, documentos y lo que falta para la verificación |
| PUT | `/vehiculo` | `{ tipo, marca_modelo?, color?, placa? }` (placa obligatoria para moto o auto) |
| POST | `/documentos` | `multipart`: `tipo_documento`, `archivo` (JPG, PNG, WEBP o PDF, máx. 5 MB) |
| PATCH | `/disponibilidad` | `{ disponible }` |
| POST | `/ubicacion` | `{ lat, lng, precision_m?, registrada_en? }` |
| GET | `/ofertas` | Ofertas pendientes (sin la dirección exacta del cliente) |
| POST | `/ofertas/:pedidoId/aceptar` | **Asignación atómica**. 409 `PEDIDO_NO_DISPONIBLE` si otro ganó |
| POST | `/ofertas/:pedidoId/rechazar` | |
| GET | `/servicio` | Servicio activo con su PIN de recolección, o `null` |
| POST | `/servicio/:id/cancelar` | `{ motivo }`, solo antes de recoger |
| POST | `/servicio/:id/entrega` | `{ pin }`, el PIN que da el cliente |
| POST | `/servicio/:id/no-entregado` | `{ motivo, detalle? }` |
| GET | `/historial`, `/ganancias`, `/liquidaciones`, `/incidencias`, `/suscripcion` | Consultas |
| POST | `/liquidaciones/:id/reportar-pago` | `{ metodo }` |
| POST | `/pedidos/:id/incidencias` | `{ tipo, descripcion }` |

## Cliente — `/api/seguimiento` (sin cuenta)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/:token` | Estado, línea de tiempo, nombre de pila del repartidor, ubicación (solo en camino), ETA y PIN de entrega |
| POST | `/:token/incidencias` | `{ tipo: 'no_recibido'\|'paquete_danado'\|'conducta'\|'otro', descripcion }` |

## Administración — `/api/admin` (rol admin; acciones auditadas)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/resumen` | Indicadores operativos |
| GET | `/usuarios?rol=&estado=&q=&pagina=`, `/usuarios/:id` | Usuarios y su detalle |
| PATCH | `/usuarios/:id/estado` | `{ estado: 'activo'\|'suspendido', motivo }`; suspender corta sus sesiones y sockets |
| POST | `/usuarios/:id/telefono-verificado` | `{ motivo }`; verificación por llamada mientras no haya SMS |
| POST | `/usuarios/:id/pagos-manuales` | `{ meses, monto?, nota }` |
| GET | `/verificaciones` | Repartidores en revisión |
| GET | `/documentos/:id/archivo` | Archivo privado (aislado con CSP; los PDF se descargan) |
| PATCH | `/documentos/:id` | `{ estado: 'aprobado'\|'rechazado', motivo? }` |
| PATCH | `/repartidores/:id/verificacion` | `{ estado, motivo? }` |
| GET | `/pedidos?estado=&negocio_id=&repartidor_id=&pagina=`, `/pedidos/:id` | Pedidos con eventos, ofertas, estado de los PIN y recorrido |
| POST | `/pedidos/:id/cancelar` | `{ motivo }` |
| POST | `/pedidos/:id/pins/:tipo/regenerar` | `tipo`: `recoleccion` o `entrega` |
| GET | `/incidencias?estado=` | Incidencias |
| PATCH | `/incidencias/:id` | `{ estado, resolucion }` |
| GET | `/suscripciones?estado=&pagina=` | Suscripciones |
| GET | `/parametros` | Parámetros del sistema |
| PUT | `/parametros/:clave` | `{ valor }`, validado por clave |
| GET | `/auditoria?accion=&usuario_id=&pagina=` | Registro de auditoría |

## Tiempo real (Socket.IO, ruta `/socket.io`)

Avisos que envía el servidor: `pedido {pedidoId, tipo}`, `oferta {pedidoId}`, `oferta_retirada {pedidoId, motivo}`, `ubicacion {pedidoId}`, `incidencia {incidenciaId, pedidoId}`, `enlace_revocado {pedidoId}`.
Evento que envía el cliente: `seguir(token, ack)`. Detalles en [tiempo-real.md](tiempo-real.md).
