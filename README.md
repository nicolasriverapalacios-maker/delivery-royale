# Delivery Royale

> Un pedido. Varios repartidores. Un ganador.

Aplicación web de logística para **negocios que ya tienen sus propios pedidos** (WhatsApp, teléfono, redes) y necesitan quién los entregue. El negocio publica la entrega, los repartidores verificados más cercanos la reciben al instante y **el primero que acepta se la queda**: la base de datos garantiza que no haya dos ganadores. El cliente sigue su pedido con un enlace privado, sin cuenta, y confirma la entrega con un PIN.

**No es un marketplace:** los clientes no buscan restaurantes ni compran aquí. Delivery Royale cobra una mensualidad ($299 negocios, $99 repartidores) y **cero comisión por pedido**: el negocio paga la tarifa directo al repartidor.

Proyecto de la materia **Aplicaciones Web**.

## Capturas

| Negocio (escritorio) | Repartidor (móvil) | Cliente (móvil) |
|---|---|---|
| ![Tablero de despacho](docs/entrega/capturas/04-negocio-despacho.png) | ![Ofertas para el repartidor](docs/entrega/capturas/14-repartidor-ofertas.png) | ![Seguimiento del pedido](docs/entrega/capturas/22-cliente-en-camino.png) |

Panel de administración: [resumen operativo](docs/entrega/capturas/25-admin-resumen.png). Las 34 pantallas están en [`docs/entrega/capturas`](docs/entrega/capturas).

> Los datos de las capturas son ficticios.

## Qué incluye

| Módulo | Para quién | Lo principal |
|---|---|---|
| **Negocio** | Escritorio o tableta | Tablero de despacho en vivo, nueva entrega con mapa, PIN de recolección, enlace para el cliente, cancelar o reasignar, pagos a repartidores, incidencias |
| **Repartidor** | Teléfono | Disponibilidad, ubicación, ofertas con aviso, servicio paso a paso con PIN, ganancias, documentos |
| **Cliente** | Teléfono, sin cuenta | Estado en tiempo real, repartidor, mapa y hora estimada, PIN de entrega, reportar problemas |
| **Admin** | Escritorio | Resumen, pedidos con historial completo, verificaciones, incidencias, suscripciones, parámetros, auditoría |

Lo que está terminado, lo que está probado y lo que falta: **[docs/estado.md](docs/estado.md)**.

## Stack

React 19 + Vite (SPA) con la rejilla de Bootstrap 5 y CSS propio · Node.js 24 + Express 5 · MySQL 9 · Socket.IO · MapLibre · Vitest, Supertest y Playwright.
Se partió de lo visto en la materia; cada pieza agregada tiene su justificación en [docs/arquitectura.md](docs/arquitectura.md).

## Puesta en marcha (desarrollo)

Requisitos: **Node.js 22 o superior** y **MySQL 8 o superior** en ejecución.

1. Instala las dependencias:
   ```powershell
   npm install
   ```
2. Crea tu `.env` a partir del ejemplo y escribe tu usuario y contraseña de MySQL (el usuario necesita permisos para crear bases):
   ```powershell
   Copy-Item .env.example .env
   ```
3. Crea la base y aplica las migraciones:
   ```powershell
   npm run db:migrate
   ```
4. (Opcional) Instala los triggers que protegen la auditoría ([docs/seguridad.md](docs/seguridad.md)):
   ```powershell
   npm run db:endurecer
   ```
5. Crea las cuentas de **prueba**. Los correos y la contraseña están en [database/seeds/dev.js](database/seeds/dev.js):
   ```powershell
   npm run db:seed
   ```
6. Levanta la API y la web:
   ```powershell
   npm run dev
   ```
   Abre http://localhost:5173. La API responde en http://localhost:3000/api/salud.

En Windows, si MySQL no está corriendo: **Servicios → MySQL91 → Iniciar**.

## Recorrido de prueba

Una ventana del navegador guarda una sola sesión: usa una ventana normal y otra privada (o dos navegadores) para ver dos roles a la vez.

1. **Negocio:** entra con `negocio.prueba@deliveryroyale.test` y publica una entrega con **Nueva entrega**.
2. **Repartidor:** en otra ventana, entra con `repartidor1.prueba@deliveryroyale.test`, activa **Disponible** y permite la ubicación. La oferta aparece al instante; acéptala y díctale al negocio tu PIN de recolección.
3. **Negocio:** captura el PIN en el pedido y copia el **enlace para tu cliente**.
4. **Cliente:** abre el enlace (no necesita cuenta). Ahí está el PIN de entrega; el repartidor lo captura para cerrar el pedido.
5. **Admin:** entra con `admin.prueba@deliveryroyale.test` para ver el pedido, su historial y la auditoría.

Para un administrador real: `npm run crear-admin -- correo@dominio.com`. Pide la contraseña en la terminal.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | API (con recarga automática) y web Vite a la vez |
| `npm run build` | Compila la web en `client/dist` |
| `npm start` | Arranca el servidor; en producción también sirve la web compilada |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:endurecer` | Instala los triggers de inmutabilidad de la auditoría y el historial |
| `npm run db:seed` | Crea cuentas de PRUEBA (no se ejecuta en producción) |
| `npm run crear-admin -- <correo>` | Crea un administrador |
| `npm test` | 67 pruebas de API, seguridad, concurrencia y tiempo real |
| `npm run test:e2e` | 10 pruebas en Chrome: recorrido completo, concurrencia, móvil y accesibilidad |

## Estructura

```
client/      Web: React + Vite (design/, lib/, components/, modulos/{negocio,repartidor,cliente,admin})
server/      API: Express (routes/, services/, realtime/, workers/, middleware/) y sus pruebas
database/    Migraciones SQL, semillas de prueba y triggers de endurecimiento
e2e/         Pruebas de extremo a extremo (Playwright)
docs/        Documentación
```

## Documentación

| Documento | Contenido |
|---|---|
| [estado.md](docs/estado.md) | Funcionalidades implementadas, probadas y pendientes |
| [arquitectura.md](docs/arquitectura.md) | Componentes, capas, relación con la materia y decisiones técnicas |
| [api.md](docs/api.md) | Todas las rutas de la API y los eventos de tiempo real |
| [base-de-datos.md](docs/base-de-datos.md) | Diagrama entidad-relación y justificación de cada tabla |
| [estados.md](docs/estados.md) | Máquina de estados del pedido, asignación atómica y PIN |
| [tiempo-real.md](docs/tiempo-real.md) | Socket.IO, reconexión, vigilancia de servicios y límites de una web app |
| [seguridad.md](docs/seguridad.md) | Matriz de controles de seguridad y pendientes |
| [operacion-incidencias.md](docs/operacion-incidencias.md) | Qué hace soporte ante pedidos perdidos, dañados o no entregados |
| [pruebas.md](docs/pruebas.md) | Cobertura de las pruebas frente a lo pedido |
| [diseno.md](docs/diseno.md) | Identidad visual y decisiones de interfaz |
| [despliegue.md](docs/despliegue.md) | Cómo publicarlo (Railway) y lista de comprobación |
| [servicios-externos.md](docs/servicios-externos.md) | SMS, pagos, mapas: qué está listo y qué falta |

## Avisos importantes

- **No se procesan pagos reales.** Las suscripciones se registran a mano desde el admin hasta integrar un proveedor.
- **Ningún sistema evita el 100 % de los robos.** Delivery Royale previene (PIN, verificación), detecta (alertas) y deja rastro (historial y auditoría inmutables). Las responsabilidades económicas deben quedar en unas condiciones de servicio revisadas por un abogado.
