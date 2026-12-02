// Diccionario de datos: estructura leída de la base REAL (information_schema) + descripción de cada campo.

export const TABLAS = {
  usuarios: 'Cuenta de acceso de cada persona con login (negocio, repartidor o administrador). El cliente final no tiene cuenta.',
  parametros: 'Valores configurables por el administrador (radios de búsqueda, tiempos, intentos, plazos).',
  auditoria: 'Registro de inicios de sesión y acciones sensibles. Solo se inserta; triggers impiden modificarlo o borrarlo.',
  codigos_verificacion: 'Códigos de un solo uso para verificar el teléfono (se guarda su HMAC, nunca el código).',
  negocios: 'Datos y ubicación del establecimiento que publica entregas. Relación 1:1 con usuarios.',
  repartidores: 'Perfil operativo del repartidor: verificación, disponibilidad y última ubicación autorizada.',
  vehiculos: 'Vehículo que usa el repartidor. Solo uno puede estar activo a la vez.',
  verificaciones: 'Documentos que sube el repartidor y el resultado de su revisión por un administrador.',
  pedidos: 'La solicitud de entrega: origen, destino, tarifa, estado y tiempos. Tabla central del sistema.',
  ofertas: 'A qué repartidores se ofreció cada pedido, en qué ronda y qué respondió cada uno.',
  eventos_pedido: 'Historial inmutable de todo lo que le ocurre a un pedido (quién, cuándo y qué cambió).',
  pins: 'PIN de recolección y de entrega de cada pedido (cifrados, con vigencia e intentos limitados).',
  ubicaciones: 'Recorrido del repartidor durante un servicio. Se purga automáticamente tras 30 días.',
  enlaces_seguimiento: 'Enlace privado, temporal y revocable que el negocio comparte con su cliente.',
  planes: 'Catálogo de planes de suscripción y su precio mensual.',
  suscripciones: 'Mensualidad de cada cuenta: periodo de prueba, activa o vencida.',
  pagos_suscripcion: 'Cada cobro de una suscripción (manual registrado por un administrador o de un proveedor de pagos).',
  liquidaciones: 'Pago que el negocio debe hacer directamente al repartidor por cada entrega.',
  incidencias: 'Reportes y reclamaciones de negocios, repartidores, clientes o del propio sistema.',
  evidencias: 'Archivos (fotos, documentos) ligados a un pedido o a una incidencia.',
  idempotencia: 'Respuestas guardadas por clave de idempotencia para que un reintento no repita la operación.',
  sesiones: 'Sesiones de Express (las administra la librería express-mysql-session).',
  schema_migraciones: 'Control de qué archivos de migración SQL ya se aplicaron.'
}

const COMUNES = {
  id: 'Identificador único autoincremental.',
  creado_en: 'Fecha y hora de creación (UTC).',
  actualizado_en: 'Fecha y hora de la última modificación (UTC); se actualiza sola.',
  lat: 'Latitud en grados decimales.',
  lng: 'Longitud en grados decimales.'
}

