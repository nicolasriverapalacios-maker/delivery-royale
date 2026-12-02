-- Endurecimiento opcional: triggers que impiden modificar la auditoría y el historial de pedidos.
-- Requiere que el servidor permita crear triggers: con el registro binario activo, MySQL exige
-- privilegio SUPER o log_bin_trust_function_creators = 1 (lo activa un administrador). Ver docs/seguridad.md.
--
-- Uso:  npm run db:endurecer
-- (No usar el cliente de consola "mysql" con este archivo: necesitaría DELIMITER para los bloques BEGIN…END.)

-- Auditoría e historial de pedidos: solo se pueden insertar.
-- La aplicación nunca los modifica, y estos triggers lo impiden también desde la base de datos
-- (protege contra un error de código o un uso indebido de las credenciales de la app).
-- Para mantenimiento excepcional (p. ej. pruebas automáticas) se debe activar
-- explícitamente en la conexión:  SET @dr_mantenimiento = 1;
CREATE TRIGGER auditoria_sin_cambios BEFORE UPDATE ON auditoria FOR EACH ROW
BEGIN
  IF @dr_mantenimiento IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La auditoría no se puede modificar';
  END IF;
END;

CREATE TRIGGER auditoria_sin_borrar BEFORE DELETE ON auditoria FOR EACH ROW
BEGIN
  IF @dr_mantenimiento IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La auditoría no se puede borrar';
  END IF;
END;

CREATE TRIGGER eventos_sin_cambios BEFORE UPDATE ON eventos_pedido FOR EACH ROW
BEGIN
  IF @dr_mantenimiento IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El historial del pedido no se puede modificar';
  END IF;
END;

