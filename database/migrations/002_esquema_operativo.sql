-- 002 · Esquema operativo de Delivery Royale.
-- Convenciones: fechas en UTC (DATETIME(3)), coordenadas en grados decimales (lat, lng),
-- dinero en MXN con DECIMAL(10,2). Las tablas de historial solo admiten INSERT desde la app.

-- ───────────────────────── Verificación de teléfono ─────────────────────────
CREATE TABLE codigos_verificacion (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id  BIGINT UNSIGNED NOT NULL,
  telefono    VARCHAR(20) NOT NULL,
  codigo_hash CHAR(64) NOT NULL,              -- HMAC-SHA256, nunca el código
  expira_en   DATETIME(3) NOT NULL,
  intentos    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  usado_en    DATETIME(3) NULL,
  creado_en   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_codigos_usuario (usuario_id, creado_en),
  CONSTRAINT fk_codigos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────────────────── Negocios ─────────────────────────
CREATE TABLE negocios (
  id                 BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id         BIGINT UNSIGNED NOT NULL,
  nombre             VARCHAR(120) NOT NULL,
  giro               VARCHAR(60)  NULL,
  telefono_contacto  VARCHAR(20)  NULL,
  direccion          VARCHAR(255) NULL,
  referencias        VARCHAR(255) NULL,
  lat                DECIMAL(9,6) NULL,
  lng                DECIMAL(9,6) NULL,
  creado_en          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_negocios_usuario (usuario_id),
  CONSTRAINT fk_negocios_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  CONSTRAINT ck_negocios_lat CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  CONSTRAINT ck_negocios_lng CHECK (lng IS NULL OR lng BETWEEN -180 AND 180)
) ENGINE=InnoDB;

-- ───────────────────────── Repartidores ─────────────────────────
CREATE TABLE repartidores (
  id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id           BIGINT UNSIGNED NOT NULL,
  nombre               VARCHAR(80) NOT NULL,
  apellidos            VARCHAR(120) NULL,
  estado_verificacion  ENUM('incompleto','en_revision','aprobado','rechazado') NOT NULL DEFAULT 'incompleto',
  disponible           BOOLEAN NOT NULL DEFAULT FALSE,
  lat                  DECIMAL(9,6) NULL,     -- última ubicación autorizada
  lng                  DECIMAL(9,6) NULL,
  ubicacion_precision_m SMALLINT UNSIGNED NULL,
  ubicacion_en         DATETIME(3) NULL,
  creado_en            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_repartidores_usuario (usuario_id),
  -- Índice de apoyo para la búsqueda por cercanía (filtro por caja antes de calcular distancia).
  KEY ix_repartidores_busqueda (estado_verificacion, disponible, lat, lng),
  CONSTRAINT fk_repartidores_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE vehiculos (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  repartidor_id  BIGINT UNSIGNED NOT NULL,
  tipo           ENUM('bicicleta','motocicleta','automovil','a_pie') NOT NULL,
  marca_modelo   VARCHAR(80) NULL,
  color          VARCHAR(30) NULL,
  placa          VARCHAR(15) NULL,
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  -- Garantiza un solo vehículo activo por repartidor.
  activo_de      BIGINT UNSIGNED GENERATED ALWAYS AS (IF(activo, repartidor_id, NULL)) STORED,
  creado_en      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_vehiculos_activo (activo_de),
  KEY ix_vehiculos_repartidor (repartidor_id),
  -- Sin CASCADE: MySQL no lo permite sobre la base de una columna generada (activo_de).
  CONSTRAINT fk_vehiculos_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores(id)
) ENGINE=InnoDB;

CREATE TABLE verificaciones (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  repartidor_id   BIGINT UNSIGNED NOT NULL,
  tipo_documento  ENUM('identificacion','selfie','licencia','tarjeta_circulacion','comprobante_domicilio') NOT NULL,
  archivo_ruta    VARCHAR(255) NOT NULL,      -- ruta privada fuera de /public
  mime            VARCHAR(60) NOT NULL,
  estado          ENUM('pendiente','aprobado','rechazado') NOT NULL DEFAULT 'pendiente',
  motivo_rechazo  VARCHAR(255) NULL,
  revisado_por    BIGINT UNSIGNED NULL,
  revisado_en     DATETIME(3) NULL,
  creado_en       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_verificaciones_estado (estado, creado_en),
  KEY ix_verificaciones_repartidor (repartidor_id, tipo_documento),
  CONSTRAINT fk_verificaciones_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores(id) ON DELETE CASCADE,
  CONSTRAINT fk_verificaciones_admin FOREIGN KEY (revisado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ───────────────────────── Pedidos ─────────────────────────
CREATE TABLE pedidos (
  id                        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  negocio_id                BIGINT UNSIGNED NOT NULL,
  repartidor_id             BIGINT UNSIGNED NULL,
  folio_externo             VARCHAR(40) NOT NULL,          -- identificador del pedido en el negocio
  recoleccion_direccion     VARCHAR(255) NOT NULL,
  recoleccion_referencias   VARCHAR(255) NULL,
  recoleccion_lat           DECIMAL(9,6) NOT NULL,
  recoleccion_lng           DECIMAL(9,6) NOT NULL,
  entrega_direccion         VARCHAR(255) NOT NULL,
  entrega_referencias       VARCHAR(255) NULL,
  entrega_lat               DECIMAL(9,6) NOT NULL,
  entrega_lng               DECIMAL(9,6) NOT NULL,
  destinatario_nombre       VARCHAR(80) NOT NULL,           -- mínimo necesario
  destinatario_telefono     VARCHAR(20) NULL,
  descripcion_paquete       VARCHAR(160) NULL,
  instrucciones             VARCHAR(500) NULL,
  tarifa                    DECIMAL(10,2) NOT NULL,
  estado                    ENUM('buscando','sin_repartidor','asignado','en_camino','entregado',
                                 'no_entregado','devuelto','cancelado') NOT NULL DEFAULT 'buscando',
  ronda                     TINYINT UNSIGNED NOT NULL DEFAULT 1,
  radio_km                  DECIMAL(5,2) NOT NULL DEFAULT 2,
  ronda_vence_en            DATETIME(3) NULL,
  version                   INT UNSIGNED NOT NULL DEFAULT 0,  -- control de concurrencia optimista
  asignado_en               DATETIME(3) NULL,
  recogido_en               DATETIME(3) NULL,
  entregado_en              DATETIME(3) NULL,
  cerrado_en                DATETIME(3) NULL,
  cancelado_por             ENUM('negocio','repartidor','admin','sistema') NULL,
  motivo_cierre             VARCHAR(255) NULL,
  creado_en                 DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  -- Un repartidor solo puede tener UN servicio activo: lo garantiza la base de datos.
  -- 'no_entregado' cuenta como activo: el repartidor aún tiene el paquete y debe devolverlo.
  servicio_activo_de        BIGINT UNSIGNED GENERATED ALWAYS AS
                              (IF(estado IN ('asignado','en_camino','no_entregado'), repartidor_id, NULL)) STORED,
  UNIQUE KEY uq_pedidos_folio (negocio_id, folio_externo),
  UNIQUE KEY uq_pedidos_servicio_activo (servicio_activo_de),
  KEY ix_pedidos_negocio (negocio_id, creado_en),
  KEY ix_pedidos_repartidor (repartidor_id, estado),
  KEY ix_pedidos_rondas (estado, ronda_vence_en),
  CONSTRAINT fk_pedidos_negocio FOREIGN KEY (negocio_id) REFERENCES negocios(id),
  CONSTRAINT fk_pedidos_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores(id),
  CONSTRAINT ck_pedidos_tarifa CHECK (tarifa > 0 AND tarifa <= 5000),
  CONSTRAINT ck_pedidos_asignado CHECK (estado IN ('buscando','sin_repartidor','cancelado') OR repartidor_id IS NOT NULL)
) ENGINE=InnoDB;

-- Quién recibió cada pedido y qué respondió. Un repartidor recibe un pedido una sola vez.
CREATE TABLE ofertas (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id      BIGINT UNSIGNED NOT NULL,
  repartidor_id  BIGINT UNSIGNED NOT NULL,
  ronda          TINYINT UNSIGNED NOT NULL,
  distancia_m    INT UNSIGNED NOT NULL,
  respuesta      ENUM('pendiente','aceptada','rechazada','perdida','retirada') NOT NULL DEFAULT 'pendiente',
  enviada_en     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  respondida_en  DATETIME(3) NULL,
  UNIQUE KEY uq_ofertas_pedido_repartidor (pedido_id, repartidor_id),
  KEY ix_ofertas_repartidor (repartidor_id, respuesta),
  CONSTRAINT fk_ofertas_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  CONSTRAINT fk_ofertas_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Historial inmutable de todo lo que le pasa a un pedido.
CREATE TABLE eventos_pedido (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id        BIGINT UNSIGNED NOT NULL,
  tipo             VARCHAR(40) NOT NULL,
  estado_anterior  VARCHAR(20) NULL,
  estado_nuevo     VARCHAR(20) NULL,
  actor_tipo       ENUM('negocio','repartidor','admin','cliente','sistema') NOT NULL,
  actor_usuario_id BIGINT UNSIGNED NULL,
  datos            JSON NULL,
  creado_en        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_eventos_pedido (pedido_id, id),
  CONSTRAINT fk_eventos_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  CONSTRAINT fk_eventos_actor FOREIGN KEY (actor_usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- PIN cifrado (AES-256-GCM) para poder mostrarlo solo a quien corresponde.
CREATE TABLE pins (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id     BIGINT UNSIGNED NOT NULL,
  tipo          ENUM('recoleccion','entrega') NOT NULL,
  pin_cifrado   VARCHAR(120) NOT NULL,
  expira_en     DATETIME(3) NOT NULL,
  intentos      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloqueado_en  DATETIME(3) NULL,
  usado_en      DATETIME(3) NULL,
  creado_en     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_pins_pedido_tipo (pedido_id, tipo),
  CONSTRAINT fk_pins_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Recorrido del repartidor durante un servicio. Se purga periódicamente.
CREATE TABLE ubicaciones (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  repartidor_id  BIGINT UNSIGNED NOT NULL,
  pedido_id      BIGINT UNSIGNED NOT NULL,
  lat            DECIMAL(9,6) NOT NULL,
  lng            DECIMAL(9,6) NOT NULL,
  precision_m    SMALLINT UNSIGNED NULL,
  registrada_en  DATETIME(3) NOT NULL,
  recibida_en    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_ubicaciones_pedido (pedido_id, registrada_en),
  CONSTRAINT fk_ubicaciones_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores(id) ON DELETE CASCADE,
  CONSTRAINT fk_ubicaciones_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Enlace privado del cliente. Se busca por hash; el token cifrado permite al negocio volver a copiarlo.
CREATE TABLE enlaces_seguimiento (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id      BIGINT UNSIGNED NOT NULL,
  token_hash     CHAR(64) NOT NULL,
  token_cifrado  VARCHAR(160) NOT NULL,
  expira_en      DATETIME(3) NULL,           -- se fija al cerrar el pedido
  revocado_en    DATETIME(3) NULL,
  creado_en      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_enlaces_token (token_hash),
  KEY ix_enlaces_pedido (pedido_id),
  CONSTRAINT fk_enlaces_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────────────────── Suscripciones ─────────────────────────
CREATE TABLE planes (
  id          SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codigo      VARCHAR(30) NOT NULL,
  rol         ENUM('negocio','repartidor') NOT NULL,
  nombre      VARCHAR(60) NOT NULL,
  precio_mxn  DECIMAL(10,2) NOT NULL,
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_planes_codigo (codigo)
) ENGINE=InnoDB;

CREATE TABLE suscripciones (
  id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id        BIGINT UNSIGNED NOT NULL,
  plan_id           SMALLINT UNSIGNED NOT NULL,
  estado            ENUM('prueba','activa','vencida','cancelada') NOT NULL,
  periodo_inicio    DATETIME(3) NOT NULL,
  periodo_fin       DATETIME(3) NOT NULL,
  proveedor         ENUM('manual','mercadopago') NULL,
  proveedor_ref     VARCHAR(120) NULL,
  creado_en         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_suscripciones_usuario (usuario_id),
  CONSTRAINT fk_suscripciones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  CONSTRAINT fk_suscripciones_plan FOREIGN KEY (plan_id) REFERENCES planes(id)
) ENGINE=InnoDB;

-- Cada cobro. Un pago solo cuenta como 'aprobado' con confirmación del proveedor o registro manual de un admin.
CREATE TABLE pagos_suscripcion (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  suscripcion_id   BIGINT UNSIGNED NOT NULL,
  monto_mxn        DECIMAL(10,2) NOT NULL,
  estado           ENUM('pendiente','aprobado','rechazado','reembolsado') NOT NULL,
  proveedor        ENUM('manual','mercadopago') NOT NULL,
  proveedor_ref    VARCHAR(120) NULL,
  periodo_cubierto_fin DATETIME(3) NULL,
  registrado_por   BIGINT UNSIGNED NULL,      -- admin, cuando es manual
  nota             VARCHAR(255) NULL,
  creado_en        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_pagos_proveedor_ref (proveedor, proveedor_ref),
  KEY ix_pagos_suscripcion (suscripcion_id, creado_en),
  CONSTRAINT fk_pagos_suscripcion FOREIGN KEY (suscripcion_id) REFERENCES suscripciones(id) ON DELETE CASCADE,
  CONSTRAINT fk_pagos_admin FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ───────────────────────── Liquidaciones (negocio → repartidor) ─────────────────────────
CREATE TABLE liquidaciones (
  id                      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id               BIGINT UNSIGNED NOT NULL,
  monto_mxn               DECIMAL(10,2) NOT NULL,
  estado                  ENUM('pendiente','reportado_pagado','confirmado','disputado') NOT NULL DEFAULT 'pendiente',
  metodo                  ENUM('efectivo','transferencia','otro') NULL,
  reportado_en            DATETIME(3) NULL,
  confirmado_en           DATETIME(3) NULL,
  nota                    VARCHAR(255) NULL,
  creado_en               DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_liquidaciones_pedido (pedido_id),
  KEY ix_liquidaciones_estado (estado),
  CONSTRAINT fk_liquidaciones_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────────────────── Incidencias y evidencias ─────────────────────────
CREATE TABLE incidencias (
  id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id            BIGINT UNSIGNED NOT NULL,
  reportado_por_tipo   ENUM('negocio','repartidor','cliente','sistema','admin') NOT NULL,
  reportado_por_id     BIGINT UNSIGNED NULL,
  tipo                 ENUM('no_llego','paquete_danado','paquete_extraviado','no_recibido','direccion_incorrecta',
                            'cliente_no_responde','pin_bloqueado','cobro','conducta','otro') NOT NULL,
  descripcion          VARCHAR(1000) NOT NULL,
  estado               ENUM('abierta','en_revision','resuelta','descartada') NOT NULL DEFAULT 'abierta',
  asignada_a           BIGINT UNSIGNED NULL,
  resolucion           VARCHAR(1000) NULL,
  resuelta_en          DATETIME(3) NULL,
  creado_en            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_incidencias_estado (estado, creado_en),
  KEY ix_incidencias_pedido (pedido_id),
  CONSTRAINT fk_incidencias_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  CONSTRAINT fk_incidencias_reporta FOREIGN KEY (reportado_por_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  CONSTRAINT fk_incidencias_admin FOREIGN KEY (asignada_a) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE evidencias (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pedido_id       BIGINT UNSIGNED NOT NULL,
  incidencia_id   BIGINT UNSIGNED NULL,
  tipo            ENUM('foto_recoleccion','foto_entrega','foto_incidencia','documento') NOT NULL,
  archivo_ruta    VARCHAR(255) NOT NULL,
  mime            VARCHAR(60) NOT NULL,
  subido_por_tipo ENUM('negocio','repartidor','cliente','admin') NOT NULL,
  subido_por_id   BIGINT UNSIGNED NULL,
  creado_en       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_evidencias_pedido (pedido_id),
  CONSTRAINT fk_evidencias_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  CONSTRAINT fk_evidencias_incidencia FOREIGN KEY (incidencia_id) REFERENCES incidencias(id) ON DELETE SET NULL,
  CONSTRAINT fk_evidencias_usuario FOREIGN KEY (subido_por_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ───────────────────────── Idempotencia ─────────────────────────
-- Una petición con la misma clave del mismo usuario se ejecuta una sola vez.
CREATE TABLE idempotencia (
  usuario_id     BIGINT UNSIGNED NOT NULL,
  clave          VARCHAR(80) NOT NULL,
  ruta           VARCHAR(160) NOT NULL,
  estado_http    SMALLINT UNSIGNED NULL,      -- NULL = en proceso
  respuesta      JSON NULL,
  creado_en      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (usuario_id, clave),
  KEY ix_idempotencia_fecha (creado_en),
  CONSTRAINT fk_idempotencia_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ───────────────────────── Datos de catálogo ─────────────────────────
INSERT INTO planes (codigo, rol, nombre, precio_mxn) VALUES
  ('negocio_mensual',    'negocio',    'Negocio mensual',    299.00),
  ('repartidor_mensual', 'repartidor', 'Repartidor mensual',  99.00);

INSERT INTO parametros (clave, valor, descripcion) VALUES
  ('suscripcion.dias_prueba', '14', 'Días de prueba gratuita al registrarse'),
  ('ubicacion.dias_retencion', '30', 'Días que se conserva el recorrido de un servicio'),
  ('telefono.otp_vigencia_min', '10', 'Minutos de validez del código de verificación del teléfono'),
  ('telefono.otp_max_intentos', '5', 'Intentos permitidos por código de verificación');
