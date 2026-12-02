import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { app, cliente, nuevoNegocio, nuevoRepartidor, nuevoAdmin, datosPedido, alNorte, pinDe, tokenDe, pool, una } from './ayuda.js'
import { anonimizarDestinatarios } from '../src/services/privacidad.js'

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a10000000049454e44ae426082', 'hex')

describe('Cabeceras y cookies', () => {
  it('envía cabeceras de seguridad y oculta la tecnología del servidor', async () => {
    const r = await request(app).get('/api/salud')
    expect(r.headers['x-content-type-options']).toBe('nosniff')
    expect(r.headers['x-frame-options']).toBeDefined()
    expect(r.headers['content-security-policy']).toBeDefined()
    expect(r.headers['x-powered-by']).toBeUndefined()
  })

  it('la cookie de sesión es HttpOnly y SameSite=Lax', async () => {
    const neg = await nuevoNegocio()
    const r = await neg.c.get('/api/auth/yo')
    const cookie = r.headers['set-cookie']?.[0] ?? ''
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
  })
})

describe('Sesiones', () => {
  it('cambiar la contraseña cierra las demás sesiones de la cuenta', async () => {
    const neg = await nuevoNegocio()
    const otraSesion = cliente()
    await otraSesion.post('/api/auth/login').send({ email: neg.email, password: 'ClaveSegura123' }).expect(200)
    await neg.c.post('/api/auth/password').send({ actual: 'ClaveSegura123', nueva: 'OtraClaveSegura456' }).expect(204)
    expect((await otraSesion.get('/api/auth/yo')).status).toBe(401)    // la otra se cerró
    expect((await neg.c.get('/api/auth/yo')).status).toBe(200)          // la actual sigue
    expect((await cliente().post('/api/auth/login').send({ email: neg.email, password: 'ClaveSegura123' })).status).toBe(401)
  })
})

describe('Asignación masiva de campos', () => {
  it('ignora campos que la persona no debe controlar', async () => {
    const rep = await nuevoRepartidor({ lat: 20, lng: -100 }, { aprobar: false, disponible: false })
    await rep.c.put('/api/repartidor/perfil').send({ nombre: 'Nuevo', estado_verificacion: 'aprobado', usuario_id: 1 }).expect(200)
    const r = await una(pool, 'SELECT nombre, estado_verificacion, usuario_id FROM repartidores WHERE id = ?', [rep.repartidorId])
    expect(r.nombre).toBe('Nuevo')
    expect(r.estado_verificacion).toBe('incompleto')
    expect(r.usuario_id).toBe(rep.usuarioId)
  })
})

describe('Exposición de datos personales', () => {
  it('el teléfono y la ubicación del repartidor dejan de verse al cerrar el pedido', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const id = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await rep.c.post(`/api/repartidor/ofertas/${id}/aceptar`).expect(200)
    expect((await neg.c.get(`/api/negocio/pedidos/${id}`)).body.repartidor.telefono).toMatch(/^\+52/)
    await neg.c.post(`/api/negocio/pedidos/${id}/recoleccion`).send({ pin: await pinDe(id, 'recoleccion') }).expect(200)
    await rep.c.post(`/api/repartidor/servicio/${id}/entrega`).send({ pin: await pinDe(id, 'entrega') }).expect(200)
    const r = (await neg.c.get(`/api/negocio/pedidos/${id}`)).body.repartidor
    expect(r.telefono).toBeNull()
    expect(r.lat).toBeNull()
    expect(r.nombre).toBeTruthy()      // el nombre sí se conserva para el historial
  })

  it('el enlace del cliente no expone identificadores internos ni teléfonos', async () => {
    const neg = await nuevoNegocio()
    const rep = await nuevoRepartidor(alNorte(neg.base, 0.5))
    const creado = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body
    await rep.c.post(`/api/repartidor/ofertas/${creado.id}/aceptar`).expect(200)
    const v = (await request(app).get(`/api/seguimiento/${tokenDe(creado.enlace_seguimiento)}`)).body
    const texto = JSON.stringify(v)
    for (const prohibido of ['"id"', 'negocio_id', 'repartidor_id', 'usuario_id', 'telefono', 'email', '+52']) {
      expect(texto).not.toContain(prohibido)
    }
    expect(v.destinatario).toBe('María')   // solo el nombre de pila
  })

  it('anonimiza los datos del destinatario tras el plazo configurado', async () => {
    const neg = await nuevoNegocio()
    const viejo = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    const reciente = (await neg.c.post('/api/negocio/pedidos').send(datosPedido(neg.base))).body.id
    await neg.c.post(`/api/negocio/pedidos/${viejo}/cancelar`).send({ motivo: 'prueba' }).expect(200)
    await neg.c.post(`/api/negocio/pedidos/${reciente}/cancelar`).send({ motivo: 'prueba' }).expect(200)
    await pool.execute('UPDATE pedidos SET cerrado_en = UTC_TIMESTAMP(3) - INTERVAL 100 DAY WHERE id = ?', [viejo])

    await anonimizarDestinatarios()
    const a = await una(pool, 'SELECT destinatario_nombre, destinatario_telefono, entrega_referencias, anonimizado_en FROM pedidos WHERE id = ?', [viejo])
    const b = await una(pool, 'SELECT destinatario_nombre, destinatario_telefono FROM pedidos WHERE id = ?', [reciente])
    expect(a).toMatchObject({ destinatario_nombre: 'María', destinatario_telefono: null, entrega_referencias: null })
    expect(a.anonimizado_en).not.toBeNull()
    expect(b).toEqual({ destinatario_nombre: 'María Pérez', destinatario_telefono: '+529981234567' })
  })
})

