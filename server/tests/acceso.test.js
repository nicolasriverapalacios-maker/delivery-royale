import { describe, it, expect, beforeAll } from 'vitest'
import request from 'supertest'
import { app, cliente, nuevoNegocio, nuevoRepartidor, nuevoAdmin, datosPedido, alNorte, pinDe, pool, una } from './ayuda.js'

describe('Control de acceso por rol y por dueño', () => {
  let negA, negB, rep, intruso, pedidoId

  beforeAll(async () => {
    negA = await nuevoNegocio()
    negB = await nuevoNegocio(negA.base)
    rep = await nuevoRepartidor(alNorte(negA.base, 0.5))
    intruso = await nuevoRepartidor(alNorte(negA.base, 30))   // fuera de cualquier radio: nunca recibe la oferta
    pedidoId = (await negA.c.post('/api/negocio/pedidos').send(datosPedido(negA.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${pedidoId}/aceptar`).expect(200)
  })

  it('sin sesión: 401', async () => {
    expect((await request(app).get('/api/negocio/pedidos')).status).toBe(401)
    expect((await request(app).get('/api/repartidor/servicio')).status).toBe(401)
    expect((await request(app).get('/api/admin/resumen')).status).toBe(401)
  })

  it('un rol no entra a los módulos de otro: 403', async () => {
    expect((await negA.c.get('/api/repartidor/servicio')).status).toBe(403)
    expect((await rep.c.get('/api/negocio/pedidos')).status).toBe(403)
    expect((await negA.c.get('/api/admin/resumen')).status).toBe(403)
    expect((await rep.c.get('/api/admin/usuarios')).status).toBe(403)
  })

  it('un negocio no ve ni modifica pedidos de otro negocio (404, no revela que existen)', async () => {
    expect((await negB.c.get(`/api/negocio/pedidos/${pedidoId}`)).status).toBe(404)
    expect((await negB.c.post(`/api/negocio/pedidos/${pedidoId}/cancelar`).send({ motivo: 'intento' })).status).toBe(404)
    const pin = await pinDe(pedidoId, 'recoleccion')
    expect((await negB.c.post(`/api/negocio/pedidos/${pedidoId}/recoleccion`).send({ pin })).status).toBe(404)
    expect((await negB.c.post(`/api/negocio/pedidos/${pedidoId}/enlace`)).status).toBe(404)
    const lista = (await negB.c.get('/api/negocio/pedidos')).body.pedidos
    expect(lista.find((p) => p.id === pedidoId)).toBeUndefined()
    expect((await una(pool, 'SELECT estado FROM pedidos WHERE id = ?', [pedidoId])).estado).toBe('asignado')
  })

  it('un repartidor no asignado no puede operar el pedido', async () => {
    expect((await intruso.c.post(`/api/repartidor/ofertas/${pedidoId}/aceptar`)).status).toBe(404)
    const pin = await pinDe(pedidoId, 'entrega')
    expect((await intruso.c.post(`/api/repartidor/servicio/${pedidoId}/entrega`).send({ pin })).status).toBe(404)
    expect((await intruso.c.post(`/api/repartidor/servicio/${pedidoId}/cancelar`).send({ motivo: 'x' })).status).toBe(404)
    expect((await intruso.c.post(`/api/repartidor/pedidos/${pedidoId}/incidencias`).send({ tipo: 'otro', descripcion: 'intento' })).status).toBe(404)
  })

  it('no se puede entregar sin haber recolectado (transición inválida)', async () => {
    const pin = await pinDe(pedidoId, 'entrega')
    const r = await rep.c.post(`/api/repartidor/servicio/${pedidoId}/entrega`).send({ pin })
    expect(r.status).toBe(409)
  })

  it('un repartidor sin verificar no puede activarse ni aceptar', async () => {
    const nuevo = await nuevoRepartidor(alNorte(negA.base, 0.2), { aprobar: false, disponible: false })
    const r = await nuevo.c.patch('/api/repartidor/disponibilidad').send({ disponible: true })
    expect(r.status).toBe(403)
    expect(r.body.codigo).toBe('NO_VERIFICADO')
  })

  it('el negocio no puede cancelar después de la recolección', async () => {
    const neg = await nuevoNegocio()
    const r2 = await nuevoRepartidor(alNorte(neg.base, 0.3))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await r2.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: await pinDe(id, 'recoleccion') }).expect(200)
    const c = await neg.c.post(`/api/negocio/pedidos/${id}/cancelar`).send({ motivo: 'me arrepentí' })
    expect(c.status).toBe(409)
    expect(c.body.codigo).toBe('NO_CANCELABLE')
  })

  it('suscripción vencida: el negocio no puede publicar pedidos (402)', async () => {
    const neg = await nuevoNegocio()
    await pool.execute(`UPDATE suscripciones SET periodo_fin = UTC_TIMESTAMP(3) - INTERVAL 30 DAY WHERE usuario_id = ?`, [neg.usuarioId])
    const r = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(r.status).toBe(402)
    expect(r.body.codigo).toBe('SUSCRIPCION_VENCIDA')
  })

  it('suscripción vencida: el repartidor no recibe ofertas', async () => {
    const neg = await nuevoNegocio()
    const r3 = await nuevoRepartidor(alNorte(neg.base, 0.3))
    await pool.execute(`UPDATE suscripciones SET periodo_fin = UTC_TIMESTAMP(3) - INTERVAL 30 DAY WHERE usuario_id = ?`, [r3.usuarioId])
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(creado.body.notificados).toBe(0)
  })

  it('el teléfono sin verificar impide publicar', async () => {
    const neg = await nuevoNegocio()
    await pool.execute('UPDATE usuarios SET telefono_verificado_en = NULL WHERE id = ?', [neg.usuarioId])
    const r = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(r.status).toBe(403)
    expect(r.body.codigo).toBe('TELEFONO_NO_VERIFICADO')
  })
})

describe('PIN: intentos, bloqueo y vencimiento', () => {
  it('5 intentos fallidos bloquean el PIN, abren una incidencia y el admin puede regenerarlo', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.3))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    const real = await pinDe(id, 'recoleccion')
    const falso = real === '123456' ? '654321' : '123456'
    for (let i = 0; i < 4; i++) {
      expect((await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: falso })).status).toBe(400)
    }
    const quinto = await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: falso })
    expect(quinto.status).toBe(423)
    expect(quinto.body.codigo).toBe('PIN_BLOQUEADO')
    // Bloqueado: ni el correcto funciona
    expect((await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: real })).status).toBe(423)
    const inc = await una(pool, `SELECT tipo, reportado_por_tipo FROM incidencias WHERE pedido_id = ?`, [id])
    expect(inc).toEqual({ tipo: 'pin_bloqueado', reportado_por_tipo: 'sistema' })

    const adm = await nuevoAdmin()
    await adm.c.post(`/api/admin/pedidos/${id}/pins/recoleccion/regenerar`).expect(200)
    const nuevo = await pinDe(id, 'recoleccion')
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: nuevo }).expect(200)
  })

  it('un PIN vencido se rechaza', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.3))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    await pool.execute(`UPDATE pins SET expira_en = UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE WHERE pedido_id = ? AND tipo = 'recoleccion'`, [id])
    const r = await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: await pinDe(id, 'recoleccion') })
    expect(r.status).toBe(400)
    expect(r.body.codigo).toBe('PIN_VENCIDO')
  })

  it('los PIN se guardan cifrados y no aparecen en la auditoría ni en los eventos', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.3))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    const pin = await pinDe(id, 'recoleccion')
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin }).expect(200)
    const fila = await una(pool, `SELECT pin_cifrado FROM pins WHERE pedido_id = ? AND tipo = 'recoleccion'`, [id])
    expect(fila.pin_cifrado).not.toContain(pin)
    const [ev] = await pool.execute('SELECT datos FROM eventos_pedido WHERE pedido_id = ?', [id])
    const [au] = await pool.execute(`SELECT datos FROM auditoria WHERE entidad = 'pedidos' AND entidad_id = ?`, [id])
    expect(JSON.stringify([ev, au])).not.toContain(pin)
  })
})

describe('Peticiones malformadas', () => {
  it('valida los datos del pedido en el servidor', async () => {
    const neg = await nuevoNegocio()
    const base = datosPedido(neg.base)
    expect((await neg.c.post('/api/negocio/pedidos').send({ ...base, tarifa: -5 })).status).toBe(400)
    expect((await neg.c.post('/api/negocio/pedidos').send({ ...base, tarifa: 999999 })).status).toBe(400)
    expect((await neg.c.post('/api/negocio/pedidos').send({ ...base, entrega: { ...base.entrega, lat: 200 } })).status).toBe(400)
    expect((await neg.c.post('/api/negocio/pedidos').send({ ...base, folio_externo: '' })).status).toBe(400)
    const dup = await neg.c.post('/api/negocio/pedidos').send(base)
    expect(dup.status).toBe(201)
    expect((await neg.c.post('/api/negocio/pedidos').send(base)).body.codigo).toBe('FOLIO_DUPLICADO')
  })

  it('JSON inválido e identificadores inválidos', async () => {
    const neg = await nuevoNegocio()
    const r = await neg.c.post('/api/negocio/pedidos').set('Content-Type', 'application/json').send('{malo')
    expect(r.status).toBe(400)
    expect((await neg.c.get('/api/negocio/pedidos/abc')).status).toBe(400)
    expect((await cliente().get('/api/no-existe')).status).toBe(404)
  })
})
