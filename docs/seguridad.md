# Seguridad de Delivery Royale

Revisión de la Fase 5. Cada control indica dónde está implementado y qué prueba lo verifica. Delivery Royale **no puede evitar el 100 % de los robos o fraudes**: los controles buscan prevenir, detectar, registrar y dar trazabilidad.

## Matriz de controles

| Riesgo | Control | Dónde | Prueba |
|---|---|---|---|
| Contraseñas filtradas | bcrypt (12 rondas); nunca en texto plano | `routes/auth.js` | `auth.test.js` |
| Fuerza bruta en login | 10 intentos por cuenta e IP + 30 por IP cada 15 min; hash de relleno para igualar tiempos | `middleware/limites.js` | `auth.test.js` (mismo mensaje); verificado a mano: el intento 31 recibe 429 |
| Enumeración de cuentas en login | Mismo mensaje para "no existe" y "contraseña incorrecta" | `routes/auth.js` | `auth.test.js` |
| Fijación de sesión | `session.regenerate()` al entrar | `routes/auth.js` | `auth.test.js` |
| Robo de cookie | `HttpOnly`, `SameSite=Lax`, `Secure` en producción, expiración por inactividad (12 h) | `config/sesion.js` | `seguridad.test.js` |
| Sesiones viejas tras cambiar la contraseña | Se cierran todas las demás sesiones | `routes/auth.js` | `seguridad.test.js` |
| CSRF | Cabecera `x-dr-csrf` obligatoria + `SameSite` + CORS de un solo origen | `middleware/auth.js` | `auth.test.js` |
| Secuestro de WebSocket entre sitios | Validación del `Origin` del socket | `realtime/socket.js` | `tiempo-real.test.js` |
| Acceso a datos ajenos (IDOR) | Rol + filtro por dueño en cada consulta; lo ajeno responde 404 | rutas | `acceso.test.js` |
| Escalada de rol | No hay registro de admin por API; el admin se crea por consola | `scripts/crear-admin.js` | `auth.test.js` |
| Asignación masiva de campos | zod descarta campos no declarados | `lib/esquemas.js`, rutas | `seguridad.test.js` |
| Inyección SQL | Consultas parametrizadas; las partes dinámicas son números validados o listas blancas | todo `services/` y `routes/` | revisión manual de cada interpolación |
| XSS | React escapa todo; sin `dangerouslySetInnerHTML`; CSP de helmet en la API | cliente | revisión manual |
| Archivos maliciosos | Firma real del archivo, 5 MB máx., nombres aleatorios, carpeta privada; al verlos, CSP `sandbox` y PDF como descarga | `lib/archivos.js`, `routes/admin.js` | `seguridad.test.js` |
| Asignación duplicada | Bloqueo de fila + UPDATE con guarda + índice único + idempotencia | `services/asignacion.js` | `concurrencia.test.js` |
| Transiciones arbitrarias | Máquina de estados en el servidor | `services/estados.js` | `acceso.test.js`, `excepciones.test.js` |
| Entrega al repartidor equivocado | PIN de recolección que solo ve el repartidor asignado; uno nuevo en cada reasignación | `services/pins.js` | `flujo.test.js`, `excepciones.test.js` |
| Entrega no recibida / fraude del repartidor | PIN de entrega que solo tiene el cliente | `services/pins.js` | `flujo.test.js` |
| Adivinar un PIN | 6 dígitos aleatorios (CSPRNG), cifrados (AES-256-GCM), con vigencia, 5 intentos → bloqueo + incidencia automática | `services/pins.js` | `acceso.test.js` |
| PIN en registros | Nunca se escribe en eventos, auditoría ni logs | `services/pins.js` | `acceso.test.js` |
| Enlace del cliente filtrado | Token de 256 bits; se guarda solo su HMAC; caduca; se puede revocar; `Referrer-Policy` | `services/seguimiento.js`, `index.html` | `flujo.test.js` |
| Datos personales de más | Cliente: solo nombre de pila del repartidor y final de la placa. Teléfono y ubicación del repartidor solo durante el servicio | rutas | `seguridad.test.js`, `flujo.test.js` |
| Conservación indefinida de datos | Recorridos borrados a los 30 días; datos del destinatario anonimizados a los 90 días del cierre | `workers/rondas.js`, `services/privacidad.js` | `seguridad.test.js` |
| Cuenta comprometida o abusiva | Suspensión inmediata (API y sockets), auditada | `routes/admin.js` | `admin.test.js`, `tiempo-real.test.js` |
| Repudio | Auditoría de inicios de sesión y acciones sensibles; historial completo de cada pedido | `services/auditoria.js`, `eventos_pedido` | `admin.test.js` |
| Manipulación del historial | La app solo inserta. Triggers opcionales que lo impiden desde la base | `database/endurecimiento/inmutables.sql` | `seguridad.test.js` |
| Secretos en el repositorio | `.env` ignorado por git; en producción la app no arranca sin `SESSION_SECRET` ni `APP_ENC_KEY` | `config/env.js` | revisión de cada commit |
| Dependencias vulnerables | `npm audit`: 0 vulnerabilidades; versión de `mysql2` forzada en `express-mysql-session` | `package.json` | `npm audit` |
| Abuso de la API | Límite general por IP, límite en registro, OTP, PIN y seguimiento; cuerpo máx. 100 KB | `middleware/limites.js` | — |

## Pendiente o fuera de alcance (con motivo)

| Tema | Estado |
|---|---|
| **Triggers de inmutabilidad** | Instalados en la base local con `npm run db:endurecer`, tras activar `log_bin_trust_function_creators = 1` en el servidor (lo autorizó el equipo). La base de pruebas los instala sola. **En producción** hay que activar ese parámetro en el servicio de MySQL (Aiven, Railway y similares lo permiten) y ejecutar `npm run db:endurecer`. |
| **Segundo factor para administradores** | No implementado. Recomendado (TOTP) antes de producción. |
| **Límites de intentos con varias instancias** | Viven en memoria de cada proceso. Con más de una instancia hace falta un almacén compartido (Redis). |
| **Contraseñas filtradas conocidas** | No se consulta una lista de contraseñas comprometidas (por ejemplo, Have I Been Pwned). Mejora sugerida. |
| **Cabeceras del sitio web en producción** | La API ya las envía. Las del SPA (CSP, HSTS) se configuran en el hosting durante el despliegue (Fase 7). |
| **Servicios de terceros en el navegador** | Google Fonts y OpenFreeMap reciben la IP de quien visita. La búsqueda de direcciones (Nominatim) recibe el texto que escribe el negocio, solo cuando pulsa "Buscar". Para producción conviene alojar las fuentes en el propio sitio y contratar proveedores con acuerdo de datos. |
| **Verificación de identidad** | La revisión de documentos es manual (admin). No hay validación automática contra el INE ni prueba de vida. |
| **Responsabilidades económicas** | Las define un documento de términos de servicio revisado por un abogado. Este proyecto no las establece. |
