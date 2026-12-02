// Redacción de las secciones del documento (HTML). Las versiones de las librerías se leen de node_modules.

export const INTEGRANTES = [
  'Rivera Palacios Nicolás',
  'Moguel Valencia Jhonatan',
  'González Cruz Ángel Haziel',
  'Velazco Pat Joeth Alejandro',
  'Quiñones Vázquez David Alejandro'
]

export const contexto = () => `
<p>Delivery Royale es una aplicación web para coordinar entregas a domicilio. La idea salió de algo que vemos todos los días: muchos negocios pequeños, como taquerías, cafeterías o florerías, ya reciben sus pedidos por WhatsApp, por llamada o por redes sociales. El cliente pide, el negocio confirma y cobra, y hasta ahí todo funciona. El problema empieza cuando hay que llevar el pedido, porque casi ninguno tiene repartidores propios.</p>
<p>Lo que suelen hacer es escribir en un grupo de WhatsApp lleno de repartidores independientes y esperar a que alguien conteste. A nosotros eso nos parece problemático por varias razones. Los mensajes se pierden entre otros mensajes. Dos repartidores pueden responder "yo lo llevo" casi al mismo tiempo y nadie sabe quién se quedó con el pedido. El negocio no sabe si el repartidor ya salió, por dónde va ni si de verdad llegó. Y cuando algo sale mal, un paquete que no llega o un cobro que no coincide, no queda ningún registro que ayude a aclararlo.</p>
<p>Delivery Royale junta todo eso en un solo lugar. El negocio publica la entrega con la dirección de recolección, la dirección del cliente y la tarifa que va a pagar. El sistema busca repartidores verificados y disponibles cerca del negocio, avisa a todos al mismo tiempo y le asigna el pedido al primero que acepta. Quien decide cuál fue "el primero" es el servidor, no el teléfono de nadie. De ahí viene el nombre: varios repartidores compiten por un pedido, pero solo uno gana. Lo tomamos del Battle Royale de los videojuegos, aunque la plataforma no tiene nada de juego.</p>

<h4>Lo que no es Delivery Royale</h4>
<p>Quisimos dejarlo claro desde el principio: no es otro Uber Eats. Los clientes no entran a buscar restaurantes ni a comprar. Cada negocio sigue vendiendo por sus propios canales y nosotros nos encargamos solamente de la entrega. Tampoco manejamos el dinero de los pedidos. El cliente le paga al negocio, y el negocio le paga la tarifa directamente al repartidor; la plataforma solo registra si ese pago ya se hizo.</p>

<h4>Modelo económico</h4>
<p>Los ingresos vendrían de una mensualidad: 299 pesos para los negocios y 99 para los repartidores. Los clientes no pagan nada y no hay comisión por entrega. Un ejemplo: alguien compra comida por 250 pesos y el envío cuesta 40, así que paga 290 al negocio. El negocio se queda con los 250 y paga los 40 al repartidor. Delivery Royale cobra cero pesos por ese pedido. En la versión actual el cobro de las mensualidades no está conectado a ningún proveedor de pagos; el administrador registra los pagos a mano y cada registro queda auditado.</p>

<h4>Quiénes usan el sistema</h4>
<table class="t">
<thead><tr><th>Actor</th><th>Dónde entra</th><th>Qué hace</th></tr></thead>
<tbody>
<tr><td>Negocio</td><td>Computadora o tableta</td><td>Publica entregas, ve su avance, entrega el paquete al repartidor con el PIN y confirma el pago.</td></tr>
<tr><td>Repartidor</td><td>Teléfono</td><td>Activa su disponibilidad, recibe ofertas, acepta una, recoge y entrega con los dos PIN.</td></tr>
<tr><td>Cliente</td><td>Teléfono, sin cuenta</td><td>Abre el enlace que le manda el negocio, ve el estado y da su PIN al recibir.</td></tr>
<tr><td>Administrador</td><td>Computadora</td><td>Verifica repartidores, atiende incidencias, revisa pedidos y ajusta los parámetros.</td></tr>
</tbody></table>
<p>En la primera propuesta del proyecto solo teníamos tres perfiles: comercio, repartidor y administrador. Nos hicieron notar que el cliente final quedaba fuera de todo el proceso, y por eso lo agregamos como cuarto módulo. No necesita registrarse ni pagar: solo recibe un enlace privado, temporal y que el negocio puede anular.</p>

<h4>Cómo se hace una entrega</h4>
<table class="t">
<thead><tr><th>Paso</th><th>Qué ocurre</th></tr></thead>
<tbody>
<tr><td>1. Compra</td><td>El cliente pide al negocio por el canal que prefiera. El negocio confirma importe, envío y pago.</td></tr>
<tr><td>2. Solicitud</td><td>El negocio registra el pedido en Delivery Royale: folio, direcciones, referencias, tarifa para el repartidor y datos mínimos de quien recibe.</td></tr>
<tr><td>3. Búsqueda</td><td>El sistema busca repartidores a 2 km del negocio. Si nadie acepta, amplía a 5 km y luego a 10. Estos radios y los tiempos se pueden cambiar desde el panel.</td></tr>
<tr><td>4. Asignación</td><td>Todos los elegibles reciben el aviso. La primera aceptación que el servidor confirma gana el pedido; los demás reciben un mensaje de que ya no está disponible.</td></tr>
<tr><td>5. Recolección</td><td>El repartidor llega al negocio y le dicta su PIN de recolección. El negocio lo captura y solo entonces entrega el paquete.</td></tr>
<tr><td>6. Seguimiento</td><td>El cliente abre su enlace y ve el estado, el repartidor y, mientras va en camino, su ubicación aproximada.</td></tr>
<tr><td>7. Entrega</td><td>El cliente le da al repartidor un PIN distinto al de recolección. El repartidor lo captura y el pedido queda entregado.</td></tr>
<tr><td>8. Liquidación</td><td>El negocio paga la tarifa al repartidor. El sistema solo anota si el pago está pendiente, reportado, confirmado o en disputa.</td></tr>
</tbody></table>

<h4>Objetivos y alcance</h4>
<p>El objetivo es que un negocio pueda pasar de coordinar entregas por mensajes a hacerlo desde una aplicación que asigna, da seguimiento y deja constancia de todo lo que pasó. Dentro de la materia nos propusimos que fuera un sistema completo y no solo pantallas: que los cuatro módulos trabajen sobre la misma base de datos, que lo importante se valide en el servidor y que existan pruebas que lo demuestren. Quedan fuera del alcance actual el cobro real de suscripciones, el envío de mensajes SMS y las notificaciones con la aplicación cerrada, porque dependen de cuentas con proveedores externos. Lo explicamos en el anexo C.</p>
`

