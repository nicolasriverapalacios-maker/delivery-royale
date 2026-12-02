// Registro de acciones sensibles. Nunca se guardan PIN, contraseñas ni códigos.
export async function auditar(db, { usuarioId = null, accion, entidad = null, entidadId = null, ip = null, datos = null }) {
  await db.execute(
    'INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, ip, datos) VALUES (?, ?, ?, ?, ?, ?)',
    [usuarioId, accion, entidad, entidadId, ip, datos ? JSON.stringify(datos) : null]
  )
}
