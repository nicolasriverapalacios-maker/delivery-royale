import { describe, it, expect } from 'vitest'
import { nuevoNegocio, nuevoRepartidor, datosPedido, alNorte, pinDe, pool, una } from './ayuda.js'
import { procesarRondasVencidas } from '../src/services/busqueda.js'

const vencerRonda = (id) => pool.execute('UPDATE pedidos SET ronda_vence_en = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?', [id])

describe('Búsqueda por rondas (2 km → 5 km → 10 km)', () => {
  it('amplía el radio cuando nadie acepta y termina en "sin repartidor"', async () => {
    const neg = await nuevoNegocio()
    const a4km = await nuevoRepartidor(alNorte(neg.base, 4))
    const a8km = await nuevoRepartidor(alNorte(neg.base, 8))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id

    let p = await una(pool, 'SELECT ronda, radio_km FROM pedidos WHERE id = ?', [id])
    expect(p).toEqual({ ronda: 1, radio_km: 2 })
    expect((await a4km.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)

    await vencerRonda(id)
    await procesarRondasVencidas()
    p = await una(pool, 'SELECT ronda, radio_km FROM pedidos WHERE id = ?', [id])
    expect(p).toEqual({ ronda: 2, radio_km: 5 })
    expect((await a4km.c.get('/api/repartidor/ofertas')).body).toHaveLength(1)
    expect((await a8km.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)

    await vencerRonda(id)
    await procesarRondasVencidas()
    expect((await a8km.c.get('/api/repartidor/ofertas')).body).toHaveLength(1)

    await vencerRonda(id)
    await procesarRondasVencidas()
    p = await una(pool, 'SELECT estado FROM pedidos WHERE id = ?', [id])
    expect(p.estado).toBe('sin_repartidor')
    expect((await a4km.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)  // se retiraron

    // Aceptar tarde no funciona
    expect((await a4km.c.post(`/api/repartidor/ofertas/${id}/aceptar`)).status).toBe(409)

    // El negocio relanza con más tarifa; no puede bajarla
    expect((await neg.c.post(`/api/negocio/pedidos/${id}/relanzar`).send({ tarifa: 20 })).status).toBe(400)
    const re = await neg.c.post(`/api/negocio/pedidos/${id}/relanzar`).send({ tarifa: 55 })
    expect(re.status).toBe(200)
    expect((await una(pool, 'SELECT estado, tarifa FROM pedidos WHERE id = ?', [id]))).toEqual({ estado: 'buscando', tarifa: 55 })
  })

  it('ignora repartidores con ubicación vieja o desconectados', async () => {
    const neg = await nuevoNegocio()
    const viejo = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const apagado = await nuevoRepartidor(alNorte(neg.base, 0.5))
    await pool.execute('UPDATE repartidores SET ubicacion_en = UTC_TIMESTAMP(3) - INTERVAL 1 HOUR WHERE id = ?', [viejo.repartidorId])
    await apagado.c.patch('/api/repartidor/disponibilidad').send({ disponible: false }).expect(200)
    const r = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(r.body.notificados).toBe(0)
  })

  it('el repartidor que rechaza no vuelve a recibir el pedido', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/rechazar`).expect(200)
    await vencerRonda(id)
    await procesarRondasVencidas()
    expect((await rep.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)
  })
})

describe('Cancelaciones y reasignaciones', () => {
  it('el repartidor cancela antes de recoger: vuelve a buscarse otro y su PIN deja de servir', async () => {
    const neg = await nuevoNegocio()
    const r1 = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const r2 = await nuevoRepartidor(alNorte(neg.base, 0.6))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await r1.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    const pinViejo = await pinDe(id, 'recoleccion')

    await r1.c.post(`/api/repartidor/servicio/${id}/cancelar`).send({ motivo: 'Se ponchó la llanta' }).expect(200)
    expect((await una(pool, 'SELECT estado, repartidor_id FROM pedidos WHERE id = ?', [id]))).toEqual({ estado: 'buscando', repartidor_id: null })
    expect((await r1.c.get('/api/repartidor/ofertas')).body).toHaveLength(0)        // no se le vuelve a ofrecer
    expect((await r2.c.get('/api/repartidor/ofertas')).body.map((o) => o.pedido_id)).toContain(id) // el otro sí

    await r2.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    const pinNuevo = await pinDe(id, 'recoleccion')
    if (pinNuevo !== pinViejo) {
      expect((await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: pinViejo })).status).toBe(400)
    }
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: pinNuevo }).expect(200)
  })

  it('el negocio reasigna si el repartidor no llega (solo tras el tiempo configurado)', async () => {
    const neg = await nuevoNegocio()
    const r1 = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await r1.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)

    const pronto = await neg.c.post(`/api/negocio/pedidos/${id}/reasignar`)
    expect(pronto.status).toBe(409)
    expect(pronto.body.codigo).toBe('MUY_PRONTO')

    await pool.execute('UPDATE pedidos SET asignado_en = UTC_TIMESTAMP(3) - INTERVAL 40 MINUTE WHERE id = ?', [id])
    await neg.c.post(`/api/negocio/pedidos/${id}/reasignar`).expect(200)
    expect((await una(pool, 'SELECT estado FROM pedidos WHERE id = ?', [id])).estado).toBe('buscando')
    const inc = await una(pool, `SELECT tipo FROM incidencias WHERE pedido_id = ?`, [id])
    expect(inc.tipo).toBe('no_llego')
    expect((await r1.c.get('/api/repartidor/servicio')).body).toBeNull()
  })

  it('el negocio cancela un pedido asignado: el repartidor queda libre', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${id}/cancelar`).send({ motivo: 'El cliente canceló' }).expect(200)
    expect((await rep.c.get('/api/repartidor/servicio')).body).toBeNull()
    // Y puede tomar otro pedido
    const otro = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${otro}/aceptar`).expect(200)
  })

  it('cliente no responde: no entregado → reintento → devolución', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: await pinDe(id, 'recoleccion') }).expect(200)

    await rep.c.post(`/api/repartidor/servicio/${id}/no-entregado`).send({ motivo: 'cliente_no_responde', detalle: 'Toqué 3 veces' }).expect(200)
    // Sigue siendo su servicio activo: tiene el paquete y debe devolverlo
    expect((await rep.c.get('/api/repartidor/servicio')).body.estado).toBe('no_entregado')

    await neg.c.post(`/api/negocio/pedidos/${id}/reintentar`).expect(200)
    await rep.c.post(`/api/repartidor/servicio/${id}/no-entregado`).send({ motivo: 'cliente_no_responde' }).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${id}/devolucion`).expect(200)
    expect((await una(pool, 'SELECT estado FROM pedidos WHERE id = ?', [id])).estado).toBe('devuelto')
    expect((await rep.c.get('/api/repartidor/servicio')).body).toBeNull()
    const n = await una(pool, `SELECT COUNT(*) AS n FROM incidencias WHERE pedido_id = ? AND tipo = 'cliente_no_responde'`, [id])
    expect(n.n).toBe(2)
  })
})
