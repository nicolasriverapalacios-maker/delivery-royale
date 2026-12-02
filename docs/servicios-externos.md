# Servicios externos: qué está listo y qué falta

| Servicio | Estado actual | Qué falta para producción |
|---|---|---|
| **SMS (verificación de teléfono)** | Proveedor `consola`: el código se imprime en la terminal del servidor, y solo fuera de producción. En producción la API responde `503 SMS_NO_CONFIGURADO` y la pantalla explica que la verificación será por llamada: el admin llama y la marca con **Verificar por llamada** (queda auditado). | Cuenta en un proveedor (Twilio, MessageBird, etc.) y su implementación en `server/src/services/sms.js`. |
| **Pagos de suscripción** | Planes, suscripciones, periodo de prueba, gracia, vencimiento y pagos manuales registrados por un admin (marcados como `manual` y auditados). | Credenciales de prueba de Mercado Pago (Suscripciones / preapproval) y el webhook con validación de firma. No se marca ningún pago como aprobado sin confirmación. |
| **Mapas y geocodificación** | El backend trabaja con coordenadas. La interfaz (Fase 3) usará MapLibre con teselas gratuitas para desarrollo. | Proveedor de teselas y geocodificación con plan comercial. |
| **Rutas y ETA** | ETA aproximada: distancia en línea recta × 1.3 entre la velocidad media del vehículo. | Servicio de rutas (OSRM propio, Mapbox, etc.) si se quiere una ETA precisa. |
| **Almacenamiento de archivos** | Disco local, en una carpeta privada (`UPLOADS_DIR`) fuera de lo público, con verificación de la firma real del archivo. | Almacenamiento de objetos (S3 o similar) si el servidor no tiene disco persistente. |