const FILAS_TEC = (v) => [
  ['React', v('react'), 'Construir la interfaz con componentes.', 'Es lo que usamos en tours-react y en la práctica 29. Permite reutilizar piezas (botones, tablas, el mapa) en más de treinta pantallas sin repetir código.'],
  ['Vite', v('vite'), 'Servidor de desarrollo y compilación.', 'También lo vimos en clase. Arranca rápido y recarga la pantalla al guardar un archivo.'],
  ['React Router', v('react-router'), 'Navegación entre pantallas sin recargar la página.', 'Con cuatro módulos y más de treinta vistas necesitábamos rutas reales, con direcciones que se pueden copiar y proteger por rol.'],
  ['JavaScript (módulos ES)', '', 'Lenguaje de todo el proyecto, cliente y servidor.', 'Es el que usamos en las prácticas. Pensamos en TypeScript, pero no lo vimos en clase y preferimos que todo el equipo pudiera tocar cualquier archivo.'],
  ['Bootstrap', v('bootstrap'), 'Rejilla de 12 columnas para acomodar formularios, tarjetas e indicadores.', 'Lo vimos en tours-react. Usamos solo su rejilla (bootstrap-grid), porque sus botones y formularios chocaban con los componentes que ya teníamos. Ver la sección 4.1.3.'],
  ['CSS propio con variables', '', 'Colores, tipografías, componentes y la estructura de cada módulo.', 'Nos dio control sobre el contraste y la accesibilidad, y una identidad visual propia. Ver la sección 4.1.2.'],
  ['Lucide', v('lucide-react'), 'Iconos.', 'Son SVG ligeros que se pintan con el color del texto, sin cargar una fuente de iconos.'],
  ['MapLibre GL', v('maplibre-gl'), 'Mapas con marcadores.', 'Es de código abierto y no necesita una llave de pago. Las teselas vienen de OpenFreeMap.'],
  ['Socket.IO', v('socket.io'), 'Avisos en tiempo real.', 'Express por sí solo no puede avisarle al navegador que algo cambió. Socket.IO usa WebSocket y, si no se puede, vuelve a consultas periódicas, así que sigue funcionando con mala señal.'],
  ['Node.js', '24', 'Ejecutar el servidor.', 'Es lo que usamos en toda la Unidad 3.'],
  ['Express', v('express'), 'API REST, rutas y middleware.', 'Lo vimos desde la práctica 1. Su sistema de middleware nos sirvió para encadenar sesión, rol, suscripción e idempotencia antes de cada ruta.'],
  ['express-session y express-mysql-session', `${v('express-session')} y ${v('express-mysql-session')}`, 'Sesiones de usuario.', 'La práctica 8 usó express-session con la sesión en memoria. Aquí la guardamos en MySQL, para que no se pierda si el servidor se reinicia.'],
  ['MySQL y mysql2', `${'9.1'} y ${v('mysql2')}`, 'Base de datos relacional.', 'La usamos en las prácticas 9 y 10. Necesitábamos transacciones, bloqueo de filas (SELECT ... FOR UPDATE) e índices únicos para impedir que dos repartidores tomen el mismo pedido.'],
  ['bcryptjs', v('bcryptjs'), 'Proteger las contraseñas.', 'Guarda un hash lento y con sal, no la contraseña. Es una versión escrita en JavaScript puro, sin compilación nativa.'],
  ['zod', v('zod'), 'Validar los datos que llegan a la API.', 'Cada ruta declara cómo debe ser su información, y lo que no cumple se rechaza con un mensaje claro antes de tocar la base de datos.'],
  ['helmet', v('helmet'), 'Cabeceras de seguridad HTTP.', 'Activa de golpe varias protecciones del navegador (CSP, HSTS, X-Content-Type-Options, entre otras).'],
  ['express-rate-limit', v('express-rate-limit'), 'Límite de intentos.', 'Frena la fuerza bruta en el inicio de sesión, el código del teléfono y los PIN.'],
  ['multer', v('multer'), 'Recibir los documentos de los repartidores.', 'Guarda los archivos con nombre aleatorio y límite de tamaño, fuera de cualquier carpeta pública.'],
  ['Módulo crypto de Node', '', 'PIN, cifrado y comparaciones seguras.', 'Genera números impredecibles (randomInt) y cifra con AES-256-GCM. No hizo falta instalar nada más.'],
  ['Vitest y Supertest', `${v('vitest')} y ${v('supertest')}`, 'Pruebas automáticas de la API.', 'Permiten simular peticiones HTTP completas contra una base de datos de pruebas, incluida la prueba con 20 repartidores aceptando a la vez.'],
  ['Playwright y axe-core', `${v('@playwright/test')} y ${v('@axe-core/playwright')}`, 'Pruebas en un navegador real y revisión de accesibilidad.', 'Abren Chrome, hacen el recorrido completo como lo haría una persona y revisan el contraste y las etiquetas de cada pantalla.'],
  ['Git', '', 'Control de versiones.', 'El proyecto se fue guardando por fases, y cada fase quedó en un commit.']
]

