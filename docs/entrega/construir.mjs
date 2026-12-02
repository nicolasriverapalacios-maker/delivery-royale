// Genera el PDF de la documentación final.  Uso: node docs/entrega/construir.mjs
// Requiere: npm run dev corriendo (para copiar el HTML real de una pantalla) y las capturas en docs/entrega/capturas.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import mysql from 'mysql2/promise'
import { D } from './diagramas.mjs'
import { VISTAS, GRUPOS } from './vistas.mjs'
import { CONSULTAS } from './consultas.mjs'
import { cargarDiccionario } from './diccionario.mjs'
import * as T from './texto.mjs'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '..', '..')
if (existsSync(path.join(raiz, '.env'))) process.loadEnvFile(path.join(raiz, '.env'))
const salidaDir = path.join(aqui, 'salida')
mkdirSync(salidaDir, { recursive: true })
const PDF = path.join(aqui, 'Delivery-Royale-Documentacion-Final.pdf')
const FECHA = '26 de noviembre de 2026'

// ───────── utilidades ─────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const leer = (rel) => readFileSync(path.join(raiz, rel), 'utf8').replace(/\r\n/g, '\n').replace(/\t/g, '  ').trimEnd()
const version = (n) => { try { return JSON.parse(readFileSync(path.join(raiz, 'node_modules', n, 'package.json'), 'utf8')).version } catch { return '' } }
let figuras = 0
const toc = []
const H = (nivel, num, texto) => {
  const t = `${num} ${texto}`.trim()
  toc.push({ nivel, t })
  return `<h${nivel} class="n${nivel}">${esc(t)}</h${nivel}>`
}
const codigo = (rel, descripcion) => {
  const c = leer(rel)
  return `<div class="archivo"><div class="archivo-cab"><b>${esc(rel)}</b><span>${c.split('\n').length} líneas</span></div>${descripcion ? `<p class="archivo-desc">${descripcion}</p>` : ''}<pre class="codigo">${esc(c)}</pre></div>`
}
const diagrama = (clave, pie) => { figuras++; return `<figure class="diag"><div class="mermaid">${esc(D[clave])}</div><figcaption>Figura ${figuras}. ${pie}</figcaption></figure>` }
const pseudo = (titulo, texto) => `<div class="archivo"><div class="archivo-cab"><b>${esc(titulo)}</b><span>pseudocódigo</span></div><pre class="codigo">${esc(texto)}</pre></div>`
const tabla = (cab, filas, clase = 't') => `<table class="${clase}"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`

function embellecer(html) {
  const vacios = new Set(['input', 'br', 'img', 'meta', 'hr'])
  let nivel = 0
  return html.replace(/>\s+</g, '><').split(/(<[^>]+>)/).filter((x) => x.trim()).map((x) => {
    if (x.startsWith('</')) { nivel = Math.max(0, nivel - 1); return '  '.repeat(nivel) + x }
    if (x.startsWith('<')) { const l = '  '.repeat(nivel) + x; const nombre = x.match(/^<(\w+)/)?.[1]; if (!x.endsWith('/>') && !vacios.has(nombre)) nivel++; return l }
    return '  '.repeat(nivel) + x.trim()
  }).join('\n')
}

// ───────── datos reales: base de datos, pantallas y rutas ─────────
const db = await mysql.createConnection({ host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'delivery_royale', timezone: 'Z' })
const dic = await cargarDiccionario(db)
const [[neg]] = await db.query('SELECT lat, lng FROM negocios WHERE id = 1')
const [[sof]] = await db.query(`SELECT id FROM repartidores WHERE nombre = 'Sofía'`)
const [[ana]] = await db.query(`SELECT id FROM repartidores WHERE nombre = 'Ana'`)
// El pedido de demostración pudo agotar sus rondas mientras tanto: se reactiva (por la API real) para que las consultas tengan datos.
{
  const [[ped]] = await db.query("SELECT id, estado FROM pedidos WHERE folio_externo = 'WA-1050'")
  if (ped && ped.estado !== 'buscando') {
    await db.execute('UPDATE repartidores SET disponible = TRUE, ubicacion_en = UTC_TIMESTAMP(3) WHERE id = ?', [sof.id])
    const login = await fetch('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'x-dr-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'negocio.prueba@deliveryroyale.test', password: process.env.SEED_PASSWORD || 'Prueba-Royale-2026' }) })
    const cookie = login.headers.get('set-cookie')?.split(';')[0]
    if (cookie) await fetch(`http://localhost:3000/api/negocio/pedidos/${ped.id}/relanzar`, { method: 'POST', headers: { 'x-dr-csrf': '1', cookie, 'content-type': 'application/json' }, body: '{}' })
    await db.execute('UPDATE pedidos SET ronda_vence_en = ? WHERE id = ? AND estado = ?', [new Date(Date.now() + 3 * 36e5), ped.id, 'buscando'])
  }
}
const ctxConsultas = { lat: Number(neg.lat), lng: Number(neg.lng), repSofia: sof.id, repAna: ana.id }
const resultados = []
for (const c of CONSULTAS) resultados.push(c.correr ? await c.correr(db, ctxConsultas).catch((e) => ({ nota: `No se pudo ejecutar: ${e.message}`, filas: [] })) : null)
await db.end()

