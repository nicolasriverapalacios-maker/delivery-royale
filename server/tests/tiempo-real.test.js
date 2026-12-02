import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import http from 'node:http'
import { io as conectar } from 'socket.io-client'
import { app, nuevoNegocio, nuevoRepartidor, nuevoAdmin, datosPedido, alNorte, pinDe, tokenDe, pool } from './ayuda.js'
import { iniciarTiempoReal } from '../src/realtime/socket.js'
import { vigilarServicios } from '../src/services/vigilancia.js'
import { env } from '../src/config/env.js'

let servidor, url
const sockets = []

beforeAll(async () => {
  servidor = http.createServer(app)
  iniciarTiempoReal(servidor)
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${servidor.address().port}`
})
afterAll(async () => {
  sockets.forEach((s) => s.close())
  await new Promise((r) => servidor.close(r))
})

// Abre un socket (con o sin cookie de sesión) y espera a que el servidor lo registre en sus salas.
async function socket({ cookie, origen = env.clientOrigin } = {}) {
  const s = conectar(url, {
    transports: ['websocket'], reconnection: false, forceNew: true,
    extraHeaders: { ...(cookie ? { cookie } : {}), ...(origen ? { origin: origen } : {}) }
  })
  sockets.push(s)
  await new Promise((resolve, reject) => {
    s.once('listo', resolve)
    s.once('connect_error', reject)
  })
  return s
}

function esperar(s, evento, filtro = () => true, ms = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { s.off(evento, oir); reject(new Error(`No llegó "${evento}"`)) }, ms)
    function oir(datos) {
      if (!filtro(datos)) return
      clearTimeout(t); s.off(evento, oir); resolve(datos)
    }
    s.on(evento, oir)
  })
}

// Junta todo lo que llegue de un evento durante `ms`.
function recolectar(s, evento, ms = 800) {
  const lista = []
  const oir = (d) => lista.push(d)
  s.on(evento, oir)
  return new Promise((r) => setTimeout(() => { s.off(evento, oir); r(lista) }, ms))
}

describe('Tiempo real: avisos a quien corresponde', () => {
  it('el repartidor cercano recibe la oferta; el negocio ve la asignación; otro negocio no ve nada', async () => {
    const neg = await nuevoNegocio()
    const otro = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const perdedor = await nuevoRepartidor(alNorte(neg.base, 0.6))
    const [sNeg, sOtro, sRep, sPerdedor] = await Promise.all([
      socket({ cookie: neg.cookie }), socket({ cookie: otro.cookie }), socket({ cookie: rep.cookie }), socket({ cookie: perdedor.cookie })])

    const oferta = esperar(sRep, 'oferta')
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    expect((await oferta).pedidoId).toBe(id)

    const avisoNeg = esperar(sNeg, 'pedido', (d) => d.pedidoId === id && d.tipo === 'asignado')
    const avisoPerdida = esperar(sPerdedor, 'oferta_retirada', (d) => d.pedidoId === id)
    const ajenos = recolectar(sOtro, 'pedido')
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await avisoNeg
    expect((await avisoPerdida).motivo).toBe('perdida')
    expect(await ajenos).toHaveLength(0)
  })

  it('los avisos no llevan datos del pedido, solo qué cambió', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const sNeg = await socket({ cookie: neg.cookie })
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    const aviso = esperar(sNeg, 'pedido', (d) => d.pedidoId === id && d.tipo === 'asignado')
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    expect(Object.keys(await aviso).sort()).toEqual(['pedidoId', 'tipo'])
  })

  it('el cliente se suscribe con su enlace y recibe avisos de SU pedido', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const creado = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body
    const otro = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body
    const sCliente = await socket()

    expect(await sCliente.emitWithAck('seguir', tokenDe(creado.enlace_seguimiento))).toEqual({ ok: true })
    expect((await sCliente.emitWithAck('seguir', 'x'.repeat(43))).ok).toBe(false)

    const avisos = recolectar(sCliente, 'pedido', 1500)
    await rep.c.post(`/api/repartidor/ofertas/${creado.id}/aceptar`).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${creado.id}/recoleccion`).send({ pin: await pinDe(creado.id, 'recoleccion') }).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${otro.id}/cancelar`).send({ motivo: 'prueba' }).expect(200)
    await rep.c.post('/api/repartidor/ubicacion').send({ lat: neg.base.lat, lng: neg.base.lng }).expect(202)
    const recibidos = await avisos
    expect(recibidos.map((a) => a.tipo)).toEqual(['asignado', 'en_camino'])
    expect(recibidos.every((a) => a.pedidoId === creado.id)).toBe(true)  // nada del otro pedido
  })

  it('al regenerar el enlace, quien tenía el anterior deja de recibir avisos', async () => {
    const neg = await nuevoNegocio()
    const creado = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body
    const sCliente = await socket()
    await sCliente.emitWithAck('seguir', tokenDe(creado.enlace_seguimiento))
    const revocado = esperar(sCliente, 'enlace_revocado')
    await neg.c.post(`/api/negocio/pedidos/${creado.id}/enlace`).expect(200)
    await revocado
    const despues = recolectar(sCliente, 'pedido')
    await neg.c.post(`/api/negocio/pedidos/${creado.id}/cancelar`).send({ motivo: 'prueba' }).expect(200)
    expect(await despues).toHaveLength(0)
  })

  it('un socket sin sesión no recibe avisos de negocios ni ofertas', async () => {
    const neg = await nuevoNegocio()
    await nuevoRepartidor(alNorte(neg.base, 0.5))
    const anonimo = await socket()
    const pedidos = recolectar(anonimo, 'pedido')
    const ofertas = recolectar(anonimo, 'oferta')
    await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(await pedidos).toHaveLength(0)
    expect(await ofertas).toHaveLength(0)
  })

  it('rechaza conexiones desde otro origen (secuestro de WebSocket entre sitios)', async () => {
    const neg = await nuevoNegocio()
    await expect(socket({ cookie: neg.cookie, origen: 'https://sitio-malicioso.example' })).rejects.toThrow()
  })

  it('al suspender una cuenta se cortan sus conexiones abiertas', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    const sNeg = await socket({ cookie: neg.cookie })
    const cortado = new Promise((r) => sNeg.once('disconnect', r))
    await adm.c.patch(`/api/admin/usuarios/${neg.usuarioId}/estado`).send({ estado: 'suspendido', motivo: 'prueba' }).expect(200)
    expect(await cortado).toBe('io server disconnect')
  })
})

describe('Vigilancia de servicios', () => {
  it('avisa una sola vez cuando el repartidor no llega a tiempo', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const sNeg = await socket({ cookie: neg.cookie })
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await pool.execute('UPDATE pedidos SET asignado_en = UTC_TIMESTAMP(3) - INTERVAL 40 MINUTE WHERE id = ?', [id])

    const aviso = esperar(sNeg, 'pedido', (d) => d.pedidoId === id && d.tipo === 'alerta_retraso')
    await vigilarServicios()
    await aviso
    await vigilarServicios()
    const [ev] = await pool.execute(`SELECT COUNT(*) AS n FROM eventos_pedido WHERE pedido_id = ? AND tipo = 'alerta_retraso'`, [id])
    expect(ev[0].n).toBe(1)
  })

  it('avisa si el repartidor deja de enviar ubicación con el paquete en camino', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: await pinDe(id, 'recoleccion') }).expect(200)
    await pool.execute('UPDATE repartidores SET ubicacion_en = UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE WHERE id = ?', [rep.repartidorId])
    await pool.execute('UPDATE pedidos SET recogido_en = UTC_TIMESTAMP(3) - INTERVAL 31 MINUTE WHERE id = ?', [id])

    const avisos = await vigilarServicios()
    expect(avisos.find((a) => a.pedidoId === id)?.tipo).toBe('senal_perdida')
    expect((await vigilarServicios()).find((a) => a.pedidoId === id)).toBeUndefined()

    // Línea de tiempo: alerta hace 25 min → vuelve la señal hace 20 min → se pierde otra vez. Debe haber una nueva alerta.
    // Modificar el historial solo es posible en modo mantenimiento explícito (ver database/endurecimiento).
    const conn = await pool.getConnection()
    try {
      await conn.query('SET @dr_mantenimiento = 1')
      await conn.execute(`UPDATE eventos_pedido SET creado_en = UTC_TIMESTAMP(3) - INTERVAL 25 MINUTE WHERE pedido_id = ? AND tipo = 'senal_perdida'`, [id])
    } finally {
      await conn.query('SET @dr_mantenimiento = NULL')
      conn.release()
    }
    await pool.execute('UPDATE repartidores SET ubicacion_en = UTC_TIMESTAMP(3) - INTERVAL 20 MINUTE WHERE id = ?', [rep.repartidorId])
    expect((await vigilarServicios()).find((a) => a.pedidoId === id)?.tipo).toBe('senal_perdida')
  })
})