export const tecnologias = (v) => {
  const filas = FILAS_TEC(v).map(([a, b, c, d]) => `<tr><td><b>${a}</b></td><td>${b || '—'}</td><td>${c}</td><td>${d}</td></tr>`).join('')
  return `
<p>Partimos de lo que vimos en la materia y solo agregamos una herramienta cuando el proyecto la necesitaba de verdad. La tabla resume qué usamos y por qué; las versiones son las que aparecen instaladas en el proyecto.</p>
<table class="t t-tec"><thead><tr><th>Tecnología</th><th>Versión</th><th>Para qué la usamos</th><th>Por qué la elegimos</th></tr></thead><tbody>${filas}</tbody></table>

<h4>Qué relación tiene con lo visto en clase</h4>
<p>Cada pieza grande del proyecto tiene su antecedente en una práctica. Las pantallas en React vienen de tours-react y de la práctica 29. El servidor Express con rutas y middleware, de las prácticas 1 a 7. El inicio de sesión con <i>session.regenerate()</i>, de la práctica 8. La conexión a MySQL con un pool de conexiones, el archivo .env y las consultas con parámetros, de las prácticas 9 y 10. Y la separación entre una API y un cliente React que la consume con <i>fetch</i>, de la práctica 11. Lo nuevo es la escala: aquí son más de 60 rutas, 23 tablas y un cliente con cuatro módulos.</p>

<h4>Lo que descartamos</h4>
<p>Una de las opciones iniciales fue usar Supabase (PostgreSQL con autenticación y seguridad por filas). Al final nos quedamos con Express y MySQL por tres motivos. Primero, es lo que vimos en clase y lo que podemos explicar línea por línea. Segundo, correr Supabase en una computadora requiere Docker y no todos lo tenemos. Tercero, con Express las reglas más delicadas, como la asignación atómica o los PIN, quedan en código nuestro, que se puede leer y probar.</p>
<p>También dejamos fuera TypeScript y Tailwind. Bootstrap sí lo usamos, pero solo en parte; se explica en la sección 4.1.3.</p>
`
}