let formularioHtml = ''
{
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await b.newPage()
    await p.goto('http://localhost:5173/entrar')
    await p.locator('.acceso-form form').waitFor({ timeout: 10_000 })
    formularioHtml = embellecer(await p.locator('.acceso-form form').evaluate((el) => el.outerHTML.replace(/ class="[^"]*"/g, (m) => m)))
  } catch { formularioHtml = '(no se pudo obtener el HTML de la pantalla: el servidor de desarrollo no estaba corriendo)' }
  await b.close()
}

const MODULOS = { auth: '/api/auth', negocio: '/api/negocio', repartidor: '/api/repartidor', seguimiento: '/api/seguimiento', admin: '/api/admin' }
const ROL = { auth: 'Cualquiera', negocio: 'Negocio', repartidor: 'Repartidor', seguimiento: 'Cliente (enlace)', admin: 'Administrador' }
const rutas = []
for (const m of Object.keys(MODULOS)) {
  const src = leer(`server/src/routes/${m}.js`)
  for (const r of src.matchAll(new RegExp(`^${m}\\.(get|post|put|patch|delete)\\('([^']+)'`, 'gm'))) rutas.push([r[1].toUpperCase(), MODULOS[m] + (r[2] === '/' ? '' : r[2]), ROL[m]])
}
const capturaDe = (n) => readdirSync(path.join(aqui, 'capturas')).find((f) => f.startsWith(`${n}-`))

// ───────── contenido ─────────
const logo = readFileSync(path.join(aqui, 'recursos', 'logo-delivery-royale.svg'), 'utf8').replace('width="256" height="256"', 'width="100" height="100"')

const portada = `
<section class="portada">
  <div class="p-top"><img class="p-upq" src="../recursos/upqroo.png" alt="Universidad Politécnica de Quintana Roo"></div>
  <div class="p-centro">
    <div class="p-logo">${logo}</div>
    <h1 class="p-titulo">Delivery Royale</h1>
    <p class="p-lema">Un pedido. Varios repartidores. Un ganador.</p>
    <p class="p-doc">Documentación final del proyecto</p>
    <p class="p-mat">Aplicaciones Web</p>
    <p class="p-car">Ingeniería en Tecnologías de la Información e Innovación Digital<br>Grupo 24BM</p>
    <div class="p-int"><p class="p-int-t">Integrantes del equipo</p>${T.INTEGRANTES.map((n) => `<p>${n}</p>`).join('')}</div>
    <p class="p-fecha">${FECHA}</p>
  </div>
</section>`

function listadoCodigo(archivos) { return archivos.map(([rel, d]) => codigo(rel, d)).join('\n') }

const CODIGO_CSS = [['client/src/design/tokens.css', 'Variables del diseño y estilos base de la página.'], ['client/src/design/componentes.css', 'Piezas reutilizables: botones, formularios, paneles, etiquetas, tablas, diálogos, línea de tiempo, PIN, mapa y la Zona.'], ['client/src/design/layouts.css', 'Estructura de cada módulo y de las páginas públicas.']]
const CODIGO_JS = [
  ['client/src/main.jsx', 'Punto de entrada: monta la aplicación y carga los tres archivos de estilos.'],
  ['client/src/App.jsx', 'Define las rutas, la protección por rol y la carga diferida de cada módulo.'],
  ['client/src/lib/api.js', 'Cliente de la API: agrega la cabecera anti-CSRF y la clave de idempotencia, y convierte los errores en mensajes.'],
  ['client/src/lib/sesion.jsx', 'Contexto con el usuario en sesión (entrar, registrar, salir).'],
  ['client/src/lib/usarDatos.js', 'Hook que carga datos y los mantiene al día con los avisos de tiempo real.'],
  ['client/src/lib/tiempoReal.jsx', 'Conexión con Socket.IO, indicador En vivo y aviso de falta de internet.'],
  ['client/src/lib/formato.js', 'Formatos de dinero y fechas, y los nombres legibles de estados, eventos e incidencias.'],
  ['client/src/app/Protegida.jsx', 'Deja pasar solo al rol indicado.'],
  ['client/src/app/LayoutConsola.jsx', 'Estructura con barra lateral de negocio y administración.'],
  ['client/src/components/ui.jsx', 'Botón, campo, aviso, etiqueta de estado, diálogo, filtros y estados de carga.'],
  ['client/src/components/avisos.jsx', 'Avisos emergentes y el hook que ejecuta acciones con estado de carga.'],
  ['client/src/components/Zona.jsx', 'La animación de los radios de búsqueda.'],
  ['client/src/components/Pin.jsx', 'Casillas para mostrar un PIN y campo para capturarlo.'],
  ['client/src/components/Mapa.jsx', 'Mapa con MapLibre y sus marcadores.'],
  ['client/src/components/SelectorLugar.jsx', 'Dirección, búsqueda y selección del punto en el mapa.'],
  ['client/src/components/LineaTiempo.jsx', 'Historial de un pedido.'],
  ['client/src/paginas/Entrar.jsx', 'Pantalla de inicio de sesión.'],
  ['client/src/modulos/negocio/NuevoPedido.jsx', 'Formulario para publicar una entrega.'],
  ['client/src/modulos/negocio/DetallePedido.jsx', 'Seguimiento de un pedido y sus acciones.'],
  ['client/src/modulos/repartidor/usarUbicacion.js', 'Envío de la ubicación del repartidor.'],
  ['client/src/modulos/repartidor/Servicio.jsx', 'Servicio activo paso a paso.'],
  ['client/src/modulos/cliente/Seguimiento.jsx', 'Pantalla del cliente con su enlace.'],
  ['client/src/modulos/admin/Pedidos.jsx', 'Lista y detalle de pedidos para el administrador.']
]
const CODIGO_BS = [
  ['client/src/paginas/Inicio.jsx', 'Página de inicio: los pasos y los precios usan la rejilla de Bootstrap.'],
  ['client/src/modulos/admin/Resumen.jsx', 'Resumen del administrador: seis indicadores con row-cols responsivo.'],
  ['client/src/modulos/negocio/Perfil.jsx', 'Formulario con tres columnas en computadora y una en teléfono.']
]
function usosBootstrap() {
  const re = /^(container(-(sm|md|lg|xl|xxl|fluid))?|row|col(-(sm|md|lg|xl|xxl))?(-\d+)?|row-cols(-(sm|md|lg|xl|xxl))?-\d+|g[xy]?-\d)$/
  const filas = []
  const recorrer = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) recorrer(p)
      else if (/\.jsx$/.test(e.name)) {
        const usadas = new Set()
        for (const m of readFileSync(p, 'utf8').matchAll(/className="([^"]+)"/g)) for (const k of m[1].split(/\s+/)) if (re.test(k)) usadas.add(k)
        if (usadas.size) filas.push([`<i>${esc(path.relative(path.join(raiz, 'client', 'src'), p).split(path.sep).join('/'))}</i>`, `<code>${esc([...usadas].join(' '))}</code>`])
      }
    }
  }
  recorrer(path.join(raiz, 'client', 'src'))
  return tabla(['Archivo', 'Clases de Bootstrap que usa'], filas)
}

