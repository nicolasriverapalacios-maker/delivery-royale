import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { pool, transaccion, una } from '../db/pool.js'
import { validar } from '../middleware/validar.js'
import { requiereSesion } from '../middleware/auth.js'
import { limiteLogin, limiteRegistro, limiteOtpEnvio, limiteOtpVerificacion } from '../middleware/limites.js'
import { conflicto, noAutenticado, prohibido, invalido, ErrorHttp } from '../middleware/errores.js'
import { esquemas as e } from '../lib/esquemas.js'
import { codigoNumerico, hmac, igualSeguro } from '../lib/cripto.js'
import { crearPrueba, estadoSuscripcion } from '../services/suscripciones.js'
import { auditar } from '../services/auditoria.js'
import { enviarSms } from '../services/sms.js'
import { param } from '../services/parametros.js'
import { env } from '../config/env.js'

export const auth = Router()

// 12 rondas en uso real; en pruebas automáticas se bajan solo para que la suite sea rápida.
const RONDAS_BCRYPT = env.prueba ? 4 : 12
// Hash de relleno para que un correo inexistente tarde lo mismo que uno real.
const HASH_RELLENO = bcrypt.hashSync('relleno-sin-uso', RONDAS_BCRYPT)

function iniciarSesion(req, usuarioId) {
  return new Promise((resolve, reject) => {
    // Nuevo id de sesión al autenticarse (evita fijación de sesión).
    req.session.regenerate((err) => {
      if (err) return reject(err)
      req.session.usuarioId = usuarioId
      req.session.save((e2) => (e2 ? reject(e2) : resolve()))
    })
  })
}

// Datos de la persona en sesión, con su perfil y suscripción.
export async function perfilCompleto(usuario) {
  const base = {
    id: usuario.id,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
    telefono_verificado: Boolean(usuario.telefono_verificado_en)
  }
  if (usuario.rol === 'negocio') {
    base.negocio = await una(pool,
      'SELECT id, nombre, giro, telefono_contacto, direccion, referencias, lat, lng FROM negocios WHERE usuario_id = ?', [usuario.id])
  } else if (usuario.rol === 'repartidor') {
    base.repartidor = await una(pool,
      `SELECT r.id, r.nombre, r.apellidos, r.estado_verificacion, r.disponible, r.ubicacion_en,
              v.tipo AS vehiculo_tipo, v.marca_modelo AS vehiculo_modelo, v.color AS vehiculo_color, v.placa AS vehiculo_placa
         FROM repartidores r LEFT JOIN vehiculos v ON v.repartidor_id = r.id AND v.activo = TRUE
        WHERE r.usuario_id = ?`, [usuario.id])
  }
  if (usuario.rol !== 'admin') base.suscripcion = await estadoSuscripcion(pool, usuario.id)
  return base
}

const esquemaRegistro = z.discriminatedUnion('rol', [
  z.object({
    rol: z.literal('negocio'),
    email: e.email, password: e.password, telefono: e.telefono,
    nombre: e.texto(120), giro: e.textoOpcional(60)
  }),
  z.object({
    rol: z.literal('repartidor'),
    email: e.email, password: e.password, telefono: e.telefono,
    nombre: e.texto(80), apellidos: e.textoOpcional(120)
  })
])

auth.post('/registro', limiteRegistro, validar(esquemaRegistro), async (req, res) => {
  const d = req.datos
  const hash = await bcrypt.hash(d.password, RONDAS_BCRYPT)
  let usuarioId
  try {
    usuarioId = await transaccion(async (conn) => {
      const [r] = await conn.execute(
        'INSERT INTO usuarios (email, telefono, password_hash, rol) VALUES (?, ?, ?, ?)',
        [d.email, d.telefono, hash, d.rol])
      if (d.rol === 'negocio') {
        await conn.execute('INSERT INTO negocios (usuario_id, nombre, giro, telefono_contacto) VALUES (?, ?, ?, ?)',
          [r.insertId, d.nombre, d.giro, d.telefono])
      } else {
        await conn.execute('INSERT INTO repartidores (usuario_id, nombre, apellidos) VALUES (?, ?, ?)',
          [r.insertId, d.nombre, d.apellidos])
      }
      await crearPrueba(conn, r.insertId, d.rol)
      await auditar(conn, { usuarioId: r.insertId, accion: 'usuario.registro', entidad: 'usuarios', entidadId: r.insertId, ip: req.ip, datos: { rol: d.rol } })
      return r.insertId
    })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      const campo = String(error.sqlMessage).includes('telefono') ? 'teléfono' : 'correo'
      throw conflicto(`Ese ${campo} ya está registrado`, 'YA_REGISTRADO')
    }
    throw error
  }
  await iniciarSesion(req, usuarioId)
  const usuario = await una(pool, 'SELECT * FROM usuarios WHERE id = ?', [usuarioId])
  res.status(201).json(await perfilCompleto(usuario))
})