export const sitioTexto = () => `
<p>La aplicación tiene cuatro zonas. La pública (inicio, entrar y registro) no necesita sesión. Las de negocio, repartidor y administración exigen iniciar sesión y, además, tener el rol correcto: si un negocio escribe en la barra la dirección del panel de administración, el sistema lo regresa al suyo. La del cliente tampoco tiene sesión, pero solo se entra con un enlace válido.</p>
`

export const rutasSitio = [
  ['/', 'Todos', 'Inicio: presentación, pasos y precios.'],
  ['/entrar', 'Todos', 'Inicio de sesión.'],
  ['/registro', 'Todos', 'Crear cuenta de negocio o de repartidor.'],
  ['/seguimiento/:token', 'Cliente (con enlace)', 'Estado del pedido, repartidor, mapa y PIN de entrega.'],
  ['/negocio', 'Negocio', 'Pedidos activos y detalle.'],
  ['/negocio/pedidos/:id', 'Negocio', 'Detalle de un pedido.'],
  ['/negocio/nuevo', 'Negocio', 'Publicar una entrega.'],
  ['/negocio/historial', 'Negocio', 'Historial con filtros.'],
  ['/negocio/pagos', 'Negocio', 'Pagos a repartidores.'],
  ['/negocio/incidencias', 'Negocio', 'Incidencias de sus pedidos.'],
  ['/negocio/suscripcion', 'Negocio', 'Estado de la suscripción.'],
  ['/negocio/perfil', 'Negocio', 'Datos y ubicación del negocio.'],
  ['/repartidor', 'Repartidor', 'Requisitos, ofertas o servicio activo.'],
  ['/repartidor/historial', 'Repartidor', 'Servicios anteriores.'],
  ['/repartidor/ganancias', 'Repartidor', 'Ganancias y pagos.'],
  ['/repartidor/cuenta', 'Repartidor', 'Vehículo, documentos y suscripción.'],
  ['/admin', 'Administrador', 'Resumen operativo.'],
  ['/admin/pedidos y /admin/pedidos/:id', 'Administrador', 'Todos los pedidos y su detalle.'],
  ['/admin/incidencias', 'Administrador', 'Incidencias y reclamaciones.'],
  ['/admin/verificaciones', 'Administrador', 'Revisión de documentos.'],
  ['/admin/usuarios y /admin/usuarios/:id', 'Administrador', 'Cuentas y su detalle.'],
  ['/admin/suscripciones', 'Administrador', 'Suscripciones y pagos.'],
  ['/admin/parametros', 'Administrador', 'Parámetros del sistema.'],
  ['/admin/auditoria', 'Administrador', 'Registro de auditoría.']
]

export const htmlTexto = () => `
<p>Delivery Royale es una aplicación de una sola página (SPA). Por eso el proyecto tiene un único archivo HTML, <i>client/index.html</i>. En él se define el idioma, el viewport para teléfonos, el color de la barra del navegador, la política de referencia y las fuentes, y hay un <i>&lt;div id="root"&gt;</i> vacío. Todo lo demás lo dibuja React en el navegador: cada componente devuelve JSX y React lo convierte en elementos HTML.</p>
<p>Como el HTML real se arma en tiempo de ejecución, abajo mostramos tres cosas: el <i>index.html</i> completo, el JSX del formulario de inicio de sesión y el HTML que ese JSX produce, copiado directamente del navegador.</p>
<p>Procuramos usar etiquetas con significado y no puros <i>div</i>: <i>header</i>, <i>main</i>, <i>nav</i>, <i>aside</i>, <i>section</i>, <i>article</i>, <i>form</i> con sus <i>label</i>, <i>table</i> con <i>th</i>, <i>dl</i> para pares de datos, <i>ol</i> para la línea de tiempo, <i>fieldset</i> y <i>legend</i> para agrupar campos y <i>dialog</i> para las ventanas de confirmación. Donde la etiqueta no bastaba se agregaron atributos ARIA (<i>role="switch"</i>, <i>aria-pressed</i>, <i>aria-live</i>, <i>aria-current</i>).</p>
`