const CODIGO_BACK = [
  ['server/src/server.js', 'Arranca el servidor HTTP, Socket.IO y las tareas periódicas.'],
  ['server/src/app.js', 'Arma la aplicación Express y el orden de los middleware.'],
  ['server/src/cliente.js', 'En producción entrega la web compilada con su política de contenido.'],
  ['server/src/config/env.js', 'Lee y valida las variables de entorno.'],
  ['server/src/config/sesion.js', 'Sesiones guardadas en MySQL.'],
  ['server/src/db/pool.js', 'Conexiones a MySQL y ayudante para transacciones.'],
  ['server/src/middleware/errores.js', 'Errores con código HTTP y mensaje para la persona.'],
  ['server/src/middleware/auth.js', 'Sesión, roles, CSRF, suscripción y teléfono verificado.'],
  ['server/src/middleware/validar.js', 'Validación de datos con zod.'],
  ['server/src/middleware/limites.js', 'Límites de intentos.'],
  ['server/src/middleware/idempotencia.js', 'Evita repetir una operación si la petición llega dos veces.'],
  ['server/src/lib/cripto.js', 'Cifrado, HMAC, códigos aleatorios y comparación segura.'],
  ['server/src/lib/geo.js', 'Distancias y tiempo estimado de llegada.'],
  ['server/src/lib/esquemas.js', 'Esquemas de validación reutilizables.'],
  ['server/src/lib/bus.js', 'Bus interno de eventos.'],
  ['server/src/lib/archivos.js', 'Subida y lectura de archivos privados.'],
  ['server/src/services/estados.js', 'Máquina de estados del pedido y su historial.'],
  ['server/src/services/asignacion.js', 'Asignación atómica del pedido al primer repartidor que acepta.'],
  ['server/src/services/busqueda.js', 'Búsqueda de repartidores por rondas.'],
  ['server/src/services/pins.js', 'Generación y comprobación de los PIN.'],
  ['server/src/services/pedidos.js', 'Crear, cancelar, reasignar, recolectar y entregar un pedido.'],
  ['server/src/services/seguimiento.js', 'Enlace privado del cliente y lo que puede ver.'],
  ['server/src/services/suscripciones.js', 'Periodo de prueba, estado y pagos de las suscripciones.'],
  ['server/src/services/vigilancia.js', 'Alertas por retraso y por pérdida de señal.'],
  ['server/src/services/privacidad.js', 'Anonimización de datos del cliente.'],
  ['server/src/services/incidencias.js', 'Creación y listado de incidencias.'],
  ['server/src/services/parametros.js', 'Parámetros configurables y su validación.'],
  ['server/src/services/auditoria.js', 'Registro de acciones sensibles.'],
  ['server/src/services/sms.js', 'Envío de SMS (solo modo desarrollo por ahora).'],
  ['server/src/routes/auth.js', 'Registro, inicio de sesión, contraseña y verificación del teléfono.'],
  ['server/src/routes/seguimiento.js', 'Rutas públicas del cliente.'],
  ['server/src/routes/negocio.js', 'Rutas del módulo de negocios: pedidos, pagos, incidencias y suscripción.'],
  ['server/src/routes/repartidor.js', 'Rutas del módulo del repartidor: perfil, documentos, ofertas, servicio, ubicación y ganancias.'],
  ['server/src/routes/admin.js', 'Rutas del administrador: usuarios, verificaciones, pedidos, incidencias, parámetros y auditoría.'],
  ['server/src/routes/salud.js', 'Comprobación de que el servidor y la base responden.'],
  ['server/src/realtime/socket.js', 'Socket.IO: salas y avisos.'],
  ['server/src/workers/rondas.js', 'Tareas periódicas.'],
  ['server/src/scripts/crear-admin.js', 'Crea una cuenta de administrador desde la consola.'],
  ['database/migrate.js', 'Aplica las migraciones SQL en orden.'],
  ['database/migrations/001_base.sql', 'Usuarios, parámetros y auditoría.'],
  ['database/migrations/002_esquema_operativo.sql', 'Resto del esquema: negocios, repartidores, pedidos, PIN, suscripciones, incidencias…'],
  ['database/migrations/003_seguridad.sql', 'Anonimización de datos del cliente.'],
  ['database/endurecimiento/inmutables.sql', 'Triggers que protegen la auditoría y el historial.']
]

const vistasHtml = () => GRUPOS.map((g, gi) => {
  const lista = VISTAS.filter((v) => v.grupo === g.id)
  const cuerpo = lista.map((v) => {
    const img = capturaDe(v.n)
    const t = `Vista ${v.n}. ${v.titulo}`
    return `<section class="vista${v.movil ? ' movil' : ''}">${H(4, '', t)}
      <div class="vista-cuerpo"><figure><img src="../capturas/${img}" alt="${esc(v.titulo)}"><figcaption>Dirección: <i>${esc(v.url)}</i>. Archivos: ${v.archivos.map((a) => `<i>${esc(a.replace('client/src/', ''))}</i>`).join(', ')}.</figcaption></figure>
      <div class="vista-texto"><p><b>HTML.</b> ${esc(v.html)}</p><p><b>CSS.</b> ${esc(v.css)}</p><p><b>JavaScript.</b> ${esc(v.js)}</p></div></div></section>`
  }).join('\n')
  return `${H(3, `4.2.${gi + 1}`, g.titulo)}${cuerpo}`
}).join('\n')

const dicHtml = () => dic.map((t) => `
<section class="tabla-bd">${H(4, '', `Tabla ${t.tabla}`)}
<p>${esc(t.descripcion)}</p>
${tabla(['Campo', 'Tipo', 'Nulo', 'Llave', 'Descripción'], t.columnas.map((c) => [`<b>${esc(c.nombre)}</b>`, `<code>${esc(c.tipo)}${c.extra && /GENERATED/i.test(c.extra) ? ' (generada)' : ''}</code>`, c.nulo, esc(c.llave), esc(c.desc)]), 't t-dic')}
${t.indices.length ? `<p class="mini"><b>Índices:</b> ${t.indices.map((i) => `${esc(i.nombre)} (${esc(i.columnas)}${i.unico ? ', único' : ''})`).join('; ')}.</p>` : ''}
${t.checks.length ? `<p class="mini"><b>Restricciones CHECK:</b> ${t.checks.map((k) => `${esc(k.nombre)}: <code>${esc(k.clausula.replace(/_utf8mb4\\?'/g, "'").replace(/\\'/g, "'"))}</code>`).join('; ')}.</p>` : ''}
</section>`).join('\n')

const tablaResultado = (r) => {
  if (!r || !r.filas?.length) return r?.nota ? `<p class="mini">${esc(r.nota)}</p>` : ''
  const cols = Object.keys(r.filas[0])
  return `<p class="mini"><b>Resultado de ejecutarla en la base de desarrollo.</b> ${esc(r.nota ?? '')}</p>${tabla(cols.map(esc), r.filas.map((f) => cols.map((c) => esc(f[c] instanceof Date ? f[c].toISOString().slice(0, 16) : f[c] ?? '—'))), 't t-res')}`
}
const consultasHtml = () => `
${H(3, '6.2.1', 'Descripción de las consultas')}
<p>Se presentan las consultas más importantes del sistema. Están copiadas del código fuente y cada una indica en qué archivo vive. Donde fue posible, también se ejecutó contra la base de desarrollo para mostrar su resultado real.</p>
${tabla(['#', 'Consulta', 'Archivo'], CONSULTAS.map((c, i) => [String(i + 1), esc(c.titulo), `<i>${esc(c.archivo)}</i>`]))}
${CONSULTAS.map((c, i) => `<div class="consulta"><h5>Consulta ${i + 1}. ${esc(c.titulo)}</h5><p>${c.descripcion}</p></div>`).join('\n')}
${H(3, '6.2.2', 'Código de las consultas')}
${CONSULTAS.map((c, i) => `<div class="consulta"><h5>Consulta ${i + 1}. ${esc(c.titulo)}</h5><div class="archivo"><div class="archivo-cab"><b>${esc(c.archivo)}</b><span>SQL</span></div><pre class="codigo">${esc(c.sql)}</pre></div>${tablaResultado(resultados[i])}</div>`).join('\n')}`

