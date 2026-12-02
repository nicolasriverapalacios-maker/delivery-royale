import { Server } from 'socket.io'
import { env } from '../config/env.js'
import { middlewareSesion } from '../config/sesion.js'
import { pool, una } from '../db/pool.js'
import { bus } from '../lib/bus.js'
import { resolverToken } from '../services/seguimiento.js'

// Tiempo real con Socket.IO.
//
// Regla de seguridad: por el socket SOLO viajan avisos ("el pedido 12 cambió"), nunca datos del pedido.
// Al recibir un aviso, la pantalla vuelve a pedir la información por la API REST, que es la que
// comprueba permisos. Así el socket no abre un segundo camino para filtrar información.
//
// Salas:
//   u:<usuarioId>   cada persona con sesión        (ofertas, suspensión)
//   n:<negocioId>   el negocio                     (sus pedidos)
//   r:<repartidorId> el repartidor                 (su servicio)
//   admin           administradores                (todo, como avisos)
//   s:<pedidoId>    clientes con un enlace válido  (su pedido)

const MAX_SEGUIMIENTOS_POR_SOCKET = 5

export function iniciarTiempoReal(servidorHttp) {
  const io = new Server(servidorHttp, {
    serveClient: false,
    cors: { origin: env.clientOrigin, credentials: true },
    // Los WebSocket no están cubiertos por CORS: se valida el origen explícitamente
    // para evitar que otra página abra un socket con la cookie de la persona.
    allowRequest: (req, cb) => {
      const origen = req.headers.origin
      cb(null, !origen || origen === env.clientOrigin)
    }
  })

  // Misma sesión que la API (cookie dr.sid).
  io.engine.use(middlewareSesion)

  io.use(async (socket, next) => {
    try {
      const id = socket.request.session?.usuarioId
      if (id) {
        const u = await una(pool, 'SELECT id, rol, estado FROM usuarios WHERE id = ?', [id])
        if (u?.estado === 'activo') socket.data.usuario = u
      }
      next()
    } catch (error) {
      next(error)
    }
  })

  io.on('connection', async (socket) => {
    const u = socket.data.usuario
    if (u) {
      socket.join(`u:${u.id}`)
      if (u.rol === 'admin') socket.join('admin')
      if (u.rol === 'negocio') {
        const n = await una(pool, 'SELECT id FROM negocios WHERE usuario_id = ?', [u.id])
        if (n) socket.join(`n:${n.id}`)
      }
      if (u.rol === 'repartidor') {
        const r = await una(pool, 'SELECT id FROM repartidores WHERE usuario_id = ?', [u.id])
        if (r) socket.join(`r:${r.id}`)
      }
    }
    socket.emit('listo', { autenticado: Boolean(u) })

    // El cliente (sin cuenta) se suscribe a su pedido con el token de su enlace.
    socket.data.seguimientos = 0
    socket.on('seguir', async (token, ack) => {
      const responder = typeof ack === 'function' ? ack : () => {}
      if (socket.data.seguimientos >= MAX_SEGUIMIENTOS_POR_SOCKET) return responder({ ok: false, codigo: 'DEMASIADOS' })
      socket.data.seguimientos++
      try {
        const pedidoId = await resolverToken(token)
        socket.join(`s:${pedidoId}`)
        responder({ ok: true })
      } catch (error) {
        responder({ ok: false, codigo: error.codigo ?? 'ENLACE_INVALIDO' })
      }
    })
  })

  conectarBus(io)
  return io
}

async function negocioDe(pedidoId) {
  const p = await una(pool, 'SELECT negocio_id FROM pedidos WHERE id = ?', [pedidoId])
  return p?.negocio_id
}

function conectarBus(io) {
  const seguro = (fn) => (datos) => Promise.resolve(fn(datos)).catch((e) => console.error('[tiempo real]', e.message))

  bus.on('pedido.actualizado', seguro(async ({ pedidoId, negocioId, repartidorId, tipo }) => {
    const aviso = { pedidoId, tipo }
    const n = negocioId ?? (await negocioDe(pedidoId))
    let salas = io.to(`s:${pedidoId}`).to('admin')
    if (n) salas = salas.to(`n:${n}`)
    if (repartidorId) salas = salas.to(`r:${repartidorId}`)
    salas.emit('pedido', aviso)
  }))

  bus.on('oferta.nueva', seguro(({ pedidoId, usuarioId }) => io.to(`u:${usuarioId}`).emit('oferta', { pedidoId })))
  bus.on('oferta.perdida', seguro(({ pedidoId, usuarioId }) => io.to(`u:${usuarioId}`).emit('oferta_retirada', { pedidoId, motivo: 'perdida' })))
  bus.on('oferta.retirada', seguro(({ pedidoId, usuarioId }) => io.to(`u:${usuarioId}`).emit('oferta_retirada', { pedidoId, motivo: 'retirada' })))

  bus.on('ubicacion', seguro(({ pedidoId, negocioId }) => {
    io.to(`n:${negocioId}`).to(`s:${pedidoId}`).to('admin').emit('ubicacion', { pedidoId })
  }))

  bus.on('incidencia.nueva', seguro(async ({ pedidoId, incidenciaId }) => {
    const n = await negocioDe(pedidoId)
    io.to('admin').emit('incidencia', { incidenciaId, pedidoId })
    if (n) io.to(`n:${n}`).emit('pedido', { pedidoId, tipo: 'incidencia' })
  }))

  // Suspensión: se cortan sus conexiones abiertas.
  bus.on('usuario.suspendido', seguro(({ usuarioId }) => io.in(`u:${usuarioId}`).disconnectSockets(true)))

  // Enlace regenerado: quien seguía con el enlace anterior deja de recibir avisos.
  bus.on('enlace.revocado', seguro(({ pedidoId }) => {
    io.to(`s:${pedidoId}`).emit('enlace_revocado', { pedidoId })
    io.in(`s:${pedidoId}`).socketsLeave(`s:${pedidoId}`)
  }))
}