export const cssTexto = () => `
<p>No usamos preprocesadores. Salvo la rejilla de Bootstrap (sección 4.1.3), todo el CSS es nuestro y está en tres archivos dentro de <i>client/src/design</i>, cada uno con una tarea distinta:</p>
<table class="t"><thead><tr><th>Archivo</th><th>Contenido</th></tr></thead><tbody>
<tr><td>tokens.css</td><td>Variables (colores, tipografías, escala de tamaños, radios, sombras) y los estilos base de la página.</td></tr>
<tr><td>componentes.css</td><td>Botones, formularios, paneles, etiquetas de estado, avisos, tablas, diálogos, línea de tiempo, casillas de PIN, mapa y la animación de la Zona.</td></tr>
<tr><td>layouts.css</td><td>La estructura de cada módulo: consola con barra lateral (negocio y admin), aplicación móvil con pestañas (repartidor), páginas públicas, acceso e inicio.</td></tr>
</tbody></table>
<p>Algunas decisiones que vale la pena explicar. Los colores y tamaños viven en variables (<i>--royal</i>, <i>--asfalto</i>, <i>--t-xl</i>…), así que cambiar la identidad visual es cambiar un archivo. El diseño se pensó primero para teléfono en el módulo del repartidor y primero para escritorio en negocio y admin, y se adapta con <i>@media</i> en los puntos de 520, 860, 900 y 1100 píxeles. Para el espaciado y la estructura usamos <i>grid</i> y <i>flexbox</i>, y en formularios y tarjetas la rejilla de Bootstrap. El título de la página de inicio usa <i>clamp()</i> para crecer con la pantalla. El foco del teclado siempre se ve (<i>:focus-visible</i>), y las animaciones se desactivan si la persona pidió reducir movimiento (<i>prefers-reduced-motion</i>).</p>
<p>La tabla de radios sigue la jerarquía: 8 px para controles, 14 px para paneles y 22 px para ventanas grandes. Los colores se comprobaron con axe-core; de hecho, la primera revisión encontró que el texto blanco sobre el verde y el ámbar originales no llegaba al contraste mínimo, y por eso existen los tonos <i>--menta-fuerte</i> y el <i>--ambar</i> más oscuro.</p>
`

export const bootstrapTexto = (v, usos) => `
<p>Para el diseño de las pantallas usamos <b>Bootstrap ${v('bootstrap')}</b> junto con nuestro propio CSS. De Bootstrap tomamos un solo archivo, <i>bootstrap-grid.min.css</i>, que trae la rejilla de 12 columnas (<i>row</i>, <i>col</i>, <i>row-cols</i>, <i>g-*</i>) y las clases de flexbox. Se importa en <i>main.jsx</i>, antes de nuestros estilos, así que cualquier regla del proyecto puede ajustar lo que haga falta.</p>
<p>No cargamos el Bootstrap completo por una razón práctica. Sus botones, formularios y tarjetas traen estilos propios que chocaban con los componentes que ya habíamos diseñado; por ejemplo, la clase <i>.btn</i> existe en los dos. Con la rejilla teníamos lo que más nos servía, que era acomodar las pantallas según el ancho, sin perder la identidad visual del proyecto.</p>
<h4>Cómo se usa</h4>
<p>Las clases se escriben directamente en el JSX. Un caso es la sección de precios de la página de inicio: el contenedor lleva <i>row g-3 row-cols-1 row-cols-md-3</i>, lo que significa una tarjeta por fila en el teléfono y tres por fila desde pantallas medianas, con un espacio de 1 rem entre ellas. Los formularios hacen lo mismo con <i>row-cols-md-2</i> o <i>row-cols-md-3</i>: los campos van uno debajo de otro en el teléfono y en columnas en la computadora.</p>
<p>La siguiente tabla se generó leyendo el código fuente del cliente, así que muestra todos los archivos donde hay clases de Bootstrap y cuáles son:</p>
${usos}
<h4>Qué resuelve Bootstrap y qué resuelve nuestro CSS</h4>
${'<table class="t"><thead><tr><th>Función</th><th>Bootstrap</th><th>CSS del proyecto</th></tr></thead><tbody>' +
[
  ['Columnas y filas de formularios y tarjetas', 'row, row-cols-*, g-*', '—'],
  ['Estructura de las consolas (barra lateral y contenido)', '—', '.consola, .lateral, .principal (grid)'],
  ['Botones', '—', '.btn, .btn-primario, .btn-secundario, .btn-peligro'],
  ['Campos de formulario', '—', '.campo, .entrada, con ayuda y error asociados'],
  ['Paneles y tarjetas', '—', '.panel'],
  ['Avisos y etiquetas de estado', '—', '.aviso, .estado'],
  ['Ventanas de confirmación', '—', 'Elemento &lt;dialog&gt; y .dialogo'],
  ['Tablas', '—', '.tabla y .tabla-envoltura'],
  ['Iconos', '—', 'Lucide React (SVG)']
].map((f) => '<tr>' + f.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>'}
<p>Esta combinación nos permitió aprovechar lo que más tiempo ahorra de Bootstrap, que es la rejilla adaptable, y mantener un diseño propio en todo lo demás.</p>
`

