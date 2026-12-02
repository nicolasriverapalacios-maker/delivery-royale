import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { crearApp } from '../src/app.js'

describe('GET /api/salud', () => {
  it('responde aunque la base de datos no esté disponible', async () => {
    const res = await request(crearApp()).get('/api/salud')
    expect([200, 503]).toContain(res.status)
    expect(res.body.api).toBe('en línea')
  })

  it('rutas inexistentes de la API devuelven 404 en JSON', async () => {
    const res = await request(crearApp()).get('/api/no-existe')
    expect(res.status).toBe(404)
    expect(res.body.error).toBeTruthy()
  })
})
