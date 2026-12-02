# Estado del proyecto

Al cierre de la Fase 7. **Implementado** significa que el código existe y está conectado a la base real. **Probado** dice cómo se comprobó: pruebas de API (`npm test`, 67), pruebas en navegador (`npm run test:e2e`, 10) o verificación manual.

## Módulo A — Negocios

| Funcionalidad | Implementado | Probado |
|---|---|---|
| Registro e inicio de sesión | Sí | API + navegador |
| Datos y ubicación del establecimiento | Sí | API + navegador |
| Crear solicitud de entrega (recolección, destino, tarifa, instrucciones) | Sí | API + navegador |
| Estado del pedido en tiempo real | Sí | API + navegador |
| Ver al repartidor asignado | Sí | API + navegador |
| Seguimiento con mapa y ubicación del repartidor | Sí | API; mapa verificado a mano |
| Compartir el enlace del cliente (copiar, WhatsApp, regenerar) | Sí | API + navegador |
| Historial con filtros | Sí | Navegador |
| Cancelaciones (antes de recoger) | Sí | API + navegador |
| Reasignar si el repartidor no llega (con alerta automática) | Sí | API |
| Confirmar pagos al repartidor y disputas | Sí | API + navegador |
| Reportar incidencias | Sí | API |
| Consultar suscripción | Sí | API |
| Pagar la suscripción en línea | **No** | Requiere Mercado Pago |

## Módulo B — Repartidores

| Funcionalidad | Implementado | Probado |
|---|---|---|
| Registro | Sí | API + navegador |
| Verificar teléfono | Sí (código por SMS) | API. **En producción falta un proveedor de SMS**; mientras tanto, verificación por llamada desde el admin |
| Perfil y vehículo | Sí | API + navegador |
| Subir documentos (firma del archivo verificada) | Sí | API |
| Activar o desactivar disponibilidad | Sí | API + navegador |
| Compartir ubicación (permiso del navegador, reintento sin red) | Sí | Navegador (geolocalización simulada) |
| Recibir ofertas cercanas en tiempo real (vibración y sonido) | Sí | API + navegador. Vibración y sonido sin probar en un teléfono real |
| Ver detalles antes de aceptar (sin la dirección exacta del cliente) | Sí | API |
| Aceptar (asignación atómica) | Sí | API (20 simultáneos) + navegador (2 simultáneos) |
| PIN de recolección | Sí | API + navegador |
| Dirección de entrega y "Cómo llegar" | Sí | Navegador |
| Confirmar la entrega con PIN | Sí | API + navegador |
| No entregado (cliente no responde, dirección incorrecta) | Sí | API |
| Historial, ganancias y reportar pagos recibidos | Sí | API + navegador |
| Reportar incidencias | Sí | API |
| Suscripción | Consulta, sí; pago en línea, **no** | API |

## Módulo C — Clientes

| Funcionalidad | Implementado | Probado |
|---|---|---|
| Enlace privado, temporal y revocable | Sí | API + navegador |
| Estado, asignación, recolección y entrega en tiempo real | Sí | API + navegador |
| Ubicación del repartidor y hora estimada (solo en camino) | Sí | API |
| Datos básicos del repartidor (nombre de pila, vehículo, final de la placa) | Sí | API + navegador |
| PIN de entrega | Sí | API + navegador |
| Reportar problemas | Sí | API |

## Módulo D — Administración

| Funcionalidad | Implementado | Probado |
|---|---|---|
| Gestionar negocios y repartidores; suspender o reactivar | Sí | API |
| Revisar verificaciones y documentos | Sí | API |
| Supervisar pedidos con historial, ofertas, PIN y recorrido | Sí | API + navegador |
| Suscripciones y pagos manuales | Sí | API |
| Incidencias y reclamaciones | Sí | API |
| Estadísticas operativas | Sí | API; verificado a mano |
| Parámetros del sistema (rondas, tiempos, intentos, plazos) | Sí | API |
| Auditoría (inmutable en la base) | Sí | API |
| Verificar teléfonos por llamada | Sí | API |
| Segundo factor de autenticación | **No** | Pendiente |

## Logística y excepciones

| Caso | Estado |
|---|---|
| Ningún repartidor disponible (rondas de 2, 5 y 10 km y luego "sin repartidor") | Implementado y probado |
| Varios repartidores aceptando a la vez | Implementado y probado |
| Repartidor que acepta y no llega (alerta + reasignación) | Implementado y probado |
| Repartidor que cancela / negocio que cancela | Implementado y probado |
| Cliente que no responde / dirección incorrecta | Implementado y probado |
| Error de ubicación o pérdida de señal (alerta) | Implementado y probado |
| Pérdida de conexión (aviso, reintentos y reconexión) | Implementado y probado |
| Pedido extraviado / reclamación de no recibido | Incidencias + procedimiento ([operacion-incidencias.md](operacion-incidencias.md)) |
| PIN incorrecto o intento de fraude (bloqueo + incidencia) | Implementado y probado |
| Suscripción vencida | Implementado y probado |
| Liquidación pendiente o en disputa | Implementado y probado |

## Pendiente (requiere decisiones o cuentas externas)

| Pendiente | Qué hace falta |
|---|---|
| **SMS real** | Cuenta en un proveedor (Twilio u otro) e implementar `server/src/services/sms.js` |
| **Pagos de suscripción en línea** | Credenciales de prueba de Mercado Pago, webhook con validación de firma y autorización para cobrar |
| **Despliegue** | Cuenta en Railway (u otro), dominio y variables ([despliegue.md](despliegue.md)) |
| **Términos de servicio y privacidad** | Revisión legal; en especial, las responsabilidades por pérdidas o robos |
| **Segundo factor para administradores** | Implementar TOTP |
| **Subir evidencias (fotos) desde la interfaz** | La tabla existe; falta la ruta y la pantalla |
| **Notificaciones push con la app cerrada** | Web Push y aviso de privacidad |
| **Ubicación en segundo plano** | Solo es posible con una app nativa |
| **Mapas y geocodificación con plan comercial** | Proveedor con acuerdo de uso |
| **Escalar a varias instancias** | Redis para Socket.IO y para los límites de intentos |
| **Modo oscuro, pruebas de carga** | Mejoras futuras |
