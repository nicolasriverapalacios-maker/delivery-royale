-- 003 · Endurecimiento de seguridad aplicable por la propia app.
-- (Los triggers de inmutabilidad están en database/endurecimiento/inmutables.sql: requieren un administrador de la base.)

-- Minimización de datos: los datos del destinatario se anonimizan tras N días de cerrado el pedido.
INSERT INTO parametros (clave, valor, descripcion) VALUES
  ('privacidad.dias_datos_destinatario', '90', 'Días tras cerrar un pedido para borrar el teléfono y abreviar el nombre del destinatario');

ALTER TABLE pedidos ADD COLUMN anonimizado_en DATETIME(3) NULL AFTER cerrado_en,
  ADD KEY ix_pedidos_anonimizar (cerrado_en, anonimizado_en);