export const COLUMNAS = {
  usuarios: {
    email: 'Correo electrónico (único). Se guarda en minúsculas.',
    telefono: 'Celular en formato +52 y 10 dígitos (único).',
    password_hash: 'Contraseña protegida con bcrypt (12 rondas). Nunca se guarda en texto plano.',
    rol: 'Tipo de cuenta: negocio, repartidor o admin.',
    estado: 'activo o suspendido. Una cuenta suspendida pierde el acceso de inmediato.',
    telefono_verificado_en: 'Cuándo se verificó el teléfono; NULL si aún no.'
  },
  parametros: {
    clave: 'Nombre del parámetro, por ejemplo busqueda.rondas (llave primaria).',
    valor: 'Valor en JSON (número o lista de rondas).',
    descripcion: 'Explicación para quien administra el sistema.',
    actualizado_por: 'Administrador que hizo el último cambio.'
  },
  auditoria: {
    usuario_id: 'Quién realizó la acción (NULL si no hay sesión, p. ej. un login fallido).',
    accion: 'Nombre de la acción, por ejemplo login.ok o admin.usuario_suspendido.',
    entidad: 'Tabla o tipo de objeto afectado.',
    entidad_id: 'Identificador del objeto afectado.',
    ip: 'Dirección IP desde la que se hizo.',
    datos: 'Detalles en JSON (motivo, rol, etc.). Nunca contiene PIN ni contraseñas.'
  },
  codigos_verificacion: {
    usuario_id: 'Usuario que verifica su teléfono.',
    telefono: 'Número al que se envió el código.',
    codigo_hash: 'HMAC-SHA256 del código; el código en claro no se almacena.',
    expira_en: 'Vigencia del código.',
    intentos: 'Intentos fallidos de captura.',
    usado_en: 'Cuándo se usó (un código sirve una sola vez).'
  },
  negocios: {
    usuario_id: 'Cuenta propietaria (1:1).',
    nombre: 'Nombre comercial.',
    giro: 'Tipo de negocio (restaurante, florería…).',
    telefono_contacto: 'Teléfono que verá el repartidor asignado.',
    direccion: 'Dirección del establecimiento; punto de recolección por defecto.',
    referencias: 'Indicaciones para encontrar el local.'
  },
  repartidores: {
    usuario_id: 'Cuenta propietaria (1:1).',
    nombre: 'Nombre de pila.',
    apellidos: 'Apellidos.',
    estado_verificacion: 'incompleto, en_revision, aprobado o rechazado. Solo un repartidor aprobado recibe ofertas.',
    disponible: 'Verdadero si el repartidor activó su disponibilidad.',
    lat: 'Latitud de su última ubicación autorizada.',
    lng: 'Longitud de su última ubicación autorizada.',
    ubicacion_precision_m: 'Precisión reportada por el GPS, en metros.',
    ubicacion_en: 'Hora real de esa ubicación; se descartan las viejas para ofrecer pedidos.'
  },
  vehiculos: {
    repartidor_id: 'Repartidor dueño del vehículo.',
    tipo: 'bicicleta, motocicleta, automovil o a_pie.',
    marca_modelo: 'Marca y modelo.',
    color: 'Color (ayuda a reconocer al repartidor).',
    placa: 'Placa (obligatoria para moto y auto).',
    activo: 'Verdadero si es el vehículo en uso.',
    activo_de: 'Columna generada: repartidor_id si está activo, NULL si no. Con su índice único garantiza un solo vehículo activo.'
  },
  verificaciones: {
    repartidor_id: 'Repartidor que subió el documento.',
    tipo_documento: 'identificacion, selfie, licencia, tarjeta_circulacion o comprobante_domicilio.',
    archivo_ruta: 'Ruta del archivo en una carpeta privada (fuera de lo público).',
    mime: 'Tipo del archivo (JPG, PNG, WEBP o PDF).',
    estado: 'pendiente, aprobado o rechazado.',
    motivo_rechazo: 'Por qué se rechazó.',
    revisado_por: 'Administrador que lo revisó.',
    revisado_en: 'Cuándo se revisó.'
  },
  pedidos: {
    negocio_id: 'Negocio que publicó la entrega.',
    repartidor_id: 'Repartidor asignado; NULL mientras se busca.',
    folio_externo: 'Identificador del pedido en el negocio (WhatsApp, ticket…). Único por negocio.',
    recoleccion_direccion: 'Dirección donde se recoge el paquete.',
    recoleccion_referencias: 'Referencias del punto de recolección.',
    recoleccion_lat: 'Latitud del punto de recolección.',
    recoleccion_lng: 'Longitud del punto de recolección.',
    entrega_direccion: 'Dirección de entrega.',
    entrega_referencias: 'Referencias de la entrega.',
    entrega_lat: 'Latitud del destino.',
    entrega_lng: 'Longitud del destino.',
    destinatario_nombre: 'Nombre de quien recibe (dato mínimo necesario).',
    destinatario_telefono: 'Teléfono de quien recibe; solo lo ve el repartidor asignado.',
    descripcion_paquete: 'Qué se entrega.',
    instrucciones: 'Instrucciones especiales para el repartidor.',
    tarifa: 'Importe en MXN que el negocio pagará al repartidor (entre 0 y 5,000).',
    estado: 'buscando, sin_repartidor, asignado, en_camino, entregado, no_entregado, devuelto o cancelado.',
    ronda: 'Ronda de búsqueda actual (1, 2, 3…).',
    radio_km: 'Radio de búsqueda de la ronda actual, en kilómetros.',
    ronda_vence_en: 'Cuándo termina la ronda actual y se amplía el radio.',
    version: 'Contador que sube con cada cambio; evita que dos operaciones pisen el mismo estado.',
    asignado_en: 'Cuándo un repartidor ganó el pedido.',
    recogido_en: 'Cuándo se confirmó la recolección con el PIN.',
    entregado_en: 'Cuándo se confirmó la entrega con el PIN.',
    cerrado_en: 'Cuándo el pedido llegó a un estado final.',
    anonimizado_en: 'Cuándo se borraron los datos personales del destinatario.',
    cancelado_por: 'Quién canceló: negocio, repartidor, admin o sistema.',
    motivo_cierre: 'Motivo de la cancelación o del cierre.',
    servicio_activo_de: 'Columna generada: repartidor_id mientras el pedido está asignado, en camino o no entregado. Su índice único impide que un repartidor tenga dos servicios activos.'
  },
  ofertas: {
    pedido_id: 'Pedido ofrecido.',
    repartidor_id: 'Repartidor que recibió la oferta.',
    ronda: 'Ronda en la que se le ofreció.',
    distancia_m: 'Distancia al punto de recolección en metros.',
    respuesta: 'pendiente, aceptada, rechazada, perdida o retirada.',
    enviada_en: 'Cuándo se envió.',
    respondida_en: 'Cuándo respondió o se cerró la oferta.'
  },
  eventos_pedido: {
    pedido_id: 'Pedido al que pertenece el evento.',
    tipo: 'Qué ocurrió (creado, asignado, pin_incorrecto, alerta_retraso…).',
    estado_anterior: 'Estado antes del cambio.',
    estado_nuevo: 'Estado después del cambio.',
    actor_tipo: 'Quién lo provocó: negocio, repartidor, admin, cliente o sistema.',
    actor_usuario_id: 'Cuenta que lo provocó, si la hay.',
    datos: 'Detalles en JSON (motivo, intentos, etc.).'
  },
  pins: {
    pedido_id: 'Pedido al que corresponde el PIN.',
    tipo: 'recoleccion (lo ve el repartidor) o entrega (lo ve el cliente).',
    pin_cifrado: 'PIN de 6 dígitos cifrado con AES-256-GCM.',
    expira_en: 'Vigencia del PIN.',
    intentos: 'Intentos fallidos de captura.',
    bloqueado_en: 'Cuándo se bloqueó por exceso de intentos.',
    usado_en: 'Cuándo se usó correctamente.'
  },
  ubicaciones: {
    repartidor_id: 'Repartidor que reportó el punto.',
    pedido_id: 'Servicio durante el que se reportó.',
    precision_m: 'Precisión del GPS en metros.',
    registrada_en: 'Hora real del punto (la que reporta el dispositivo).',
    recibida_en: 'Hora en que lo recibió el servidor.'
  },
  enlaces_seguimiento: {
    pedido_id: 'Pedido que se sigue.',
    token_hash: 'HMAC del token; así se busca el enlace sin guardar el token en claro.',
    token_cifrado: 'Token cifrado, para que el negocio pueda volver a copiar el enlace.',
    expira_en: 'Caducidad (se fija al cerrar el pedido).',
    revocado_en: 'Cuándo se anuló (por ejemplo, al generar uno nuevo).'
  },
  planes: {
    codigo: 'Código del plan (único).',
    rol: 'Para qué tipo de cuenta es: negocio o repartidor.',
    nombre: 'Nombre del plan.',
    precio_mxn: 'Precio mensual en pesos mexicanos.',
    activo: 'Si se puede contratar.'
  },
  suscripciones: {
    usuario_id: 'Cuenta suscrita (una suscripción por cuenta).',
    plan_id: 'Plan contratado.',
    estado: 'prueba, activa, vencida o cancelada.',
    periodo_inicio: 'Inicio del periodo vigente.',
    periodo_fin: 'Fin del periodo vigente; después hay unos días de gracia.',
    proveedor: 'manual o mercadopago.',
    proveedor_ref: 'Referencia en el proveedor de pagos.'
  },
  pagos_suscripcion: {
    suscripcion_id: 'Suscripción que se paga.',
    monto_mxn: 'Importe en MXN.',
    estado: 'pendiente, aprobado, rechazado o reembolsado.',
    proveedor: 'manual o mercadopago.',
    proveedor_ref: 'Referencia del pago (junto con el proveedor es única, para no registrar dos veces el mismo).',
    periodo_cubierto_fin: 'Hasta cuándo cubre este pago.',
    registrado_por: 'Administrador que lo registró (pagos manuales).',
    nota: 'Comprobante o referencia anotada.'
  },
  liquidaciones: {
    pedido_id: 'Pedido liquidado (1:1).',
    monto_mxn: 'Tarifa que el negocio paga al repartidor.',
    estado: 'pendiente, reportado_pagado, confirmado o disputado.',
    metodo: 'efectivo, transferencia u otro.',
    reportado_en: 'Cuándo el repartidor reportó el pago.',
    confirmado_en: 'Cuándo el negocio lo confirmó.',
    nota: 'Comentario (por ejemplo, el motivo de una disputa).'
  },
  incidencias: {
    pedido_id: 'Pedido sobre el que se reporta.',
    reportado_por_tipo: 'negocio, repartidor, cliente, sistema o admin.',
    reportado_por_id: 'Cuenta que reporta (NULL para cliente o sistema).',
    tipo: 'no_llego, paquete_danado, paquete_extraviado, no_recibido, direccion_incorrecta, cliente_no_responde, pin_bloqueado, cobro, conducta u otro.',
    descripcion: 'Qué ocurrió, en palabras de quien reporta.',
    estado: 'abierta, en_revision, resuelta o descartada.',
    asignada_a: 'Administrador que la atiende.',
    resolucion: 'Qué se decidió.',
    resuelta_en: 'Cuándo se cerró.'
  },
  evidencias: {
    pedido_id: 'Pedido relacionado.',
    incidencia_id: 'Incidencia relacionada, si la hay.',
    tipo: 'foto_recoleccion, foto_entrega, foto_incidencia o documento.',
    archivo_ruta: 'Ruta del archivo en carpeta privada.',
    mime: 'Tipo del archivo.',
    subido_por_tipo: 'Quién lo subió.',
    subido_por_id: 'Cuenta que lo subió.'
  },
  idempotencia: {
    usuario_id: 'Usuario que envió la petición (parte de la llave primaria).',
    clave: 'Valor de la cabecera Idempotency-Key (parte de la llave primaria).',
    ruta: 'Operación a la que pertenece la clave.',
    estado_http: 'Código HTTP de la primera respuesta; NULL mientras se procesa.',
    respuesta: 'Respuesta guardada, que se devuelve si la petición se repite.'
  },
  sesiones: { session_id: 'Identificador de la sesión (cookie dr.sid).', expires: 'Expiración (Unix).', data: 'Datos de la sesión en JSON (usuarioId).' },
  schema_migraciones: { nombre: 'Nombre del archivo SQL aplicado.', aplicada_en: 'Cuándo se aplicó.' }
}

