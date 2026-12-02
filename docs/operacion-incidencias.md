# Procedimiento operativo para incidencias

Guía para el equipo de soporte (administradores). Delivery Royale coordina entregas: **no procesa el dinero de los pedidos** y no garantiza evitar todos los robos o pérdidas. Las responsabilidades económicas entre negocio y repartidor deben quedar en unas condiciones de servicio revisadas por un abogado; este procedimiento solo ordena la investigación.

## Antes de resolver cualquier incidencia

1. Abre el pedido en **Admin → Pedidos** y revisa:
   - el **historial completo**: quién hizo cada cambio y a qué hora;
   - el **estado de los PIN**: si se usaron, cuántos intentos fallidos hubo y si alguno se bloqueó;
   - las **ofertas**: quién recibió el pedido y quién lo aceptó;
   - los **puntos de recorrido** del repartidor, si los hay.
2. Marca la incidencia **En revisión** para que las demás personas de soporte sepan que la atiendes.
3. Contacta a las partes por teléfono desde los datos del panel. No pidas nunca un PIN por teléfono.
4. Al cerrar, escribe en **Resolución** qué se revisó y qué se decidió. La ven quienes reportaron.

## Casos

### Pedido no entregado (cliente no responde o dirección incorrecta)
- El sistema ya registró `no_entregado` y abrió una incidencia.
- El negocio decide en su panel: **Reintentar entrega** (con la dirección corregida tras hablar con el cliente) o **Ya me lo devolvieron**.
- Soporte solo interviene si el paquete no regresa. En ese caso se trata como **pedido extraviado**.

### Cliente reporta "no recibí mi pedido"
- Si el pedido está **Entregado**, el PIN de entrega se capturó correctamente. Ese PIN solo lo tenía el cliente, así que es una prueba fuerte de que se entregó en mano. Revisa si el enlace se compartió con alguien más (puede haberse regenerado).
- Si **no** está entregado, revisa el último punto de ubicación y contacta al repartidor.
- Si hay indicios de fraude de cualquiera de las partes, suspende la cuenta en lo que se investiga y deja el motivo.

### Pedido extraviado o robado
1. Confirma en el historial el último estado y la hora de recolección (PIN de recolección usado).
2. Pide a las partes su versión y cualquier evidencia (fotos, mensajes).
3. Si el repartidor no responde, **suspende la cuenta** (corta sus sesiones al momento) y deja el motivo.
4. Recomienda al negocio presentar denuncia ante las autoridades si hubo robo. El historial y la auditoría sirven de respaldo.
5. Resuelve la incidencia con lo encontrado. Lo económico se rige por las condiciones de servicio.

### Paquete dañado
- Pide fotos al cliente o al negocio por el canal de soporte.
- Revisa si el repartidor reportó algo durante el servicio.
- Varios reportes del mismo repartidor justifican revisar su cuenta.

### Repartidor que acepta y no llega
- El sistema avisa al negocio (`alerta_retraso`) cuando pasan `asignacion.max_min_llegada` minutos. El negocio puede reasignar con un clic y eso abre una incidencia `no_llego`.
- Cancelaciones o retrasos repetidos de un mismo repartidor: revisa su historial y considera suspenderlo.

### Cancelaciones
- **Negocio:** solo antes de la recolección. Después, debe reportar una incidencia.
- **Repartidor:** solo antes de recoger. El pedido vuelve a buscarse y él ya no lo recibe. Queda registrado.
- **Admin:** puede cancelar en cualquier estado anterior a la recolección, con motivo obligatorio (auditado).

### PIN bloqueado
- Se bloquea tras 5 intentos fallidos y abre una incidencia automática `pin_bloqueado`.
- Verifica con las partes qué pasó: puede ser un error al escribir o un intento de suplantación.
- Solo entonces usa **Renovar PIN** en el pedido. Queda auditado y el PIN anterior deja de servir.

### Liquidación en disputa
- Ocurre cuando el repartidor reportó un pago y el negocio dice que no lo hizo.
- Delivery Royale no mueve ese dinero. Media entre las partes y anota la resolución en una incidencia `cobro`.

### Suscripción vencida
- Pasados los días de gracia, el negocio no puede publicar y el repartidor no recibe ofertas.
- Registra un pago manual **solo** con un comprobante verificado. Queda a tu nombre en la auditoría.
