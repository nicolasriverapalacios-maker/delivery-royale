import { pool, una } from '../db/pool.js'
import { estadoSuscripcion } from '../services/suscripciones.js'
import { noAutenticado, prohibido, ErrorHttp } from './errores.js'

// Protección CSRF: toda petición que modifica datos debe traer esta cabecera.
// Un formulario de otro sitio no puede enviarla y un fetch de otro origen la dispara
// como "preflight", que CORS rechaza.
export const CABECERA_CSRF = 'x-dr-csrf'

export function exigirCabeceraCsrf(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (req.get(CABECERA_CSRF) !== '1') return next(prohibido('Petición rechazada por seguridad', 'CSRF'))
  next()
}

// Carga el usuario de la sesión y comprueba en cada petición que siga activo,
// así una suspensión surte efecto de inmediato.
export async function requiereSesion(req, _res, next) {
  const id = req.session?.usuarioId
  if (!id) return next(noAutenticado())
  const u = await una(pool, 'SELECT id, email, telefono, rol, estado, telefono_verificado_en FROM usuarios WHERE id = ?', [id])
  if (!u) {
    req.session.destroy(() => {})
    return next(noAutenticado())
  }
  if (u.estado !== 'activo') {
    req.session.destroy(() => {})
    return next(prohibido('Tu cuenta está suspendida. Contacta a soporte.', 'CUENTA_SUSPENDIDA'))
  }
  req.usuario = u
  req.actor = { tipo: u.rol, usuarioId: u.id }
  next()
}

export const requiereRol = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.usuario?.rol)) return next(prohibido())
  next()
}

export async function cargarNegocio(req, _res, next) {
  req.negocio = await una(pool, 'SELECT * FROM negocios WHERE usuario_id = ?', [req.usuario.id])
  if (!req.negocio) return next(prohibido('Perfil de negocio no encontrado'))
  next()
}

export async function cargarRepartidor(req, _res, next) {
  req.repartidor = await una(pool, 'SELECT * FROM repartidores WHERE usuario_id = ?', [req.usuario.id])
  if (!req.repartidor) return next(prohibido('Perfil de repartidor no encontrado'))
  next()
}

export async function requiereSuscripcion(req, _res, next) {
  const s = await estadoSuscripcion(pool, req.usuario.id)
  if (!s.vigente) {
    return next(new ErrorHttp(402, 'Tu suscripción no está vigente. Renuévala para continuar.', 'SUSCRIPCION_VENCIDA'))
  }
  req.suscripcion = s
  next()
}

export function requiereTelefonoVerificado(req, _res, next) {
  if (!req.usuario.telefono_verificado_en) {
    return next(prohibido('Verifica tu teléfono para continuar', 'TELEFONO_NO_VERIFICADO'))
  }
  next()
}
