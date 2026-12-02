import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { app, nuevoNegocio, nuevoRepartidor, datosPedido, alNorte, pinDe, tokenDe, pool, una } from './ayuda.js'

const ver = (token) => request(app).get(`/api/seguimiento/${token}`)

describe('Recorrido completo de una entrega', () => {
  it('negocio publica → repartidor acepta → recolección con PIN → seguimiento → entrega con PIN → liquidación', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 1))   // a 1 km: entra en la ronda 1 (2 km)
    const lejano = await nuevoRepartidor(alNorte(neg.base, 4)) // a 4 km: NO entra en la ronda 1

    // 1. El negocio publica la solicitud
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(creado.status).toBe(201)
    expect(creado.body.estado).toBe('buscando')
    expect(creado.body.notificados).toBe(1)
    const pedidoId = creado.body.id
    const token = tokenDe(creado.body.enlace_seguimiento)

    // 2. El cliente abre su enlace: ve el estado, pero no hay repartidor aún
    let vista = await ver(token)
    expect(vista.status).toBe(200)
    expect(vista.body.estado).toBe('buscando')
    expect(vista.body.repartidor).toBeNull()
    expect(vista.body.pin_entrega).toMatch(/^\d{6}$/)
    expect(JSON.stringify(vista.body)).not.toContain('9981234567')   // no expone el teléfono del destinatario

    // 3. Ofertas: el cercano la recibe; el lejano no; sin dirección exacta del cliente antes de aceptar
    const ofertas = await rep.c.get('/api/repartidor/ofertas')
    expect(ofertas.body).toHaveLength(1)
    expect(ofertas.body[0]).not.toHaveProperty('entrega_direccion')
    expect((await lejano.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)

    // 4. Acepta
    const acepta = await rep.c.post(`/api/repartidor/ofertas/${pedidoId}/aceptar`).set('Idempotency-Key', `acepta-${pedidoId}`)
    expect(acepta.status).toBe(200)
    expect(acepta.body.estado).toBe('asignado')

    // 5. El repartidor ve el PIN de recolección; el negocio NO lo ve
    const servicio = await rep.c.get('/api/repartidor/servicio')
    expect(servicio.body.estado).toBe('asignado')
    expect(servicio.body.pin_recoleccion).toMatch(/^\d{6}$/)
    const detalleNeg = await neg.c.get(`/api/negocio/pedidos/${pedidoId}`)
    expect(detalleNeg.body.pedido.estado).toBe('asignado')
    expect(detalleNeg.body.repartidor.nombre).toBe('PRUEBA Rep')
    expect(JSON.stringify(detalleNeg.body)).not.toContain(servicio.body.pin_recoleccion)

    vista = await ver(token)
    expect(vista.body.estado).toBe('asignado')
    expect(vista.body.repartidor.nombre).toBe('PRUEBA')
    expect(vista.body.repartidor).not.toHaveProperty('telefono')

    // 6. Recolección: PIN incorrecto se rechaza y cuenta el intento; el correcto avanza
    const incorrecto = servicio.body.pin_recoleccion === '000000' ? '111111' : '000000'
    const mal = await neg.c.post(`/api/negocio/pedidos/${pedidoId}/recoleccion`).send({ pin: incorrecto })
    expect(mal.status).toBe(400)
    expect(mal.body.detalles.intentos_restantes).toBe(4)
    await neg.c.post(`/api/negocio/pedidos/${pedidoId}/recoleccion`).send({ pin: servicio.body.pin_recoleccion }).expect(200)

    // 7. En camino: el repartidor comparte ubicación y el cliente la ve con ETA
    await rep.c.post('/api/repartidor/ubicacion').send({ lat: neg.base.lat + 0.01, lng: neg.base.lng, precision_m: 8 }).expect(202)
    vista = await ver(token)
    expect(vista.body.estado).toBe('en_camino')
    expect(vista.body.ubicacion.lat).toBeCloseTo(neg.base.lat + 0.01, 4)
    expect(vista.body.eta_min).toBeGreaterThan(0)

    // 8. Entrega con el PIN que tiene el cliente
    const pinEntrega = vista.body.pin_entrega
    expect(pinEntrega).toBe(await pinDe(pedidoId, 'entrega'))
    await rep.c.post(`/api/repartidor/servicio/${pedidoId}/entrega`).send({ pin: pinEntrega === '999999' ? '000000' : '999999' }).expect(400)
    await rep.c.post(`/api/repartidor/servicio/${pedidoId}/entrega`).send({ pin: pinEntrega }).expect(200)

    vista = await ver(token)
    expect(vista.body.estado).toBe('entregado')
    expect(vista.body.ubicacion).toBeNull()      // ya no se comparte la ubicación
    expect(vista.body.pin_entrega).toBeNull()
    const enlace = await una(pool, 'SELECT expira_en FROM enlaces_seguimiento WHERE pedido_id = ? AND revocado_en IS NULL', [pedidoId])
    expect(enlace.expira_en).not.toBeNull()       // el enlace ya tiene fecha de caducidad

    // 9. Liquidación: el repartidor reporta que le pagaron y el negocio confirma
    const liq = (await rep.c.get('/api/repartidor/liquidaciones')).body[0]
    expect(liq.estado).toBe('pendiente')
    expect(Number(liq.monto_mxn)).toBe(40)
    await rep.c.post(`/api/repartidor/liquidaciones/${liq.id}/reportar-pago`).send({ metodo: 'efectivo' }).expect(200)
    await neg.c.post(`/api/negocio/liquidaciones/${liq.id}/confirmar`).send({}).expect(200)
    const ganancias = (await rep.c.get('/api/repartidor/ganancias')).body
    expect(Number(ganancias.cobrado)).toBe(40)

    // 10. Historial de eventos completo y en orden
    const eventos = (await neg.c.get(`/api/negocio/pedidos/${pedidoId}`)).body.eventos.map((e) => e.tipo)
    expect(eventos).toEqual(['creado', 'asignado', 'pin_incorrecto', 'en_camino', 'pin_incorrecto', 'entregado'])

    // Ya sin servicio activo, el repartidor queda libre
    expect((await rep.c.get('/api/repartidor/servicio')).body).toBeNull()
  })

  it('el cliente puede reportar un problema desde su enlace', async () => {
    const neg = await nuevoNegocio()
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const token = tokenDe(creado.body.enlace_seguimiento)
    const r = await request(app).post(`/api/seguimiento/${token}/incidencias`).set('x-dr-csrf', '1')
      .send({ tipo: 'no_recibido', descripcion: 'No me ha llegado nada' })
    expect(r.status).toBe(201)
    const inc = (await neg.c.get('/api/negocio/incidencias')).body
    expect(inc[0].reportado_por_tipo).toBe('cliente')
  })

  it('el negocio puede regenerar el enlace y el anterior deja de funcionar', async () => {
    const neg = await nuevoNegocio()
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const viejo = tokenDe(creado.body.enlace_seguimiento)
    const nuevo = await neg.c.post(`/api/negocio/pedidos/${creado.body.id}/enlace`)
    expect(nuevo.status).toBe(200)
    expect((await ver(viejo)).status).toBe(404)
    expect((await ver(tokenDe(nuevo.body.url))).status).toBe(200)
  })

  it('un enlace caducado responde 410 y uno inventado 404', async () => {
    const neg = await nuevoNegocio()
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const token = tokenDe(creado.body.enlace_seguimiento)
    await pool.execute('UPDATE enlaces_seguimiento SET expira_en = UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE WHERE pedido_id = ?', [creado.body.id])
    expect((await ver(token)).status).toBe(410)
    expect((await ver('x'.repeat(43))).status).toBe(404)
    expect((await ver('corto')).status).toBe(404)
  })
})
