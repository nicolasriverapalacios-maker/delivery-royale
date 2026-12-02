# Arquitectura

## Visión general

```
                ┌─────────────────────────── Navegador ───────────────────────────┐
                │  SPA React (Vite)                                                 │
                │  /negocio/*   /repartidor/* (móvil)   /seguimiento/:token   /admin/* │
                └──────────────┬───────────────────────────────┬──────────────────┘
                     fetch /api (cookie + x-dr-csrf)    Socket.IO (misma cookie)
                               │                               │
┌──────────────────────────────▼───────────────────────────────▼──────────────────┐
│ Node.js 24 · Express 5 (un solo servicio)                                        │
│  helmet · CORS · límites de intentos · sesión en MySQL · validación zod          │
│  routes/      → qué rol puede llamar qué                                         │
│  services/    → reglas de negocio (estados, asignación, PIN, seguimiento…)       │
│  realtime/    → Socket.IO: solo avisos, nunca datos                              │
│  workers/     → rondas de búsqueda, vigilancia, vencimientos, limpieza           │
│  cliente.js   → en producción entrega el SPA compilado con su CSP                │
└──────────────────────────────┬───────────────────────────────────────────────────┘
                               │ pool mysql2 · transacciones · SELECT … FOR UPDATE
                      ┌────────▼─────────┐        uploads/ (archivos privados)
                      │ MySQL 8/9 (InnoDB)│
                      └──────────────────┘
```

**Principio rector:** el navegador nunca decide. Toda regla (quién puede hacer qué, en qué estado, con qué PIN) la valida el servidor, y las críticas también la base de datos (índice único de servicio activo, triggers de inmutabilidad).

## Por qué este stack

Se partió de lo visto en la materia **Aplicaciones Web** y solo se agregó lo necesario:

| Visto en clase | Uso en el proyecto |
|---|---|
| HTML, CSS y diseño responsive (prácticas 1–28) | Sistema de diseño con variables CSS, móvil primero |
| React + Vite (tours-react, práctica 29) | SPA con componentes, rutas y carga diferida por módulo |
| Node + Express, rutas, middleware (U3 P1–P7) | API REST y middlewares de rol, dueño, suscripción e idempotencia |
| `express-session` con `regenerate` (U3 P8) | Sesiones, ahora persistentes en MySQL y con cookie segura |
| MySQL con `mysql2`, `.env` y CRUD (U3 P9–P10) | Base normalizada, consultas parametrizadas y transacciones |
| API REST + cliente React (U3 P11) | Arquitectura cliente/servidor completa |

Agregado con justificación: **Socket.IO** (tiempo real), **zod** (validación), **bcryptjs** (contraseñas), **helmet** y **express-rate-limit** (seguridad), **multer** (archivos), **MapLibre** (mapas), **Vitest/Supertest/Playwright** (pruebas).

Se descartó Supabase porque se apartaba de lo visto en clase, requería Docker para trabajar en local, y porque con Express las reglas críticas quedan en código propio, fácil de explicar y de probar.

## Capas del servidor

| Carpeta | Responsabilidad |
|---|---|
| `config/` | Variables de entorno (falla al arrancar si falta algo crítico en producción) y sesión |
| `db/` | Pool, transacciones con reintento ante interbloqueo |
| `middleware/` | Autenticación, roles, CSRF, suscripción, idempotencia, límites, validación y errores |
| `routes/` | Una por módulo (`auth`, `negocio`, `repartidor`, `seguimiento`, `admin`) |
| `services/` | `estados` (máquina de estados), `asignacion`, `busqueda` (rondas), `pedidos`, `pins`, `seguimiento`, `suscripciones`, `incidencias`, `vigilancia`, `privacidad`, `auditoria`, `parametros`, `sms` |
| `realtime/` | Socket.IO: salas y traducción de eventos internos a avisos |
| `workers/` | Tareas periódicas (5 s, 30 s y 10 min), sin solaparse consigo mismas |
| `lib/` | Cifrado, geografía, archivos, bus de eventos y esquemas de validación |

## Estructura del cliente

| Carpeta | Contenido |
|---|---|
| `design/` | Tokens, componentes y layouts (CSS propio) |
| `lib/` | Cliente de la API, sesión, tiempo real, carga de datos (`usarDatos`) y formatos |
| `components/` | Botones, campos, avisos, diálogos, mapa, la Zona, PIN, línea de tiempo… |
| `app/` | Layout de consola y rutas protegidas |
| `paginas/` | Inicio, entrar, registro |
| `modulos/` | `negocio/`, `repartidor/`, `cliente/`, `admin/`, cada uno con sus rutas, cargado bajo demanda |

## Decisiones técnicas registradas

| Decisión | Motivo |
|---|---|
| Asignación con `SELECT … FOR UPDATE` + UPDATE con guarda + índice único | Garantía en la base, no en el navegador ([estados.md](estados.md)) |
| PIN cifrados (AES-256-GCM) en lugar de hash | Hay que mostrarlos a quien corresponde |
| Coordenadas `DECIMAL` y filtro por "caja" + `ST_Distance_Sphere` | Simple, indexable y suficiente a escala de ciudad |
| Socket.IO solo con avisos | Los permisos quedan en un solo lugar, la API ([tiempo-real.md](tiempo-real.md)) |
| Un solo servicio en producción | Misma cookie, mismo dominio y WebSocket sin proxy intermedio ([despliegue.md](despliegue.md)) |
| Rondas y tiempos en la tabla `parametros` | El admin los ajusta sin desplegar |
| La vigilancia avisa, no reasigna sola | Las decisiones con dinero y personas las toma el negocio |