// ───────── 5.1.1 funcionalidades ─────────
const DESC_RUTAS = {
  'POST /api/auth/registro': 'Crea la cuenta, su perfil y el periodo de prueba', 'POST /api/auth/login': 'Inicia sesión', 'POST /api/auth/logout': 'Cierra la sesión', 'GET /api/auth/yo': 'Usuario actual, su perfil y su suscripción',
  'POST /api/auth/password': 'Cambia la contraseña y cierra las demás sesiones', 'POST /api/auth/telefono/enviar': 'Envía el código para verificar el teléfono', 'POST /api/auth/telefono/verificar': 'Comprueba el código',
  'GET /api/negocio/perfil': 'Datos del establecimiento', 'PUT /api/negocio/perfil': 'Actualiza los datos y la ubicación', 'GET /api/negocio/resumen': 'Pedidos de las últimas 24 h y pagos pendientes', 'POST /api/negocio/pedidos': 'Publica una entrega',
  'GET /api/negocio/pedidos': 'Lista con filtros y paginación', 'GET /api/negocio/pedidos/:id': 'Detalle con repartidor, historial, pagos e incidencias', 'POST /api/negocio/pedidos/:id/cancelar': 'Cancela (antes de la recolección)',
  'POST /api/negocio/pedidos/:id/reasignar': 'Reasigna si el repartidor no llegó', 'POST /api/negocio/pedidos/:id/relanzar': 'Vuelve a buscar, con tarifa igual o mayor', 'POST /api/negocio/pedidos/:id/recoleccion': 'Confirma la recolección con el PIN',
  'POST /api/negocio/pedidos/:id/reintentar': 'Nuevo intento tras no entregar', 'POST /api/negocio/pedidos/:id/devolucion': 'Confirma que el paquete regresó', 'POST /api/negocio/pedidos/:id/enlace': 'Genera un enlace nuevo y anula el anterior',
  'POST /api/negocio/pedidos/:id/incidencias': 'Reporta un problema', 'GET /api/negocio/incidencias': 'Incidencias de sus pedidos', 'GET /api/negocio/liquidaciones': 'Pagos a repartidores', 'POST /api/negocio/liquidaciones/:id/confirmar': 'Confirma un pago',
  'POST /api/negocio/liquidaciones/:id/disputar': 'Marca un pago en disputa', 'GET /api/negocio/suscripcion': 'Estado de la suscripción y sus pagos',
  'GET /api/repartidor/perfil': 'Perfil, vehículo, documentos y lo que falta', 'PUT /api/repartidor/perfil': 'Actualiza nombre y apellidos', 'PUT /api/repartidor/vehiculo': 'Registra el vehículo', 'POST /api/repartidor/documentos': 'Sube un documento',
  'PATCH /api/repartidor/disponibilidad': 'Activa o desactiva la disponibilidad', 'POST /api/repartidor/ubicacion': 'Envía la ubicación', 'GET /api/repartidor/ofertas': 'Ofertas pendientes', 'POST /api/repartidor/ofertas/:pedidoId/aceptar': 'Acepta (asignación atómica)',
  'POST /api/repartidor/ofertas/:pedidoId/rechazar': 'Rechaza una oferta', 'GET /api/repartidor/servicio': 'Servicio activo con su PIN', 'POST /api/repartidor/servicio/:id/cancelar': 'Libera el pedido antes de recoger',
  'POST /api/repartidor/servicio/:id/entrega': 'Confirma la entrega con el PIN', 'POST /api/repartidor/servicio/:id/no-entregado': 'Reporta que no pudo entregar', 'GET /api/repartidor/historial': 'Servicios anteriores', 'GET /api/repartidor/ganancias': 'Resumen de ganancias',
  'GET /api/repartidor/liquidaciones': 'Pagos por entrega', 'POST /api/repartidor/liquidaciones/:id/reportar-pago': 'Reporta que le pagaron', 'POST /api/repartidor/pedidos/:id/incidencias': 'Reporta un problema', 'GET /api/repartidor/incidencias': 'Sus reportes', 'GET /api/repartidor/suscripcion': 'Estado de la suscripción',
  'GET /api/seguimiento/:token': 'Lo que ve el cliente de su pedido', 'POST /api/seguimiento/:token/incidencias': 'El cliente reporta un problema',
  'GET /api/admin/resumen': 'Indicadores operativos', 'GET /api/admin/usuarios': 'Lista de cuentas', 'GET /api/admin/usuarios/:id': 'Detalle de una cuenta', 'PATCH /api/admin/usuarios/:id/estado': 'Suspende o reactiva',
  'POST /api/admin/usuarios/:id/telefono-verificado': 'Verifica un teléfono por llamada', 'GET /api/admin/verificaciones': 'Repartidores por revisar', 'GET /api/admin/documentos/:id/archivo': 'Entrega un documento (solo admin)', 'PATCH /api/admin/documentos/:id': 'Aprueba o rechaza un documento',
  'PATCH /api/admin/repartidores/:id/verificacion': 'Aprueba o rechaza al repartidor', 'GET /api/admin/pedidos': 'Todos los pedidos', 'GET /api/admin/pedidos/:id': 'Detalle con historial, ofertas y recorrido', 'POST /api/admin/pedidos/:id/cancelar': 'Cancela un pedido',
  'POST /api/admin/pedidos/:id/pins/:tipo/regenerar': 'Renueva un PIN bloqueado o vencido', 'GET /api/admin/incidencias': 'Incidencias', 'PATCH /api/admin/incidencias/:id': 'Atiende o resuelve una incidencia', 'GET /api/admin/suscripciones': 'Suscripciones',
  'POST /api/admin/usuarios/:id/pagos-manuales': 'Registra un pago manual', 'GET /api/admin/parametros': 'Parámetros del sistema', 'PUT /api/admin/parametros/:clave': 'Cambia un parámetro', 'GET /api/admin/auditoria': 'Registro de auditoría'
}
const funcionalidades = () => `
${H(3, '5.1.1', 'Funcionalidades')}
<p>En esta parte se explica cómo funciona cada funcionalidad importante del servidor, con diagramas y pseudocódigo. Al final hay una tabla con todas las rutas de la API.</p>

${H(4, '', 'Arquitectura general')}
<p>El navegador habla con el servidor de dos maneras: con peticiones HTTP normales a la API y por un WebSocket para recibir avisos. Los servicios son los únicos que tocan la base de datos, y cuando algo cambia publican un evento interno que Socket.IO convierte en aviso.</p>
${diagrama('arquitectura', 'Componentes del sistema.')}

${H(4, '', 'Autenticación y sesiones')}
<p>Al iniciar sesión, el servidor busca el correo y compara la contraseña con <i>bcrypt</i>. Si el correo no existe compara contra un hash de relleno, para que tarde lo mismo y no se pueda averiguar qué correos están registrados; además el mensaje de error es el mismo en los dos casos. Si todo es correcto, se crea una sesión nueva (<i>regenerate</i>, para evitar que alguien reutilice un identificador que ya conocía) y se manda al navegador una cookie <i>dr.sid</i> con <i>HttpOnly</i> y <i>SameSite=Lax</i>. La sesión vive en MySQL y expira a las 12 horas sin actividad. Como protección contra CSRF, toda petición que modifica datos debe llevar la cabecera <i>x-dr-csrf</i>, algo que una página ajena no puede enviar.</p>
${diagrama('login', 'Inicio de sesión.')}
<p>En cada petición se vuelve a comprobar que el usuario siga activo en la base de datos, por eso una suspensión surte efecto en el momento. Los intentos están limitados: 10 por cuenta e IP cada 15 minutos y 30 por IP en total para el inicio de sesión, 10 registros por hora y límites separados para pedir y para verificar el código del teléfono.</p>

${H(4, '', 'Roles y permisos')}
<p>Hay tres roles (negocio, repartidor y administrador). Los permisos se resuelven con una cadena de middleware que se arma en cada ruta, y además cada consulta filtra por el dueño del dato. Si un negocio pide un pedido de otro, el servidor responde 404 y no 403, para no revelar que existe.</p>
${tabla(['Middleware', 'Qué comprueba', 'Respuesta si falla'], [
  ['requiereSesion', 'Hay sesión y el usuario está activo.', '401 sin sesión; 403 si está suspendido'],
  ['requiereRol', 'El rol coincide con el del módulo.', '403'],
  ['cargarNegocio / cargarRepartidor', 'Carga el perfil del usuario para usar su id en las consultas.', '403'],
  ['requiereTelefonoVerificado', 'El teléfono ya se verificó.', '403 TELEFONO_NO_VERIFICADO'],
  ['requiereSuscripcion', 'La suscripción está vigente o en días de gracia.', '402 SUSCRIPCION_VENCIDA'],
  ['idempotente', 'Una clave repetida devuelve la respuesta guardada.', '409 si la clave se usó en otra operación'],
  ['validar (zod)', 'Los datos tienen la forma correcta.', '400 con el detalle de cada campo']])}

${H(4, '', 'Ciclo de vida de un pedido')}
<p>Un pedido solo puede cambiar de estado siguiendo las transiciones permitidas. Cualquier otra combinación se rechaza con un 409. Cada cambio se hace con la fila bloqueada y guarda un evento en el historial dentro de la misma transacción.</p>
${diagrama('estados', 'Estados de un pedido y sus transiciones.')}
${tabla(['Transición', 'Quién', 'Condición'], [
  ['(nuevo) → buscando', 'Negocio', 'Teléfono verificado, suscripción vigente y datos válidos.'],
  ['buscando → asignado', 'Repartidor', 'Tiene la oferta, está aprobado y disponible y no tiene otro servicio.'],
  ['buscando → sin_repartidor', 'Sistema', 'Se terminaron las rondas de búsqueda.'],
  ['sin_repartidor → buscando', 'Negocio', 'Relanza, con la misma tarifa o mayor.'],
  ['asignado → buscando', 'Repartidor o negocio', 'El repartidor cancela, o el negocio reasigna tras el tiempo de espera.'],
  ['asignado → en_camino', 'Negocio', 'PIN de recolección correcto.'],
  ['en_camino → entregado', 'Repartidor', 'PIN de entrega correcto.'],
  ['en_camino → no_entregado', 'Repartidor', 'Motivo obligatorio (cliente no responde, dirección incorrecta…).'],
  ['no_entregado → en_camino / devuelto', 'Negocio', 'Reintentar la entrega o confirmar la devolución.'],
  ['buscando, sin_repartidor, asignado → cancelado', 'Negocio o administrador', 'Solo antes de la recolección.']])}

${H(4, '', 'Asignación atómica del pedido')}
<p>Este es el corazón del proyecto. Si dos repartidores aceptan al mismo tiempo, solo uno debe quedarse con el pedido, y eso no puede depender de que el botón se desactive en el navegador. Se usan cuatro defensas juntas: el bloqueo de la fila del pedido con <i>SELECT ... FOR UPDATE</i>, un <i>UPDATE</i> que solo funciona si el pedido sigue en "buscando" con la misma versión, un índice único que impide que un repartidor tenga dos servicios activos y la clave de idempotencia, que hace que un reintento por mala señal devuelva el mismo resultado.</p>
${diagrama('asignacion', 'Dos repartidores aceptan el mismo pedido.')}
${pseudo('aceptarOferta(repartidor, pedidoId)', `iniciar transacción
  pedido  <- SELECT * FROM pedidos WHERE id = pedidoId FOR UPDATE      (bloquea la fila)
  oferta  <- oferta de este repartidor para este pedido
  si no existe la oferta: responder 404 (el pedido no existe para él)

  si pedido.estado <> 'buscando' o oferta <> 'pendiente':
      marcar la oferta como 'perdida'
      responder 409 "Otro repartidor ganó este pedido"

  comprobar que el repartidor esté aprobado y disponible
  UPDATE pedidos SET estado = 'asignado', repartidor_id = ...
      WHERE id = pedidoId AND estado = 'buscando' AND version = pedido.version
  si el índice único de servicio activo falla:
      responder 409 "Ya tienes un servicio activo"

  oferta <- 'aceptada';  las demás ofertas pendientes <- 'perdida'
  generar un PIN de recolección nuevo y renovar la vigencia del PIN de entrega
  registrar el evento "asignado" y la auditoría