describe('Documentos de verificación', () => {
  it('rechaza archivos cuyo contenido no coincide con su tipo', async () => {
    const rep = await nuevoRepartidor({ lat: 20, lng: -100 }, { aprobar: false, disponible: false })
    const r = await rep.c.post('/api/repartidor/documentos').field('tipo_documento', 'identificacion')
      .attach('archivo', Buffer.from('<script>alert(1)</script>'), { filename: 'ine.png', contentType: 'image/png' })
    expect(r.status).toBe(400)
    const html = await rep.c.post('/api/repartidor/documentos').field('tipo_documento', 'identificacion')
      .attach('archivo', Buffer.from('<html></html>'), { filename: 'x.html', contentType: 'text/html' })
    expect(html.status).toBe(400)
  })

  it('solo el admin puede ver un documento, aislado y (si es PDF) como descarga', async () => {
    const rep = await nuevoRepartidor({ lat: 20, lng: -100 }, { aprobar: false, disponible: false })
    const pdf = await rep.c.post('/api/repartidor/documentos').field('tipo_documento', 'licencia')
      .attach('archivo', PDF, { filename: 'licencia.pdf', contentType: 'application/pdf' })
    expect(pdf.status).toBe(201)
    const png = await rep.c.post('/api/repartidor/documentos').field('tipo_documento', 'selfie')
      .attach('archivo', PNG, { filename: 'yo.png', contentType: 'image/png' })
    expect(png.status).toBe(201)

    expect((await rep.c.get(`/api/admin/documentos/${pdf.body.id}/archivo`)).status).toBe(403)
    expect((await request(app).get(`/api/admin/documentos/${pdf.body.id}/archivo`)).status).toBe(401)

    const adm = await nuevoAdmin()
    const r = await adm.c.get(`/api/admin/documentos/${pdf.body.id}/archivo`)
    expect(r.status).toBe(200)
    expect(r.headers['content-security-policy']).toContain('sandbox')
    expect(r.headers['content-disposition']).toMatch(/^attachment/)
    const img = await adm.c.get(`/api/admin/documentos/${png.body.id}/archivo`)
    expect(img.headers['content-disposition']).toMatch(/^inline/)
    expect(img.headers['content-type']).toBe('image/png')
    const visto = await una(pool, `SELECT COUNT(*) AS n FROM auditoria WHERE accion = 'admin.documento_ver' AND entidad_id = ?`, [pdf.body.id])
    expect(visto.n).toBe(1)    // ver un documento queda registrado
  })
})

describe('Inmutabilidad de auditoría e historial (requiere database/endurecimiento/inmutables.sql)', async () => {
  const instalados = (await una(pool, `SELECT COUNT(*) AS n FROM information_schema.triggers
    WHERE trigger_schema = DATABASE() AND trigger_name IN ('auditoria_sin_cambios','auditoria_sin_borrar','eventos_sin_cambios')`)).n === 3

  it.skipIf(!instalados)('la base rechaza modificar o borrar la auditoría y el historial', async () => {
    await expect(pool.execute(`UPDATE auditoria SET accion = 'alterada' LIMIT 1`)).rejects.toThrow(/no se puede/)
    await expect(pool.execute('DELETE FROM auditoria LIMIT 1')).rejects.toThrow(/no se puede/)
    await expect(pool.execute(`UPDATE eventos_pedido SET tipo = 'alterado' LIMIT 1`)).rejects.toThrow(/no se puede/)
  })
})
