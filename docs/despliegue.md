# Despliegue

## Opción recomendada: un solo servicio (Railway)

En producción, Express sirve la API, los WebSocket **y** el SPA compilado desde el mismo dominio. Así la cookie de sesión (`SameSite=Lax`) funciona, no hace falta CORS entre sitios y Socket.IO usa WebSocket directo. Railway ofrece Node y MySQL en el mismo proyecto.

> Los pasos describen el panel de Railway al momento de escribir esto. Si algún nombre cambió, la idea es la misma en Render, Fly.io o un VPS: construir, migrar y arrancar.

1. **Sube el repositorio a GitHub** (privado) y conéctalo en Railway: *New Project → Deploy from GitHub repo*.
2. **Agrega MySQL:** *New → Database → MySQL*.
3. **Variables del servicio web** (*Variables*):

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Las de tu MySQL de Railway (puedes usar referencias como `${{MySQL.MYSQLHOST}}`) |
   | `SESSION_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `APP_ENC_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` **Guárdala:** si cambia, los PIN y enlaces existentes dejan de poder leerse |
   | `CLIENT_ORIGIN` y `PUBLIC_URL` | `https://tu-dominio` (el dominio público del servicio) |
   | `UPLOADS_DIR` | Ruta de un volumen persistente, por ejemplo `/data/uploads` |

   No definas `API_PORT`: en producción la app usa el `PORT` que asigna Railway. Sin `SESSION_SECRET` o `APP_ENC_KEY`, la app se niega a arrancar.
4. **Comandos** (*Settings*):
   - Build: `npm ci && npm run build`
   - Pre-deploy (migraciones): `npm run db:migrate`
   - Start: `npm start`
   - Healthcheck: `/api/salud`
5. **Volumen** para los documentos de los repartidores, montado en la ruta de `UPLOADS_DIR`. Sin volumen se pierden en cada despliegue.
6. **Triggers de inmutabilidad**, una vez: `npm run db:endurecer` desde la consola del servicio. Si MySQL lo rechaza por privilegios, activa `log_bin_trust_function_creators` en la configuración de la base (ver [seguridad.md](seguridad.md)).
7. **Primer administrador**, desde la consola del servicio: `npm run crear-admin -- tu-correo@dominio.com`.
8. **No ejecutes `npm run db:seed` en producción** (el script se niega a hacerlo).

### Lista de comprobación antes de abrir al público

- [ ] HTTPS activo (Railway lo da en su dominio). La cookie es `Secure` en producción.
- [ ] `SESSION_SECRET` y `APP_ENC_KEY` guardadas en un gestor de contraseñas del equipo.
- [ ] Respaldos automáticos de MySQL activados.
- [ ] Proveedor de SMS configurado o, mientras tanto, verificación por llamada desde el admin (ver [servicios-externos.md](servicios-externos.md)).
- [ ] Términos de servicio y aviso de privacidad revisados por un abogado (la app guarda nombre, teléfono y ubicación de personas).
- [ ] Segundo factor para las cuentas de administración (pendiente, ver [seguridad.md](seguridad.md)).
- [ ] Una sola instancia del servicio. Con varias hacen falta Redis para Socket.IO y para los límites de intentos.

## Opción alternativa: frontend en Vercel + API aparte

Es posible, pero **no se recomienda** con el diseño actual:
- La web (`*.vercel.app`) y la API (`*.railway.app`) serían sitios distintos, y la cookie `SameSite=Lax` no viajaría en las peticiones. Habría que redirigir `/api` y `/socket.io` desde Vercel hacia la API (*rewrites*) para que el navegador vea un solo dominio.
- Las redirecciones de Vercel no dejan pasar WebSocket. Socket.IO caería a *long-polling*: funciona, pero es menos eficiente.
- Las cabeceras de seguridad del sitio (CSP, HSTS) habría que copiarlas de [server/src/cliente.js](../server/src/cliente.js) a la configuración de Vercel.

## Probar el modo producción en tu computadora

```powershell
npm run build
$env:NODE_ENV="production"; $env:API_PORT="3200"; $env:CLIENT_ORIGIN="http://localhost:3200"; $env:PUBLIC_URL="http://localhost:3200"; npm start
```

Abre http://localhost:3200: el mismo servidor entrega la web y la API. Así se verificó: cabeceras CSP y HSTS presentes, mapa, fuentes y tiempo real funcionando, sin errores de CSP en la consola.