confirmar transacción
publicar avisos de tiempo real (al negocio, al cliente y a los repartidores que perdieron)`)}

${H(4, '', 'Búsqueda de repartidores por rondas')}
<p>Al publicar un pedido se abre la ronda 1 con radio de 2 km. Se le ofrece a todos los repartidores elegibles dentro de ese radio, es decir, aprobados, disponibles, con ubicación de hace menos de 5 minutos, con suscripción vigente y sin otro servicio. Si la ronda vence sin que nadie acepte, un proceso que corre cada 5 segundos amplía el radio. Los radios y los segundos de cada ronda están en la tabla de parámetros y el administrador puede cambiarlos.</p>
${diagrama('rondas', 'Rondas de búsqueda.')}
${pseudo('procesarRondasVencidas()  (cada 5 segundos)', `para cada pedido en 'buscando' cuya ronda ya venció:
    bloquear el pedido con SKIP LOCKED (si alguien más lo tiene, se salta)
    si pedido.ronda < total de rondas:
        elegibles <- repartidores dentro del radio de la ronda siguiente
        crear ofertas para los que no la tengan, fijar nuevo vencimiento, avisar
    si no:
        pedido.estado <- 'sin_repartidor'
        retirar las ofertas pendientes`)}

${H(4, '', 'PIN de recolección y de entrega')}
<p>Cada pedido tiene dos PIN distintos de 6 dígitos. El de recolección lo ve solo el repartidor asignado y lo captura el negocio, para entregar el paquete a la persona correcta. El de entrega lo ve solo el cliente en su enlace y lo captura el repartidor al entregar. Se generan con <i>crypto.randomInt</i> (impredecibles), se guardan cifrados con AES-256-GCM, tienen vigencia y como máximo 5 intentos. Si el PIN de recolección se reasigna a otro repartidor, se genera uno nuevo y el anterior deja de servir. Los PIN no se escriben en el historial, en la auditoría ni en ningún registro.</p>
${diagrama('pin', 'Comprobación de un PIN.')}
${pseudo('comprobarPin(pedidoId, tipo, intento)', `fila <- SELECT * FROM pins WHERE pedido_id = pedidoId AND tipo = tipo FOR UPDATE
si no existe, o ya se usó, o está bloqueado, o venció: devolver el motivo
si descifrar(fila.pin_cifrado) = intento (comparación en tiempo constante):
    fila.usado_en <- ahora;  devolver "correcto"
si no:
    fila.intentos <- fila.intentos + 1
    registrar el evento 'pin_incorrecto'
    si fila.intentos >= máximo:
        fila.bloqueado_en <- ahora
        crear una incidencia automática 'pin_bloqueado' y registrar en auditoría
    devolver "incorrecto" con los intentos restantes
