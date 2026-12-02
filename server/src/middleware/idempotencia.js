import { pool, una } from '../db/pool.js'
import { conflicto, invalido } from './errores.js'

// Idempotencia: si el cliente repite una petición con la misma cabecera Idempotency-Key
// (por ejemplo, por mala conexión), recibe la misma respuesta y la operación no se ejecuta dos veces.
// Requiere sesión (usa req.usuario).
export function idempotente({ obligatoria = false } = {}) {
  return async (req, res, next) => {
    const clave = req.get('idempotency-key')
    if (!clave) return obligatoria ? next(invalido('Falta la cabecera Idempotency-Key')) : next()
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(clave)) return next(invalido('Idempotency-Key inválida'))

    const ruta = `${req.method} ${req.baseUrl}${req.path}`.slice(0, 160)
    try {
      // La llave primaria (usuario, clave) hace que solo una petición "gane" el registro.
      await pool.execute('INSERT INTO idempotencia (usuario_id, clave, ruta) VALUES (?, ?, ?)', [req.usuario.id, clave, ruta])
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error
      const previa = await una(pool, 'SELECT ruta, estado_http, respuesta FROM idempotencia WHERE usuario_id = ? AND clave = ?', [req.usuario.id, clave])
      if (previa.ruta !== ruta) return next(conflicto('Idempotency-Key ya usada en otra operación', 'IDEMPOTENCIA_REUTILIZADA'))
      if (previa.estado_http === null) return next(conflicto('La misma operación todavía se está procesando', 'EN_PROCESO'))
      res.set('Idempotent-Replay', 'true')
      return res.status(previa.estado_http).json(previa.respuesta)
    }

    // Guarda la respuesta final; si fue un error 5xx se libera la clave para permitir reintentar.
    const jsonOriginal = res.json.bind(res)
    res.json = (cuerpo) => {
      const estado = res.statusCode
      const guardar = estado >= 500
        ? pool.execute('DELETE FROM idempotencia WHERE usuario_id = ? AND clave = ?', [req.usuario.id, clave])
        : pool.execute('UPDATE idempotencia SET estado_http = ?, respuesta = CAST(? AS JSON) WHERE usuario_id = ? AND clave = ?',
          [estado, JSON.stringify(cuerpo ?? null), req.usuario.id, clave])
      guardar.catch((e) => console.error('idempotencia:', e.message)).finally(() => jsonOriginal(cuerpo))
      return res
    }
    next()
  }
}