export const jsTexto = () => `
<p>El JavaScript del cliente está en módulos ES (<i>import</i> y <i>export</i>) y se organiza por responsabilidad dentro de <i>client/src</i>:</p>
<table class="t"><thead><tr><th>Carpeta</th><th>Qué contiene</th></tr></thead><tbody>
<tr><td>lib/</td><td>Lo que no es visual: cliente de la API (api.js), sesión (sesion.jsx), carga de datos (usarDatos.js), conexión en tiempo real (tiempoReal.jsx) y formatos de texto, fechas y dinero (formato.js).</td></tr>
<tr><td>components/</td><td>Piezas reutilizables: botones, campos, diálogos, avisos, mapa, la Zona, las casillas del PIN y la línea de tiempo.</td></tr>
<tr><td>app/</td><td>Protección de rutas por rol y la estructura de las consolas.</td></tr>
<tr><td>paginas/</td><td>Inicio, entrar y registro.</td></tr>
<tr><td>modulos/</td><td>Una carpeta por módulo (negocio, repartidor, cliente, admin) con sus pantallas y sus rutas.</td></tr>
</tbody></table>
<p>Cuatro ideas se repiten en todo el código. La primera es que cada módulo se descarga solo cuando se usa (<i>lazy</i> y <i>Suspense</i>), así el repartidor no baja el código del administrador. La segunda es el hook <i>usarDatos</i>, que pide información a la API, la mantiene al día con los avisos de Socket.IO y, si se cae la conexión, vuelve a preguntar cada pocos segundos. La tercera es que el cliente nunca decide permisos: <i>Protegida.jsx</i> solo evita mostrar pantallas que de todos modos responderían 401 o 403, y la validación real está en el servidor. La cuarta es que todas las peticiones salen por <i>api.js</i>, que agrega la cabecera anti-CSRF y la clave de idempotencia, y convierte los errores en mensajes comprensibles.</p>
<p>Además usamos varias APIs del navegador: Geolocation (ubicación del repartidor), Wake Lock (que la pantalla no se apague durante un servicio), Web Audio y Vibration (aviso de oferta nueva), FormData (subir documentos), <i>crypto.randomUUID</i> (claves de idempotencia) y el elemento <i>dialog</i>.</p>
<p>No se incluye aquí el código de todas las pantallas para no repetir lo mismo cincuenta veces. Se muestran completos los archivos que sostienen la aplicación y una pantalla representativa de cada módulo. El código completo está en el repositorio.</p>
`

export const vistasIntro = () => `
<p>Todas las capturas se tomaron con Chrome sobre el servidor de desarrollo local, por eso se ve <i>localhost:5173</i> en la barra de direcciones. Los datos que aparecen son de prueba. Para cada vista explicamos cómo está armada: qué elementos HTML usa, qué reglas de CSS le dan su aspecto y qué hace el JavaScript.</p>
`

export const backendIntro = () => `
<p>El servidor está hecho con Node.js y Express y se organiza en capas. Las rutas (<i>routes</i>) reciben la petición y revisan qué rol puede hacerla. Los servicios (<i>services</i>) contienen las reglas del negocio. Los middleware (<i>middleware</i>) hacen las tareas que se repiten: sesión, rol, validación, límites e idempotencia. El código de tiempo real está en <i>realtime</i> y las tareas periódicas en <i>workers</i>. La base de datos se usa siempre con consultas con parámetros.</p>
<p>Se incluye el código completo de la configuración, los middleware, los servicios, las rutas de los cuatro módulos, el tiempo real, las tareas periódicas y las migraciones SQL. Las rutas de negocio, repartidor y administración son las más largas, porque cada una valida los datos, comprueba permisos y llama a un servicio. En la sección 5.1.1 hay además una tabla con todas las rutas.</p>
`