(El intento fallido se guarda aunque el llamador responda con error.)`)}

${H(4, '', 'Enlace de seguimiento del cliente')}
<p>El cliente no tiene cuenta. El negocio le comparte un enlace con un token de 32 bytes aleatorios. En la base de datos solo se guarda su HMAC para buscarlo y una copia cifrada para que el negocio pueda volver a copiarlo. El enlace caduca 24 horas después de cerrarse el pedido y el negocio puede anularlo generando uno nuevo. Con un token inexistente o revocado el servidor responde 404 y con uno caducado 410, así no se revela información. La respuesta contiene solo lo necesario: el nombre de pila del repartidor, el final de su placa, la ubicación únicamente mientras el pedido va en camino y es reciente, la hora estimada y el PIN de entrega.</p>

${H(4, '', 'Tiempo real')}
<p>Por el WebSocket viajan solamente avisos, por ejemplo "el pedido 12 cambió". Cuando la pantalla recibe uno, vuelve a pedir los datos a la API REST. Así los permisos se revisan en un único lugar y el socket no puede filtrar información. El socket usa la misma sesión que la API y rechaza conexiones que vengan de otro sitio web.</p>
${diagrama('tiempoReal', 'Aviso en tiempo real al aceptar un pedido.')}
${tabla(['Sala', 'Quién entra', 'Qué recibe'], [
  ['u:&lt;usuario&gt;', 'Toda persona con sesión', 'Ofertas nuevas o retiradas; corte si se suspende la cuenta'],
  ['n:&lt;negocio&gt;', 'El negocio', 'Cambios, ubicación e incidencias de sus pedidos'],
  ['r:&lt;repartidor&gt;', 'El repartidor', 'Cambios de su servicio'],
  ['s:&lt;pedido&gt;', 'El cliente, con su token', 'Cambios y ubicación de su pedido'],
  ['admin', 'Administradores', 'Todos los avisos']])}

${H(4, '', 'Ubicación del repartidor')}
<p>La aplicación del repartidor envía su posición cada 15 segundos o cuando se mueve más de 50 metros. El servidor guarda solo la más reciente (un punto atrasado, por ejemplo tras reconectar, no sobrescribe a uno más nuevo) y, si hay un servicio activo, también el recorrido. Una web no puede enviar la ubicación con el navegador cerrado; por eso se pide mantener la pantalla encendida durante un servicio y el sistema avisa al negocio si la señal se pierde.</p>

${H(4, '', 'Suscripciones')}
<p>Cada cuenta nueva recibe 14 días de prueba. Al terminar el periodo hay 3 días de gracia y después la suscripción pasa a vencida, con lo que el negocio ya no puede publicar y el repartidor deja de recibir ofertas. Por ahora el único medio de pago es el registro manual del administrador, que queda auditado con el comprobante.</p>
${diagrama('suscripcion', 'Estados de una suscripción.')}

${H(4, '', 'Liquidaciones e incidencias')}
<p>Al entregarse un pedido se crea una liquidación pendiente con la tarifa. El repartidor reporta que le pagaron, y el negocio la confirma o la marca en disputa. La plataforma no mueve ese dinero, solo lleva el estado. Las incidencias pueden abrirlas el negocio, el repartidor, el cliente desde su enlace o el propio sistema (por ejemplo cuando un PIN se bloquea o un repartidor no llega). Hay un tope de 5 incidencias abiertas por pedido y tipo de persona, para frenar el abuso, y el administrador las atiende y escribe la resolución.</p>

${H(4, '', 'Tareas periódicas')}
${tabla(['Tarea', 'Cada cuánto', 'Qué hace'], [
  ['Rondas', '5 segundos', 'Amplía el radio de búsqueda o marca el pedido sin repartidor.'],
  ['Vigilancia', '30 segundos', 'Avisa si un repartidor no llega a tiempo o si se pierde su señal con el paquete en camino. Registra cada alerta una sola vez; no reasigna por su cuenta.'],
  ['Limpieza', '10 minutos', 'Borra recorridos de más de 30 días, claves de idempotencia y códigos viejos, marca suscripciones vencidas y anonimiza datos del cliente (90 días tras el cierre).']])}

${H(4, '', 'Idempotencia')}
${pseudo('idempotente(req, res, siguiente)', `clave <- cabecera Idempotency-Key
si no hay clave: continuar normalmente
intentar INSERT (usuario, clave, ruta) en la tabla idempotencia
si ya existía:
    si la ruta es distinta: responder 409
    si aún se está procesando: responder 409 "en proceso"
    si no: devolver la respuesta guardada (cabecera Idempotent-Replay)
continuar con la operación y, al terminar, guardar el código y la respuesta
si la respuesta fue un error 5xx: borrar la clave para permitir reintentar`)}

${H(4, '', 'Seguridad y privacidad')}
${tabla(['Riesgo', 'Qué se hizo'], [
  ['Contraseñas', 'bcrypt con 12 rondas; mínimo de 10 caracteres.'],
  ['Robo de sesión', 'Cookie HttpOnly y SameSite=Lax; regenerar la sesión al entrar; cerrar las demás sesiones al cambiar la contraseña.'],
  ['Datos de otros usuarios', 'Rol más filtro por dueño en cada consulta; lo ajeno responde 404.'],
  ['Inyección SQL', 'Todas las consultas llevan parámetros; las partes dinámicas son números validados o listas fijas.'],
  ['Archivos', 'Se comprueba el contenido real del archivo, máximo 5 MB, nombre aleatorio y carpeta privada; al abrirlos se aíslan con una política de contenido.'],
  ['Datos personales', 'El teléfono y la ubicación del repartidor solo se muestran durante el servicio; los datos del cliente se anonimizan a los 90 días.'],
  ['Manipulación del historial', 'La aplicación solo inserta en la auditoría y el historial; triggers en MySQL impiden modificarlos.'],
  ['Abuso de la API', 'Límites de intentos y cuerpo máximo de 100 KB.'],
  ['Secretos', 'El archivo .env no se sube al repositorio; en producción la aplicación no arranca si faltan las llaves.']])}

${H(4, '', 'Administración y auditoría')}
<p>El administrador no se registra desde la web: se crea con un comando en la terminal. Todas sus acciones importantes (suspender, aprobar documentos, cancelar pedidos, renovar PIN, registrar pagos, cambiar parámetros, ver un documento) quedan en la tabla de auditoría con quién, cuándo, desde qué IP y con qué motivo.</p>

${H(4, '', 'Rutas de la API')}
<p>Estas son todas las rutas del servidor, obtenidas directamente del código. Las que modifican datos exigen la cabecera anti-CSRF. Los detalles de cada una están en las pruebas del proyecto.</p>
${tabla(['Método', 'Ruta', 'Quién', 'Para qué'], rutas.map(([m, r, q]) => [`<b>${m}</b>`, `<code>${esc(r)}</code>`, q, DESC_RUTAS[`${m} ${r}`] ?? '']), 't t-rutas')}
`

// ───────── ensamblado ─────────
const totalLineas = [...CODIGO_CSS, ...CODIGO_JS, ...CODIGO_BACK].reduce((s, [r]) => s + leer(r).split('\n').length, 0)

