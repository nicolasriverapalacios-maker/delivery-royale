import { describe, it, expect } from 'vitest'
import { cliente, app, pool, una } from './ayuda.js'
import request from 'supertest'
import { bandejaPruebas } from '../src/services/sms.js'

const unico = () => `${Date.now()}${Math.random().toString(36).slice(2, 7)}`
const tel = () => `998${String(Math.floor(Math.random() * 9e6) + 1e6)}`

describe('Autenticación y sesión', () => {
  it('registra un negocio, abre sesión y crea su periodo de prueba', async () => {
    const c = cliente()
    const email = `neg-${unico()}@prueba.test`
    const r = await c.post('/api/auth/registro').send({ rol: 'negocio', email, password: 'ClaveSegura123', telefono: tel(), nombre: 'PRUEBA Tacos' })
    expect(r.status).toBe(201)
    expect(r.body.rol).toBe('negocio')
    expect(r.body.negocio.nombre).toBe('PRUEBA Tacos')
    expect(r.body.suscripcion.estado).toBe('prueba')
    expect(r.body.suscripcion.vigente).toBe(true)
    expect(r.body).not.toHaveProperty('password_hash')

    const yo = await c.get('/api/auth/yo')
    expect(yo.status).toBe(200)
    expect(yo.body.email).toBe(email)
  })

  it('guarda la contraseña con hash, nunca en texto plano', async () => {
    const email = `hash-${unico()}@prueba.test`
    await cliente().post('/api/auth/registro').send({ rol: 'repartidor', email, password: 'ClaveSegura123', telefono: tel(), nombre: 'PRUEBA' })
    const u = await una(pool, 'SELECT password_hash FROM usuarios WHERE email = ?', [email])
    expect(u.password_hash).not.toContain('ClaveSegura123')
    expect(u.password_hash).toMatch(/^\$2[aby]\$/)
  })

  it('rechaza correo duplicado, contraseña corta y teléfono inválido', async () => {
    const email = `dup-${unico()}@prueba.test`
    const base = { rol: 'negocio', email, password: 'ClaveSegura123', nombre: 'X' }
    await cliente().post('/api/auth/registro').send({ ...base, telefono: tel() }).expect(201)
    const dup = await cliente().post('/api/auth/registro').send({ ...base, telefono: tel() })
    expect(dup.status).toBe(409)
    expect(dup.body.codigo).toBe('YA_REGISTRADO')
    const corta = await cliente().post('/api/auth/registro').send({ ...base, email: `o-${unico()}@prueba.test`, password: 'corta', telefono: tel() })
    expect(corta.status).toBe(400)
    const telMal = await cliente().post('/api/auth/registro').send({ ...base, email: `t-${unico()}@prueba.test`, telefono: '123' })
    expect(telMal.status).toBe(400)
  })

  it('no permite registrarse como administrador', async () => {
    const r = await cliente().post('/api/auth/registro').send({ rol: 'admin', email: `a-${unico()}@prueba.test`, password: 'ClaveSegura123', telefono: tel(), nombre: 'X' })
    expect(r.status).toBe(400)
  })

  it('login: mismo mensaje para correo inexistente y contraseña incorrecta', async () => {
    const email = `log-${unico()}@prueba.test`
    await cliente().post('/api/auth/registro').send({ rol: 'negocio', email, password: 'ClaveSegura123', telefono: tel(), nombre: 'X' })
    const mal = await cliente().post('/api/auth/login').send({ email, password: 'Incorrecta123' })
    const noExiste = await cliente().post('/api/auth/login').send({ email: `nadie-${unico()}@prueba.test`, password: 'Incorrecta123' })
    expect(mal.status).toBe(401)
    expect(noExiste.status).toBe(401)
    expect(mal.body.error).toBe(noExiste.body.error)

    const c = cliente()
    await c.post('/api/auth/login').send({ email, password: 'ClaveSegura123' }).expect(200)
    await c.get('/api/auth/yo').expect(200)
    await c.post('/api/auth/logout').expect(204)
    await c.get('/api/auth/yo').expect(401)
  })

  it('cambia el id de sesión al iniciar sesión (evita fijación de sesión)', async () => {
    const email = `fij-${unico()}@prueba.test`
    const c = cliente()
    await c.post('/api/auth/registro').send({ rol: 'negocio', email, password: 'ClaveSegura123', telefono: tel(), nombre: 'X' })
    const cookie1 = (await c.post('/api/auth/login').send({ email, password: 'ClaveSegura123' })).headers['set-cookie']?.[0]
    const cookie2 = (await c.post('/api/auth/login').send({ email, password: 'ClaveSegura123' })).headers['set-cookie']?.[0]
    expect(cookie1).toMatch(/HttpOnly/i)
    expect(cookie1.split(';')[0]).not.toBe(cookie2.split(';')[0])
  })

  it('rechaza peticiones que modifican datos sin la cabecera anti-CSRF', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'x@prueba.test', password: 'x' })
    expect(r.status).toBe(403)
    expect(r.body.codigo).toBe('CSRF')
  })

  it('verifica el teléfono con código de un solo uso y limita los intentos', async () => {
    const c = cliente()
    const r = await c.post('/api/auth/registro').send({ rol: 'repartidor', email: `otp-${unico()}@prueba.test`, password: 'ClaveSegura123', telefono: tel(), nombre: 'X' })
    await c.post('/api/auth/telefono/enviar').expect(202)
    const sms = bandejaPruebas.at(-1)
    const codigo = sms.texto.match(/\d{6}/)[0]
    expect(sms.telefono).toBe(r.body.telefono)

    // El código no se guarda en claro.
    const fila = await una(pool, 'SELECT codigo_hash FROM codigos_verificacion WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', [r.body.id])
    expect(fila.codigo_hash).not.toContain(codigo)

    // Reenvío inmediato bloqueado
    expect((await c.post('/api/auth/telefono/enviar')).status).toBe(429)

    const incorrecto = codigo === '000000' ? '111111' : '000000'
    const mal = await c.post('/api/auth/telefono/verificar').send({ codigo: incorrecto })
    expect(mal.status).toBe(400)
    await c.post('/api/auth/telefono/verificar').send({ codigo }).expect(200)
    expect((await c.get('/api/auth/yo')).body.telefono_verificado).toBe(true)
  })

  it('una cuenta suspendida pierde el acceso de inmediato', async () => {
    const c = cliente()
    const r = await c.post('/api/auth/registro').send({ rol: 'negocio', email: `sus-${unico()}@prueba.test`, password: 'ClaveSegura123', telefono: tel(), nombre: 'X' })
    await pool.execute(`UPDATE usuarios SET estado = 'suspendido' WHERE id = ?`, [r.body.id])
    const yo = await c.get('/api/auth/yo')
    expect(yo.status).toBe(403)
    expect(yo.body.codigo).toBe('CUENTA_SUSPENDIDA')
  })
})
