import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { env } from '../config/env.js'

// Límites de intentos para frenar fuerza bruta. En pruebas automáticas (unitarias o E2E con
// LIMITES_RELAJADOS=1) se relajan, porque crean muchas cuentas desde la misma IP.
// En producción LIMITES_RELAJADOS se ignora siempre.
const relajados = env.prueba || (process.env.LIMITES_RELAJADOS === '1' && !env.produccion)

function limite(nombre, max, ventanaMin, clave) {
  return rateLimit({
    windowMs: ventanaMin * 60_000,
    limit: relajados ? 10_000 : max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: clave ?? ((req) => ipKeyGenerator(req.ip)),
    handler: (_req, res) => res.status(429).json({
      error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      codigo: 'DEMASIADOS_INTENTOS',
      limite: nombre
    })
  })
}

const porUsuario = (req) => (req.usuario ? `u${req.usuario.id}` : ipKeyGenerator(req.ip))

export const limiteGeneral = limite('general', 600, 5)
// Login: 10 intentos por cuenta desde una IP y, además, 30 por IP en total
// (evita probar una contraseña común contra muchas cuentas).
export const limiteLogin = [
  limite('login_ip', 30, 15),
  limite('login', 10, 15, (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email ?? '').toLowerCase()}`)
]
export const limiteRegistro = limite('registro', 10, 60)
// Envío y verificación de códigos por separado: equivocarse al escribir no impide pedir otro código.
export const limiteOtpEnvio = limite('otp_envio', 5, 60, porUsuario)
export const limiteOtpVerificacion = limite('otp_verificacion', 10, 15, porUsuario)
export const limitePin = limite('pin', 20, 15, porUsuario)
export const limiteSeguimiento = limite('seguimiento', 120, 5)