function cuerpo(paginas) {
  toc.length = 0
  figuras = 0
  const partes = []
  const cuerpoDoc = `
<section class="seccion">${H(1, '3.', 'Descripción del proyecto')}
${H(2, '3.1', 'Contexto del proyecto')}${T.contexto()}
${H(2, '3.2', 'Elección de tecnologías')}${T.tecnologias(version)}
${H(2, '3.3', 'Mapa de sitio del proyecto')}${T.sitioTexto()}
${diagrama('sitio', 'Mapa de sitio: pantallas y cómo se llega a cada una.')}
${tabla(['Dirección', 'Quién entra', 'Qué muestra'], T.rutasSitio.map(([a, b, c]) => [`<code>${esc(a)}</code>`, b, c]))}
</section>

<section class="seccion">${H(1, '4.', 'FrontEnd')}
${H(2, '4.1', 'Código del FrontEnd')}
<p>El cliente es una aplicación de React 19 compilada con Vite, con la rejilla de Bootstrap 5 y CSS propio. En total se muestran ${totalLineas.toLocaleString('es-MX')} líneas de código entre cliente y servidor en este documento.</p>
${H(3, '4.1.1', 'HTML')}${T.htmlTexto()}
${codigo('client/index.html', 'Único archivo HTML del proyecto.')}
${codigo('client/src/paginas/Entrar.jsx', 'JSX del formulario de inicio de sesión.')}
<div class="archivo"><div class="archivo-cab"><b>HTML generado por el navegador para el formulario de /entrar</b><span>copiado del DOM</span></div><pre class="codigo">${esc(formularioHtml)}</pre></div>
${H(3, '4.1.2', 'CSS')}${T.cssTexto()}
${listadoCodigo(CODIGO_CSS)}
${H(3, '4.1.3', 'Bootstrap')}${T.bootstrapTexto(version, usosBootstrap())}
<p>Como ejemplo, estos tres archivos se muestran completos; las clases de Bootstrap se reconocen por los nombres <i>row</i>, <i>row-cols-*</i> y <i>g-*</i>. En <i>main.jsx</i>, que está en la sección 4.1.4, se ve cómo se importa la hoja de la rejilla.</p>
${listadoCodigo(CODIGO_BS)}
${H(3, '4.1.4', 'JavaScript')}${T.jsTexto()}
${listadoCodigo(CODIGO_JS)}
${H(2, '4.2', 'Capturas de pantalla de las vistas')}${T.vistasIntro()}
${vistasHtml()}
</section>

<section class="seccion">${H(1, '5.', 'BackEnd')}
${H(2, '5.1', 'Código del BackEnd')}${T.backendIntro()}
${listadoCodigo(CODIGO_BACK)}
${funcionalidades()}
</section>

<section class="seccion">${H(1, '6.', 'Base de datos')}
${H(2, '6.1', 'Diccionario de datos')}
<p>El esquema tiene 23 tablas (21 del sistema, más la de sesiones y la de control de migraciones), y se leyó directamente de la base de datos en funcionamiento. Las llaves foráneas se indican como FK y apuntan a la tabla y campo que referencian. Las fechas se guardan en UTC. El dinero está en pesos mexicanos con dos decimales.</p>
${diagrama('er', 'Diagrama entidad-relación.')}
${dicHtml()}
${H(2, '6.2', 'Consultas')}
${consultasHtml()}
</section>

<section class="seccion">${H(1, '7.', 'Aportaciones')}${T.aportaciones()}</section>

<section class="seccion">${H(1, '8.', 'Anexos')}${T.anexos(FECHA)}</section>`

  const indice = `<section class="seccion indice"><h1 class="n1 sin">Índice</h1>${toc.map((e) => {
    const lvl = e.nivel === 4 ? (/^Vista/.test(e.t) ? 4 : 5) : e.nivel
    if (lvl === 5) return ''
    return `<div class="toc l${lvl}"><span class="tt">${esc(e.t)}</span><span class="pt"></span><span class="pg">${paginas?.get(e.t) ?? "000"}</span></div>`
  }).join('')}</section>`
  partes.push(portada, indice, cuerpoDoc)
  return { html: partes.join('\n'), toc: [...toc] }
}

const CSS = `
@page { size: Letter; margin: 2.5cm 2.2cm 2.4cm 2.2cm;
  @bottom-center { content: counter(page); font: 10pt Arial, Helvetica, sans-serif; color: #000; } }
@page portada { margin: 2cm 2.2cm; @bottom-center { content: none } }
* { box-sizing: border-box; color: #000; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.4; margin: 0; background: #fff; }
p { margin: 0 0 7pt; text-align: left; }
h1, h2, h3, h4, h5 { font-family: Arial, Helvetica, sans-serif; font-weight: 700; break-after: avoid; }
h1.n1 { font-size: 16pt; margin: 0 0 12pt; }
h2.n2 { font-size: 13pt; margin: 16pt 0 7pt; }
h3.n3 { font-size: 12pt; margin: 13pt 0 6pt; }
h4 { font-size: 11pt; margin: 11pt 0 5pt; }
h5 { font-size: 11pt; font-style: italic; margin: 9pt 0 3pt; }
.seccion { break-before: page; }
.portada { page: portada; text-align: center; break-after: page; }
.p-top { text-align: left; } .p-upq { width: 7.5cm; height: auto; display: block; }
.p-centro { margin-top: 2.2cm; }
.p-logo { margin: 0 0 10pt; } .p-logo svg { width: 100pt; height: 100pt; }
.p-titulo { font-size: 30pt; margin: 6pt 0 4pt; }
.p-lema { font-size: 12pt; margin: 0 0 30pt; text-align: center; }
.p-doc { font-size: 15pt; font-weight: 700; margin: 0 0 6pt; text-align: center; } .p-mat { font-size: 13pt; margin: 0 0 4pt; text-align: center; } .p-car { font-size: 11pt; text-align: center; }
.p-int { margin-top: 30pt; } .p-int p { margin: 2pt 0; font-size: 12pt; text-align: center; } .p-int .p-int-t { font-weight: 700; margin-bottom: 6pt; }
.p-fecha { margin-top: 36pt; font-size: 11pt; text-align: center; }
.indice h1.sin { margin-bottom: 12pt; }
.toc { display: flex; align-items: baseline; gap: 4pt; margin: 1.6pt 0; font-size: 10pt; }
.toc .pt { flex: 1; border-bottom: 1px dotted #000; transform: translateY(-3px); } .toc .pg { min-width: 22pt; text-align: right; }
.toc.l1 { font-weight: 700; margin-top: 8pt; } .toc.l2 { padding-left: 14pt; } .toc.l3 { padding-left: 30pt; } .toc.l4 { padding-left: 46pt; font-size: 9.2pt; }
table.t { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 9.6pt; break-inside: auto; }
.t th { font-weight: 700; text-align: left; padding: 4pt 5pt; border: 1px solid #000; background: #fff; }
.t td { padding: 3.5pt 5pt; border: 1px solid #000; vertical-align: top; }
.t tr { break-inside: avoid; }
.t td, .t th { overflow-wrap: anywhere; }
.t-tec td:first-child { width: 18%; }
.t-dic { font-size: 8.8pt; table-layout: fixed; } .t-dic th:nth-child(1), .t-dic td:nth-child(1) { width: 21%; } .t-dic th:nth-child(2), .t-dic td:nth-child(2) { width: 21%; } .t-dic th:nth-child(3), .t-dic td:nth-child(3) { width: 8%; } .t-dic th:nth-child(4), .t-dic td:nth-child(4) { width: 13%; }
.t-res { font-size: 8.6pt; } .t-rutas { font-size: 8.6pt; }
code { font-family: 'Courier New', Courier, monospace; font-size: 0.95em; }
.archivo { margin: 8pt 0 12pt; }
.archivo-cab { display: flex; justify-content: space-between; font-weight: 700; font-size: 10pt; padding: 0 0 2pt; break-after: avoid; }
.archivo-cab span { font-weight: 400; }
.archivo-desc { font-size: 10pt; margin: 0 0 3pt; break-after: avoid; }
pre.codigo { font-family: 'Courier New', Courier, monospace; font-size: 10pt; line-height: 1.22; white-space: pre-wrap; overflow-wrap: anywhere; background: #fff; border: 1px solid #000; padding: 5pt 6pt; margin: 0; tab-size: 2; }
figure { margin: 0; }
figure img { width: 100%; border: 1px solid #000; display: block; }
figcaption { font-size: 9pt; margin-top: 3pt; }
.vista { margin: 0 0 14pt; } .vista figure, .vista-texto p { break-inside: avoid; }
.vista h4 { margin-top: 6pt; }
.vista-texto p { font-size: 10pt; margin-bottom: 5pt; }
.vista.movil .vista-cuerpo { display: flex; gap: 12pt; align-items: flex-start; }
.vista.movil figure { width: 9cm; flex: none; } .vista.movil .vista-texto { flex: 1; }
.diag { margin: 8pt 0 12pt; text-align: center; break-inside: avoid; } .diag figcaption { text-align: center; font-style: italic; }
.mermaid svg { max-width: 100%; max-height: 17.5cm; width: auto; height: auto; }
.tabla-bd { break-inside: auto; margin-bottom: 8pt; }
.mini { font-size: 9pt; margin: 3pt 0 6pt; overflow-wrap: anywhere; }
.consulta { break-inside: auto; margin-bottom: 8pt; }
ul.lista { margin: 0 0 8pt; padding-left: 16pt; } ul.lista li { margin-bottom: 3pt; }
`

