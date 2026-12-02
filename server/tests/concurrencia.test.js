import { describe, it, expect } from 'vitest'
import { nuevoNegocio, nuevoRepartidor, datosPedido, alNorte, pool, una } from './ayuda.js'

describe('Asignación atómica: un pedido, varios repartidores, un ganador', () => {
  it('20 repartidores aceptan al mismo tiempo y solo 1 gana', async () => {
    const neg = await nuevoNegocio()
    const reps = []
    for (let i = 0; i < 20; i++) reps.push(await nuevoRepartidor(alNorte(neg.base, 0.5 + i * 0.05)))

    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    expect(creado.body.notificados).toBe(20)
    const id = creado.body.id

    // Todas las aceptaciones salen a la vez.
    const respuestas = await Promise.all(reps.map((r) => r.c.post(`/api/repartidor/ofertas/${id}/aceptar`)))
    const ganadores = respuestas.filter((r) => r.status === 200)
    const perdedores = respuestas.filter((r) => r.status === 409)
    expect(ganadores).toHaveLength(1)
    expect(perdedores).toHaveLength(19)
    expect(perdedores.every((r) => r.body.codigo === 'PEDIDO_NO_DISPONIBLE')).toBe(true)

    // La base de datos confirma un único ganador.
    const ganador = reps[respuestas.findIndex((r) => r.status === 200)]
    const p = await una(pool, 'SELECT estado, repartidor_id FROM pedidos WHERE id = ?', [id])
    expect(p.estado).toBe('asignado')
    expect(p.repartidor_id).toBe(ganador.repartidorId)
    const aceptadas = await una(pool, `SELECT COUNT(*) AS n FROM ofertas WHERE pedido_id = ? AND respuesta = 'aceptada'`, [id])
    expect(aceptadas.n).toBe(1)
    const eventos = await una(pool, `SELECT COUNT(*) AS n FROM eventos_pedido WHERE pedido_id = ? AND tipo = 'asignado'`, [id])
    expect(eventos.n).toBe(1)
  })

  it('el mismo repartidor no puede quedarse con dos pedidos a la vez', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const a = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const b = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const [ra, rb] = await Promise.all([
      rep.c.post(`/api/repartidor/ofertas/${a.body.id}/aceptar`),
      rep.c.post(`/api/repartidor/ofertas/${b.body.id}/aceptar`)
    ])
    const estados = [ra.status, rb.status].sort()
    expect(estados).toEqual([200, 409])
    expect([ra, rb].find((r) => r.status === 409).body.codigo).toBe('SERVICIO_ACTIVO')
    const activos = await una(pool, `SELECT COUNT(*) AS n FROM pedidos WHERE repartidor_id = ? AND estado = 'asignado'`, [rep.repartidorId])
    expect(activos.n).toBe(1)
  })

  it('un reintento con la misma Idempotency-Key devuelve la misma respuesta sin repetir la operación', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const creado = await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))
    const clave = `clave-${creado.body.id}-reintento`
    const r1 = await rep.c.post(`/api/repartidor/ofertas/${creado.body.id}/aceptar`).set('Idempotency-Key', clave)
    const r2 = await rep.c.post(`/api/repartidor/ofertas/${creado.body.id}/aceptar`).set('Idempotency-Key', clave)
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(r2.headers['idempotent-replay']).toBe('true')
    expect(r2.body).toEqual(r1.body)
    const eventos = await una(pool, `SELECT COUNT(*) AS n FROM eventos_pedido WHERE pedido_id = ? AND tipo = 'asignado'`, [creado.body.id])
    expect(eventos.n).toBe(1)
  })

  it('crear el mismo pedido dos veces con la misma clave no lo duplica', async () => {
    const neg = await nuevoNegocio()
    const datos = datosPedido(neg.base)
    const clave = `crear-${datos.folio_externo}`
    const [r1, r2] = await Promise.all([
      neg.c.post('/api/negocio/pedidos').set('Idempotency-Key', clave).send(datos),
      neg.c.post('/api/negocio/pedidos').set('Idempotency-Key', clave).send(datos)
    ])
    expect([r1.status, r2.status].filter((s) => s === 201)).toHaveLength(1)
    const n = await una(pool, 'SELECT COUNT(*) AS n FROM pedidos WHERE negocio_id = ?', [neg.negocioId])
    expect(n.n).toBe(1)
  })
})