export async function cargarDiccionario(db, base = 'delivery_royale') {
  const [cols] = await db.query(
    `SELECT table_name AS t, column_name AS c, column_type AS tipo, is_nullable AS nulo, column_key AS llave, column_default AS def, extra, ordinal_position AS pos
       FROM information_schema.columns WHERE table_schema = ? ORDER BY table_name, ordinal_position`, [base])
  const [fks] = await db.query(
    `SELECT table_name AS t, column_name AS c, referenced_table_name AS rt, referenced_column_name AS rc
       FROM information_schema.key_column_usage WHERE table_schema = ? AND referenced_table_name IS NOT NULL`, [base])
  const [idx] = await db.query(
    `SELECT table_name AS t, index_name AS i, non_unique AS nu, GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols
       FROM information_schema.statistics WHERE table_schema = ? GROUP BY table_name, index_name, non_unique ORDER BY table_name, index_name`, [base])
  const [checks] = await db.query(
    `SELECT tc.table_name AS t, cc.constraint_name AS n, cc.check_clause AS clausula
       FROM information_schema.check_constraints cc JOIN information_schema.table_constraints tc
         ON tc.constraint_schema = cc.constraint_schema AND tc.constraint_name = cc.constraint_name
      WHERE cc.constraint_schema = ? AND tc.constraint_type = 'CHECK'`, [base])
  const porTabla = new Map()
  for (const c of cols) {
    if (!porTabla.has(c.t)) porTabla.set(c.t, { tabla: c.t, descripcion: TABLAS[c.t] ?? '', columnas: [], indices: [], checks: [] })
    const fk = fks.find((f) => f.t === c.t && f.c === c.c)
    const llaves = [c.llave === 'PRI' ? 'PK' : null, fk ? `FK → ${fk.rt}.${fk.rc}` : null, c.llave === 'UNI' ? 'UNIQUE' : null].filter(Boolean).join(', ')
    porTabla.get(c.t).columnas.push({
      nombre: c.c, tipo: c.tipo, nulo: c.nulo === 'YES' ? 'Sí' : 'No', llave: llaves || '—',
      desc: COLUMNAS[c.t]?.[c.c] ?? COMUNES[c.c] ?? '', extra: c.extra
    })
  }
  for (const i of idx) if (porTabla.has(i.t)) porTabla.get(i.t).indices.push({ nombre: i.i, unico: i.nu === 0, columnas: i.cols })
  for (const k of checks) if (porTabla.has(k.t)) porTabla.get(k.t).checks.push({ nombre: k.n, clausula: k.clausula })
  const orden = Object.keys(TABLAS)
  return [...porTabla.values()].sort((a, b) => orden.indexOf(a.tabla) - orden.indexOf(b.tabla))
}