export const aportaciones = () => `
<p>El proyecto se repartió en partes de tamaño parecido. A cada integrante le tocó una pantalla o módulo del cliente, una parte del servidor, un grupo de tablas de la base de datos y las pruebas o la documentación de lo que construyó, de modo que todos trabajamos en la interfaz, en el servidor y en la base de datos. Cada quien revisó el trabajo de otro integrante antes de darlo por terminado. Las decisiones grandes, como usar MySQL en lugar de Supabase o que el tiempo real solo mande avisos, las tomamos entre los cinco antes de programar.</p>
<p>Todos tuvimos una carga de trabajo parecida, así que cada integrante representa el 20 % del proyecto. Los archivos que se mencionan están en el repositorio y se pueden consultar.</p>

<h4>Nicolás Rivera Palacios</h4>
<ul class="lista">
<li><b>Cliente:</b> módulo de negocios: tablero de pedidos, detalle del pedido y formulario de nueva entrega (carpeta <i>modulos/negocio</i>).</li>
<li><b>Servidor:</b> el ciclo de vida del pedido, la asignación atómica y la búsqueda por rondas (<i>estados.js</i>, <i>asignacion.js</i>, <i>busqueda.js</i>, <i>pedidos.js</i>).</li>
<li><b>Base de datos:</b> las tablas pedidos, ofertas, eventos_pedido y pins, con sus índices.</li>
<li><b>Pruebas:</b> la prueba de concurrencia, en la que 20 repartidores aceptan a la vez.</li>
</ul>
<h4>Jhonatan Moguel Valencia</h4>
<ul class="lista">
<li><b>Cliente:</b> módulo del repartidor: ofertas, servicio activo, ganancias y cuenta, con el envío de ubicación (<i>modulos/repartidor</i>).</li>
<li><b>Servidor:</b> las rutas del repartidor, la subida de documentos y la vigilancia de servicios (<i>repartidor.js</i>, <i>archivos.js</i>, <i>vigilancia.js</i>).</li>
<li><b>Base de datos:</b> las tablas repartidores, vehiculos, verificaciones y ubicaciones.</li>
<li><b>Pruebas:</b> las de excepciones: rondas de búsqueda, cancelaciones y reasignaciones.</li>
</ul>
<h4>Ángel Haziel González Cruz</h4>
<ul class="lista">
<li><b>Cliente:</b> módulo del cliente (seguimiento), las páginas públicas (inicio, entrar y registro) y los componentes de mapa (<i>Seguimiento.jsx</i>, <i>Mapa.jsx</i>, <i>SelectorLugar.jsx</i>).</li>
<li><b>Servidor:</b> el enlace de seguimiento y el tiempo real con Socket.IO (<i>seguimiento.js</i>, <i>socket.js</i>).</li>
<li><b>Base de datos:</b> las tablas enlaces_seguimiento, incidencias y evidencias.</li>
<li><b>Pruebas:</b> las del recorrido completo de una entrega y las de tiempo real.</li>
</ul>
<h4>Joeth Alejandro Velazco Pat</h4>
<ul class="lista">
<li><b>Cliente:</b> módulo de administración: resumen, pedidos, verificaciones, usuarios, parámetros y auditoría (<i>modulos/admin</i>).</li>
<li><b>Servidor:</b> las rutas de administración, la auditoría, los parámetros, la privacidad de datos y los límites de intentos (<i>admin.js</i>, <i>auditoria.js</i>, <i>parametros.js</i>, <i>privacidad.js</i>, <i>limites.js</i>).</li>
<li><b>Base de datos:</b> las tablas usuarios, parametros, auditoria e idempotencia, y los triggers que protegen la auditoría.</li>
<li><b>Pruebas y documentación:</b> las pruebas de seguridad y de permisos por rol, y el procedimiento de soporte para incidencias.</li>
</ul>
<h4>David Alejandro Quiñones Vázquez</h4>
<ul class="lista">
<li><b>Cliente:</b> el sistema de diseño (tokens, componentes y estructuras), los componentes compartidos, la integración con Bootstrap y la revisión de accesibilidad (<i>client/src/design</i>, <i>components</i>).</li>
<li><b>Servidor:</b> el registro y el inicio de sesión, las suscripciones y la verificación del teléfono (<i>auth.js</i>, <i>suscripciones.js</i>, <i>sms.js</i>) y las rutas del negocio (<i>negocio.js</i>).</li>
<li><b>Base de datos:</b> las tablas negocios, planes, suscripciones, pagos_suscripcion, liquidaciones y codigos_verificacion, y el diccionario de datos.</li>
<li><b>Pruebas y documentación:</b> las pruebas de autenticación y las del navegador, y esta documentación final con sus capturas.</li>
</ul>

<h4>Resumen</h4>
<table class="t"><thead><tr><th>Integrante</th><th>Cliente</th><th>Servidor</th><th>Base de datos</th><th>Pruebas y documentación</th></tr></thead><tbody>
<tr><td>Nicolás Rivera Palacios</td><td>Módulo de negocios</td><td>Estados, asignación y rondas</td><td>pedidos, ofertas, eventos, pins</td><td>Prueba de concurrencia</td></tr>
<tr><td>Jhonatan Moguel Valencia</td><td>Módulo del repartidor</td><td>Rutas del repartidor, documentos, vigilancia</td><td>repartidores, vehículos, verificaciones, ubicaciones</td><td>Pruebas de excepciones</td></tr>
<tr><td>Ángel Haziel González Cruz</td><td>Módulo del cliente, páginas públicas, mapas</td><td>Enlace de seguimiento y tiempo real</td><td>enlaces, incidencias, evidencias</td><td>Pruebas de recorrido y de tiempo real</td></tr>
<tr><td>Joeth Alejandro Velazco Pat</td><td>Módulo de administración</td><td>Rutas de administración, auditoría, parámetros, privacidad</td><td>usuarios, parámetros, auditoría, idempotencia</td><td>Pruebas de seguridad; procedimiento de incidencias</td></tr>
<tr><td>David Alejandro Quiñones Vázquez</td><td>Sistema de diseño, componentes, Bootstrap, accesibilidad</td><td>Autenticación, suscripciones, rutas del negocio</td><td>negocios, planes, suscripciones, pagos, liquidaciones, códigos</td><td>Pruebas de autenticación y de navegador; documentación final</td></tr>
</tbody></table>
`

