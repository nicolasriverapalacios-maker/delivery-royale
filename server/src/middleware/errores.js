// Error con estado HTTP y mensaje pensado para el usuario.
export class ErrorHttp extends Error {
  constructor(estado, mensaje, codigo, extra) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
    this.extra = extra
  }
}

export const noAutenticado = (m = 'Inicia sesión para continuar') => new ErrorHttp(401, m, 'NO_AUTENTICADO')
export const prohibido = (m = 'No tienes permiso para esta acción', codigo = 'PROHIBIDO') => new ErrorHttp(403, m, codigo)
export const noExiste = (m = 'No encontrado') => new ErrorHttp(404, m, 'NO_ENCONTRADO')
export const conflicto = (m, codigo = 'CONFLICTO', extra) => new ErrorHttp(409, m, codigo, extra)
export const invalido = (m, extra) => new ErrorHttp(400, m, 'DATOS_INVALIDOS', extra)

export function noEncontrado(_req, res) {
  res.status(404).json({ error: 'Ruta no encontrada', codigo: 'RUTA_NO_ENCONTRADA' })
}

// Nunca se envían detalles internos al cliente.
export function manejarErrores(err, _req, res, _next) {
  if (err instanceof ErrorHttp) {
    return res.status(err.estado).json({
      error: err.message,
      codigo: err.codigo,
      ...(err.extra ? { detalles: err.extra } : {})
    })
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido', codigo: 'JSON_INVALIDO' })
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'El archivo es demasiado grande', codigo: 'ARCHIVO_GRANDE' })
  }
  console.error(err)
  res.status(500).json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.', codigo: 'ERROR_INTERNO' })
}
