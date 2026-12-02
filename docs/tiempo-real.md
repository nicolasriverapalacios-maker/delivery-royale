# Tiempo real y logística

## Cómo funciona

```
Servicio (aceptar, PIN, cancelar…) ──commit──► bus interno ──► Socket.IO ──aviso──► navegador
                                                                                    │
                                                         GET /api/… (con permisos) ◄┘
```

1. Cada servicio confirma su transacción y **después** publica un evento en el bus interno ([server/src/lib/bus.js](../server/src/lib/bus.js)).
2. [server/src/realtime/socket.js](../server/src/realtime/socket.js) traduce el evento en un **aviso mínimo** (`{ pedidoId, tipo }`) y lo envía solo a las salas que corresponden.
3. La pantalla recibe el aviso y vuelve a pedir los datos a la API REST, que es la que comprueba rol y dueño.

**Por qué solo avisos y no datos:** la autorización queda en un único lugar (la API, cubierta por las pruebas de acceso). Si el socket mandara datos, habría que repetir y probar los permisos en dos sitios.

## Salas

| Sala | Quién entra | Qué recibe |
|---|---|---|
| `u:<usuarioId>` | Cualquier persona con sesión | Ofertas nuevas o retiradas (repartidor); corte al suspender la cuenta |
| `n:<negocioId>` | El negocio | Cambios, ubicación e incidencias de **sus** pedidos |
| `r:<repartidorId>` | El repartidor | Cambios de **su** servicio |
| `s:<pedidoId>` | Cliente con un enlace válido (evento `seguir` con su token) | Cambios y ubicación de **su** pedido |
| `admin` | Administradores | Todos los avisos |

## Seguridad

- El socket usa la **misma sesión** que la API (cookie `dr.sid`, `httpOnly`).
- Se rechazan conexiones cuyo `Origin` no sea el del cliente: los WebSocket no están protegidos por CORS y sin esta validación otra página podría abrir un socket con la cookie de la persona.
- El cliente sin cuenta solo entra a la sala de un pedido si su token es válido y no caducó. Cada conexión puede seguir como máximo 5 enlaces.
- Al regenerar un enlace, quien tenía el anterior sale de la sala. Al suspender una cuenta se cortan sus conexiones abiertas.

Probado en [server/tests/tiempo-real.test.js](../server/tests/tiempo-real.test.js).

## Si se pierde la conexión

- El indicador cambia de **En vivo** a **Reconectando…** y Socket.IO reintenta solo.
- Mientras no hay conexión en tiempo real, las pantallas consultan la API cada 4 a 15 segundos. Con conexión, solo cada 30 segundos como respaldo.
- Al reconectar, cada pantalla recarga sus datos por si se perdió algún aviso.
- Sin internet, aparece una franja ámbar: lo que se ve puede no estar actualizado.
- La ubicación que el repartidor no pudo enviar se reintenta al volver la conexión. El servidor guarda la hora real de cada punto y no deja que un punto atrasado sobrescriba uno más reciente.

## Vigilancia de servicios (worker, cada 30 s)

| Alerta | Cuándo | Qué pasa |
|---|---|---|
| `alerta_retraso` | El repartidor aceptó y no recoge tras `asignacion.max_min_llegada` minutos | Aviso al negocio, que ya puede reasignar. Queda en el historial. |
| `senal_perdida` | El pedido va en camino y no llega ubicación desde hace `2 × ubicacion.vigencia_seg` | Aviso al negocio y al admin. El cliente deja de ver el mapa. |

Cada alerta se registra una sola vez por situación. Si la señal vuelve y se pierde otra vez, hay una alerta nueva. El sistema **no reasigna solo**: avisa, y decide el negocio.

## Límites conocidos

- **Ubicación en segundo plano:** una aplicación web no puede enviar la ubicación con el navegador cerrado o el teléfono bloqueado. Se mitiga con la Wake Lock API, que mantiene la pantalla encendida durante un servicio; con la antigüedad de cada ubicación, visible para el negocio; y con la alerta `senal_perdida`. Para un rastreo continuo haría falta una app nativa.
- **Varias instancias del servidor:** con más de un proceso, Socket.IO necesita un adaptador compartido (por ejemplo Redis) para que un aviso llegue a clientes conectados a otro proceso. Hoy se usa una sola instancia.
- **Notificaciones con la app cerrada:** hoy el repartidor recibe vibración y sonido solo con la app abierta. Las notificaciones push (Web Push) son una mejora pendiente.