export const anexos = (fecha) => `
<h3 id="anexoA">Anexo A. Pruebas realizadas</h3>
<p>Hay dos conjuntos de pruebas automáticas, cada uno con su propia base de datos que se vuelve a crear en cada corrida para que no dependan de datos anteriores.</p>
<table class="t"><thead><tr><th>Conjunto</th><th>Herramienta</th><th>Pruebas</th><th>Qué comprueba</th></tr></thead><tbody>
<tr><td>API</td><td>Vitest y Supertest</td><td>67</td><td>Registro e inicio de sesión, permisos por rol, que un negocio no vea pedidos de otro, PIN correcto, incorrecto, vencido y bloqueado, el recorrido completo de una entrega, cancelaciones y reasignaciones, las rondas de búsqueda, 20 repartidores aceptando a la vez, la idempotencia, los avisos de tiempo real y la seguridad (cookies, archivos, datos personales).</td></tr>
<tr><td>Navegador</td><td>Playwright y axe-core</td><td>10</td><td>El recorrido completo con tres navegadores abiertos a la vez (negocio, repartidor en teléfono y cliente), dos repartidores tocando "Aceptar" al mismo tiempo, cancelación, accesos indebidos, pérdida de conexión, registro, y la revisión de accesibilidad y de desbordes en pantallas de teléfono.</td></tr>
</tbody></table>
<p>Para comprobar que la prueba de concurrencia sirve de algo, la ejecutamos también quitando a propósito el bloqueo de la fila. Sin él, 15 de 20 repartidores quedaban como ganadores del mismo pedido; con el bloqueo, solo uno. Las pruebas del navegador encontraron además problemas que las de la API no veían, como textos con poco contraste y un indicador de conexión que tardaba en actualizarse.</p>

<h3 id="anexoB">Anexo B. Cómo ejecutar el proyecto</h3>
<p>Se necesita Node.js 22 o superior y MySQL 8 o superior. Desde la carpeta del proyecto:</p>
<pre class="codigo">npm install
copy .env.example .env      (y escribir el usuario y la contraseña de MySQL)
npm run db:migrate          (crea la base de datos y las tablas)
npm run db:seed             (cuentas de prueba)
npm run dev                 (web en http://localhost:5173 y API en el puerto 3000)</pre>
<p>Para correr las pruebas se usan <i>npm test</i> (API) y <i>npm run test:e2e</i> (navegador). Las cuentas de prueba y su contraseña están en <i>database/seeds/dev.js</i>.</p>

<h3 id="anexoC">Anexo C. Limitaciones y trabajo pendiente</h3>
<table class="t"><thead><tr><th>Pendiente</th><th>Motivo</th></tr></thead><tbody>
<tr><td>Cobro real de las suscripciones</td><td>Requiere una cuenta de Mercado Pago y su autorización. Por ahora el administrador registra los pagos.</td></tr>
<tr><td>Envío de SMS para verificar el teléfono</td><td>Requiere un proveedor como Twilio. Mientras tanto, el administrador puede verificar por llamada y queda registrado.</td></tr>
<tr><td>Ubicación con el navegador cerrado</td><td>Una página web no puede enviarla en segundo plano. Se compensa manteniendo la pantalla encendida durante el servicio y avisando si la señal se pierde. Para resolverlo del todo haría falta una aplicación nativa.</td></tr>
<tr><td>Notificaciones con la aplicación cerrada</td><td>Se necesitarían notificaciones push.</td></tr>
<tr><td>Segundo factor para administradores</td><td>No se alcanzó a implementar.</td></tr>
<tr><td>Subir fotos como evidencia desde la interfaz</td><td>La tabla existe, pero falta la pantalla.</td></tr>
<tr><td>Términos de servicio y aviso de privacidad</td><td>Deben revisarse con un abogado, sobre todo la responsabilidad por pérdidas o robos.</td></tr>
</tbody></table>
<p>Documento generado el ${fecha}.</p>
`