auth.post('/login', limiteLogin, validar(z.object({ email: e.email, password: z.string().min(1).max(128) })), async (req, res) => {
  const { email, password } = req.datos
  const u = await una(pool, 'SELECT * FROM usuarios WHERE email = ?', [email])
  const ok = await bcrypt.compare(password, u?.password_hash ?? HASH_RELLENO)
  if (!u || !ok) {
    await auditar(pool, { usuarioId: u?.id ?? null, accion: 'login.fallido', ip: req.ip, datos: u ? null : { email } })
    throw noAutenticado('Correo o contraseña incorrectos')
  }
  if (u.estado !== 'activo') throw prohibido('Tu cuenta está suspendida. Contacta a soporte.', 'CUENTA_SUSPENDIDA')
  await iniciarSesion(req, u.id)
  await auditar(pool, { usuarioId: u.id, accion: 'login.ok', ip: req.ip })
  res.json(await perfilCompleto(u))
})

auth.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('dr.sid')
    res.status(204).end()
  })
})

auth.get('/yo', requiereSesion, async (req, res) => {
  res.json(await perfilCompleto(req.usuario))
})

auth.post('/password', requiereSesion,
  validar(z.object({ actual: z.string().min(1).max(128), nueva: e.password })), async (req, res) => {
    const u = await una(pool, 'SELECT password_hash FROM usuarios WHERE id = ?', [req.usuario.id])
    if (!(await bcrypt.compare(req.datos.actual, u.password_hash))) throw invalido('La contraseña actual no es correcta')
    await pool.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [await bcrypt.hash(req.datos.nueva, RONDAS_BCRYPT), req.usuario.id])
    // Cierra las demás sesiones de este usuario.
    await pool.execute("DELETE FROM sesiones WHERE session_id <> ? AND JSON_EXTRACT(data, '$.usuarioId') = ?", [req.sessionID, req.usuario.id])
    await auditar(pool, { usuarioId: req.usuario.id, accion: 'usuario.cambio_password', ip: req.ip })
    res.status(204).end()
  })

// ── Verificación del teléfono con código de un solo uso ──
auth.post('/telefono/enviar', requiereSesion, limiteOtpEnvio, async (req, res) => {
  if (req.usuario.telefono_verificado_en) return res.json({ verificado: true })
  const reciente = await una(pool,
    'SELECT id FROM codigos_verificacion WHERE usuario_id = ? AND creado_en > UTC_TIMESTAMP(3) - INTERVAL 60 SECOND', [req.usuario.id])
  if (reciente) throw new ErrorHttp(429, 'Espera un minuto antes de pedir otro código', 'ESPERA_OTP')

  const codigo = codigoNumerico(6)
  const minutos = await param('telefono.otp_vigencia_min')
  await pool.execute(
    `INSERT INTO codigos_verificacion (usuario_id, telefono, codigo_hash, expira_en)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3) + INTERVAL ? MINUTE)`,
    [req.usuario.id, req.usuario.telefono, hmac(`${req.usuario.id}:${codigo}`), minutos])
  await enviarSms(req.usuario.telefono, `Tu código de Delivery Royale es ${codigo}. Vence en ${minutos} min.`)
  res.status(202).json({ enviado: true, vence_en_min: minutos })
})

auth.post('/telefono/verificar', requiereSesion, limiteOtpVerificacion, validar(z.object({ codigo: e.pin })), async (req, res) => {
  const maxIntentos = await param('telefono.otp_max_intentos')
  const c = await una(pool,
    `SELECT id, codigo_hash, intentos FROM codigos_verificacion
      WHERE usuario_id = ? AND usado_en IS NULL AND expira_en > UTC_TIMESTAMP(3)
      ORDER BY id DESC LIMIT 1`, [req.usuario.id])
  if (!c || c.intentos >= maxIntentos) throw invalido('El código venció o superó los intentos. Pide uno nuevo.')
  if (!igualSeguro(c.codigo_hash, hmac(`${req.usuario.id}:${req.datos.codigo}`))) {
    await pool.execute('UPDATE codigos_verificacion SET intentos = intentos + 1 WHERE id = ?', [c.id])
    throw invalido(`Código incorrecto. Te quedan ${Math.max(0, maxIntentos - c.intentos - 1)} intento(s).`)
  }
  await pool.execute('UPDATE codigos_verificacion SET usado_en = UTC_TIMESTAMP(3) WHERE id = ?', [c.id])
  await pool.execute('UPDATE usuarios SET telefono_verificado_en = UTC_TIMESTAMP(3) WHERE id = ?', [req.usuario.id])
  await auditar(pool, { usuarioId: req.usuario.id, accion: 'telefono.verificado', ip: req.ip })
  res.json({ verificado: true })
})