async function generar(paginas) {
  const { html, toc: entradas } = cuerpo(paginas)
  const archivoHtml = path.join(salidaDir, 'documento.html')
  writeFileSync(archivoHtml, `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>Delivery Royale. Documentación final</title><style>${CSS}</style></head><body>${html}</body></html>`)
  const b = await chromium.launch({ channel: 'chrome' })
  const p = await b.newPage()
  await p.goto(pathToFileURL(archivoHtml).href, { waitUntil: 'load' })
  await p.addScriptTag({ path: path.join(raiz, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js') })
  const errores = await p.evaluate(async () => {
    mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: { primaryColor: '#ffffff', primaryTextColor: '#000000', primaryBorderColor: '#000000', lineColor: '#000000', secondaryColor: '#ffffff', tertiaryColor: '#ffffff', noteBkgColor: '#ffffff', noteTextColor: '#000000', textColor: '#000000', mainBkg: '#ffffff', nodeBorder: '#000000', clusterBkg: '#ffffff', edgeLabelBackground: '#ffffff', cScale0: '#c8c8c8', cScaleLabel0: '#000000', cScalePeer0: '#000000', cScale1: '#c8c8c8', cScaleLabel1: '#000000', cScalePeer1: '#000000', cScale2: '#c8c8c8', cScaleLabel2: '#000000', cScalePeer2: '#000000', cScale3: '#c8c8c8', cScaleLabel3: '#000000', cScalePeer3: '#000000', cScale4: '#c8c8c8', cScaleLabel4: '#000000', cScalePeer4: '#000000', cScale5: '#c8c8c8', cScaleLabel5: '#000000', cScalePeer5: '#000000', cScale6: '#c8c8c8', cScaleLabel6: '#000000', cScalePeer6: '#000000', cScale7: '#c8c8c8', cScaleLabel7: '#000000', cScalePeer7: '#000000', cScale8: '#c8c8c8', cScaleLabel8: '#000000', cScalePeer8: '#000000', cScale9: '#c8c8c8', cScaleLabel9: '#000000', cScalePeer9: '#000000', cScale10: '#c8c8c8', cScaleLabel10: '#000000', cScalePeer10: '#000000', cScale11: '#c8c8c8', cScaleLabel11: '#000000', cScalePeer11: '#000000' }, securityLevel: 'loose', fontFamily: 'Segoe UI, Arial, sans-serif', flowchart: { htmlLabels: true, curve: 'basis' }, sequence: { useMaxWidth: true, mirrorActors: false } })
    const fallos = []
    for (const el of [...document.querySelectorAll('.mermaid')]) {
      try { await mermaid.run({ nodes: [el] }) } catch (e) { fallos.push(String(e?.message ?? e).slice(0, 200)) }
    }
    return fallos
  })
  if (errores.length) console.warn('Diagramas con error:', errores)
  await p.waitForLoadState('networkidle')
  await p.evaluate(() => document.fonts.ready)
  rmSync(PDF, { force: true })
  await p.pdf({ path: PDF, preferCSSPageSize: true, printBackground: true })
  await b.close()
  return entradas
}

function paginasDeTitulos(entradas) {
  const texto = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', PDF, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const paginas = texto.split('\f').map((p) => p.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()))
  const mapa = new Map()
  // El primer encabezado del cuerpo es "3. Descripción del proyecto" sin número al final: marca el fin del índice.
  const inicio = paginas.findIndex((p, i) => i > 1 && p.includes('3. Descripción del proyecto'))
  for (const e of entradas) {
    const t = e.t.replace(/\s+/g, ' ')
    const i = paginas.findIndex((p, k) => k >= inicio && p.some((l) => l === t))
    if (i >= 0) mapa.set(e.t, i + 1)
  }
  return { mapa, total: paginas.length - 1 }
}

console.log('Primera pasada (calcula en qué página cae cada título)…')
const e1 = await generar(null)
const { mapa } = paginasDeTitulos(e1)
console.log('Segunda pasada (con el índice paginado)…')
const e2 = await generar(mapa)
const r = paginasDeTitulos(e2)
const sinPagina = e2.filter((e) => /^(Vista|\d)/.test(e.t) && !r.mapa.has(e.t)).map((e) => e.t)
console.log(`PDF listo: ${PDF}`)
console.log(`Páginas: ${r.total}. Títulos en el índice: ${e2.length}. Sin página encontrada: ${sinPagina.length}`)
if (sinPagina.length) console.log(sinPagina.slice(0, 10))
const cambio = e2.some((e) => (mapa.get(e.t) ?? 0) !== (r.mapa.get(e.t) ?? 0))
console.log(cambio ? 'AVISO: la paginación cambió entre pasadas; conviene generar otra vez.' : 'La numeración del índice coincide con el documento.')
