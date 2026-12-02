-- 001 · Base: usuarios, parámetros del sistema y auditoría.
-- El resto del esquema (negocios, repartidores, pedidos…) llega en la Fase 2.

CREATE TABLE usuarios (
  id                      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email                   VARCHAR(190) NOT NULL,
  telefono                VARCHAR(20)  NULL,
  password_hash           VARCHAR(100) NOT NULL,
  rol                     ENUM('negocio','repartidor','admin') NOT NULL,
  estado                  ENUM('activo','suspendido') NOT NULL DEFAULT 'activo',
  telefono_verificado_en  DATETIME(3) NULL,
  creado_en               DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actualizado_en          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_usuarios_email (email),
  UNIQUE KEY uq_usuarios_telefono (telefono),
  KEY ix_usuarios_rol_estado (rol, estado)
) ENGINE=InnoDB;

-- Parámetros configurables por el administrador (radios, tiempos, intentos, caducidades).
CREATE TABLE parametros (
  clave           VARCHAR(80) PRIMARY KEY,
  valor           JSON NOT NULL,
  descripcion     VARCHAR(255) NOT NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  actualizado_en  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_parametros_usuario FOREIGN KEY (actualizado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Registro de acciones sensibles. Solo se inserta; nunca se modifica.
CREATE TABLE auditoria (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id  BIGINT UNSIGNED NULL,
  accion      VARCHAR(80)  NOT NULL,
  entidad     VARCHAR(60)  NULL,
  entidad_id  BIGINT UNSIGNED NULL,
  ip          VARCHAR(45)  NULL,
  datos       JSON NULL,
  creado_en   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_auditoria_usuario (usuario_id, creado_en),
  KEY ix_auditoria_entidad (entidad, entidad_id),
  CONSTRAINT fk_auditoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO parametros (clave, valor, descripcion) VALUES
  ('busqueda.rondas', JSON_ARRAY(
      JSON_OBJECT('radio_km', 2,  'segundos', 60),
      JSON_OBJECT('radio_km', 5,  'segundos', 90),
      JSON_OBJECT('radio_km', 10, 'segundos', 120)),
   'Radios y duración de cada ronda de búsqueda de repartidores'),
  ('ubicacion.vigencia_seg', '300', 'Antigüedad máxima de la ubicación para recibir ofertas'),
  ('pin.max_intentos', '5', 'Intentos permitidos por PIN antes de bloquearlo'),
  ('pin.vigencia_min', '240', 'Minutos de validez de un PIN'),
  ('seguimiento.horas_tras_cierre', '24', 'Horas que el enlace del cliente sigue activo tras cerrar el pedido'),
  ('asignacion.max_min_llegada', '25', 'Minutos para que el repartidor llegue a recolectar antes de poder reasignar'),
  ('suscripcion.dias_gracia', '3', 'Días de gracia tras vencer la suscripción');
