import { describe, it, expect } from 'vitest'
import { nuevoAdmin, nuevoNegocio, nuevoRepartidor, alNorte, datosPedido, pool, una } from './ayuda.js'

describe('Administración', () => {
  it('suspende una cuenta: se cierran sus sesiones y queda auditado', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    await adm.c.patch(`/api/admin/usuarios/${neg.usuarioId}/estado`).send({ estado: 'suspendido', motivo: 'Reportes de fraude' }).expect(200)
    expect((await neg.c.get('/api/negocio/pedidos')).status).toBe(401)
    const a = await una(pool, `SELECT accion, datos FROM auditoria WHERE entidad = 'usuarios' AND entidad_id = ? ORDER BY id DESC LIMIT 1`, [neg.usuarioId])
    expect(a.accion).toBe('admin.usuario_suspendido')
    expect(a.datos.motivo).toBe('Reportes de fraude')
  })

  it('no puede suspenderse a sí mismo', async () => {
    const adm = await nuevoAdmin()
    const yo = (await adm.c.get('/api/auth/yo')).body
    expect((await adm.c.patch(`/api/admin/usuarios/${yo.id}/estado`).send({ estado: 'suspendido', motivo: 'x' })).status).toBe(409)
  })

  it('aprueba a un repartidor solo con documentos revisados y vehículo', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5), { aprobar: false, disponible: false })
    await pool.execute(`INSERT INTO verificaciones (repartidor_id, tipo_documento, archivo_ruta, mime) VALUES (?, 'identificacion', 'x.jpg', 'image/jpeg')`, [rep.repartidorId])
    const pendiente = await adm.c.patch(`/api/admin/repartidores/${rep.repartidorId}/verificacion`).send({ estado: 'aprobado' })
    expect(pendiente.body.codigo).toBe('DOCUMENTOS_PENDIENTES')
    const doc = await una(pool, 'SELECT id FROM verificaciones WHERE repartidor_id = ?', [rep.repartidorId])
    await adm.c.patch(`/api/admin/documentos/${doc.id}`).send({ estado: 'aprobado' }).expect(200)
    await adm.c.patch(`/api/admin/repartidores/${rep.repartidorId}/verificacion`).send({ estado: 'aprobado' }).expect(200)
    await rep.c.patch('/api/repartidor/disponibilidad').send({ disponible: true }).expect(200)
  })

  it('registra un pago manual: extiende la suscripción y queda marcado como manual', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    const r = await adm.c.post(`/api/admin/usuarios/${neg.usuarioId}/pagos-manuales`).send({ meses: 1, nota: 'Transferencia ref 123' })
    expect(r.status).toBe(201)
    const s = (await neg.c.get('/api/negocio/suscripcion')).body
    expect(s.estado).toBe('activa')
    expect(s.pagos[0]).toMatchObject({ proveedor: 'manual', estado: 'aprobado', monto_mxn: 299 })
  })

  it('verifica un teléfono manualmente (piloto sin SMS), una sola vez y auditado', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    await pool.execute('UPDATE usuarios SET telefono_verificado_en = NULL WHERE id = ?', [neg.usuarioId])
    expect((await adm.c.post(`/api/admin/usuarios/${neg.usuarioId}/telefono-verificado`).send({})).status).toBe(400)   // motivo obligatorio
    await adm.c.post(`/api/admin/usuarios/${neg.usuarioId}/telefono-verificado`).send({ motivo: 'Llamada de confirmación' }).expect(200)
    expect((await neg.c.get('/api/auth/yo')).body.telefono_verificado).toBe(true)
    expect((await adm.c.post(`/api/admin/usuarios/${neg.usuarioId}/telefono-verificado`).send({ motivo: 'otra vez' })).status).toBe(409)
    expect((await neg.c.post(`/api/admin/usuarios/${neg.usuarioId}/telefono-verificado`).send({ motivo: 'yo mismo' })).status).toBe(403)
    const a = await una(pool, `SELECT datos FROM auditoria WHERE accion = 'admin.telefono_verificado' AND entidad_id = ?`, [neg.usuarioId])
    expect(a.datos.motivo).toBe('Llamada de confirmación')
  })

  it('valida los parámetros del sistema', async () => {
    const adm = await nuevoAdmin()
    expect((await adm.c.put('/api/admin/parametros/busqueda.rondas').send({ valor: [{ radio_km: 5, segundos: 60 }, { radio_km: 2, segundos: 60 }] })).status).toBe(400)
    expect((await adm.c.put('/api/admin/parametros/pin.max_intentos').send({ valor: -1 })).status).toBe(400)
    expect((await adm.c.put('/api/admin/parametros/no.existe').send({ valor: 3 })).status).toBe(404)
    await adm.c.put('/api/admin/parametros/pin.max_intentos').send({ valor: 5 }).expect(200)
  })

  it('consulta pedidos con su historial, ofertas e incidencias', async () => {
    const adm = await nuevoAdmin()
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    const d = (await adm.c.get(`/api/admin/pedidos/${id}`)).body
    expect(d.pedido.estado).toBe('asignado')
    expect(d.ofertas).toHaveLength(1)
    expect(d.eventos.map((e) => e.tipo)).toEqual(['creado', 'asignado'])
    expect(d.pins.every((p) => !('pin_cifrado' in p))).toBe(true)
    const resumen = (await adm.c.get('/api/admin/resumen')).body
    expect(resumen.totales.pedidos_activos).toBeGreaterThan(0)
    const audit = (await adm.c.get('/api/admin/auditoria?accion=pedido.')).body
    expect(audit.length).toBeGreaterThan(0)
  })
})
