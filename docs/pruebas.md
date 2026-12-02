# Pruebas de Delivery Royale

| Tipo | Herramienta | Comando | Cantidad | Base de datos |
|---|---|---|---|---|
| API e integración | Vitest + Supertest + socket.io-client | `npm test` | 66 | `delivery_royale_test` (se recrea en cada corrida) |
| Extremo a extremo (navegador real) | Playwright + Chrome + axe-core | `npm run test:e2e` | 10 | `delivery_royale_e2e_test` (se recrea en cada corrida) |

Las pruebas E2E levantan su propio entorno: API en el puerto 3100 y web en el 5174. No tocan la base ni los servidores de desarrollo y usan Chrome con un perfil temporal. Al fallar guardan capturas y una traza en `test-results/`, y el reporte HTML queda en `e2e/reporte/`.

## Cobertura de lo que pedía el proyecto

| Caso | Prueba de API | Prueba en navegador |
|---|---|---|
| Recorrido completo negocio → repartidor → cliente → admin | `flujo.test.js` | `recorrido.spec.js` (3 navegadores a la vez; repartidor con geolocalización real del navegador) |
| Dos repartidores aceptando simultáneamente | `concurrencia.test.js` (20 a la vez; se comprobó que falla si se quitan las protecciones) | `excepciones.spec.js` (dos teléfonos tocan "Aceptar" al mismo tiempo) |
| Usuario intentando consultar pedidos ajenos | `acceso.test.js` | `excepciones.spec.js` |
| Repartidor completando pedidos sin autorización | `acceso.test.js` | — |
| PIN incorrecto, vencido o bloqueado | `acceso.test.js`, `flujo.test.js` | `recorrido.spec.js` (PIN incorrecto y luego el correcto) |
| Negocio modificando pedidos ajenos | `acceso.test.js` | — |
| Cancelaciones | `excepciones.test.js` | `excepciones.spec.js` (el repartidor queda libre al instante) |
| Reasignaciones (no llega, repartidor cancela) | `excepciones.test.js`, `tiempo-real.test.js` | — |
| Ningún repartidor disponible / rondas de búsqueda | `excepciones.test.js` | — |
| Cliente no responde → reintento → devolución | `excepciones.test.js` | — |
| Suscripción vencida | `acceso.test.js` | — |
| Errores de conectividad | `tiempo-real.test.js` (reconexión) | `excepciones.spec.js` (sin red: aviso, reconexión y datos al día) |
| Navegación móvil | — | `movil-accesibilidad.spec.js` (sin desplazamiento lateral, pestañas, menú) |
| Actualizaciones en tiempo real | `tiempo-real.test.js` | `recorrido.spec.js`, `excepciones.spec.js` (ningún paso recarga la página) |
| Seguridad (sesiones, cabeceras, archivos, datos personales, inmutabilidad) | `seguridad.test.js`, `auth.test.js` | `excepciones.spec.js` (accesos) |
| Accesibilidad (WCAG 2.1 A/AA) | — | `movil-accesibilidad.spec.js` (axe-core en 9 pantallas) |

## Lo que encontraron las pruebas E2E (y se corrigió)

| Hallazgo | Corrección |
|---|---|
| Texto blanco sobre verde en el interruptor "Disponible" y en "Confirmar pago": contraste 3.2:1 (no cumple AA) | Nuevo token `--menta-fuerte` (`#08704e`, 6:1) |
| Etiquetas ámbar ("Periodo de prueba", "Pendiente") y la franja "Sin conexión" no cumplían contraste AA | `--ambar` pasa a `#8f5600` (≥ 5.8:1) |
| Al perder la red, el indicador seguía en "En vivo" hasta ~45 s | La app reacciona al evento `offline` del navegador: "Reconectando…" al instante y reconexión al volver la red |
| Un clic en el mapa antes de que terminara de cargar no marcaba el punto | El formulario ya lo avisaba con claridad. El mapa ahora expone su estado (`aria-busy` y `data-listo`) |

## Lo que no cubren las pruebas automáticas

- **Teléfonos reales:** vibración, sonido de ofertas, Wake Lock y ubicación en segundo plano dependen del dispositivo. La geolocalización sí se prueba, simulada por el navegador.
- **Verificación del teléfono por SMS** en la interfaz: el SMS de desarrollo se imprime en la consola. El flujo está probado por API (`auth.test.js`).
- **Pagos con Mercado Pago:** no están integrados (ver [servicios-externos.md](servicios-externos.md)).
- **Límites de intentos en E2E:** se relajan con `LIMITES_RELAJADOS=1`, ignorado en producción, porque las pruebas crean muchas cuentas desde la misma IP. El tope de login por IP se verificó a mano contra el servidor de desarrollo.
- **Carga y rendimiento:** no hay pruebas de estrés todavía.
