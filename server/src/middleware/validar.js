import { invalido } from './errores.js'

// Valida req[origen] con un esquema zod y deja el resultado limpio en req.datos.
export function validar(esquema, origen = 'body') {
  return (req, _res, next) => {
    const r = esquema.safeParse(req[origen] ?? {})
    if (!r.success) {
      const campos = r.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message }))
      return next(invalido(campos[0]?.mensaje || 'Datos inválidos', campos))
    }
    req.datos = r.data
    next()
  }
}

// Lee un parámetro numérico de la URL de forma segura.
export function idParam(req, nombre = 'id') {
  const n = Number(req.params[nombre])
  if (!Number.isSafeInteger(n) || n <= 0) throw invalido('Identificador inválido')
  return n
}
