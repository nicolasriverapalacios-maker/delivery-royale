import express from 'express'
import helmet from 'helmet'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { env } from './config/env.js'

// En producción, el mismo servidor entrega el SPA compilado (client/dist).
// Así la web, la API y los WebSocket comparten dominio: la cookie de sesión (SameSite=Lax)
// funciona y no hace falta CORS entre sitios.
const DIST = path.resolve(fileURLToPath(new URL('../../client/dist', import.meta.url)))

// Política de contenido del sitio web: solo lo que la app realmente usa.
const csp = helmet.contentSecurityPolicy({
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],   // React usa atributos style
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://tiles.openfreemap.org'],
    connectSrc: ["'self'", 'https://tiles.openfreemap.org', 'https://nominatim.openstreetmap.org'],
    workerSrc: ["'self'", 'blob:'],
    childSrc: ["'self'", 'blob:'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    ...(env.publicUrl.startsWith('https://') ? { upgradeInsecureRequests: [] } : {})
  }
})

export function servirCliente(app) {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.warn('Aviso: no existe client/dist. Ejecuta "npm run build" para servir la web desde este servidor.')
    return false
  }
  app.use(csp)
  // Archivos con huella en el nombre (assets/…): caché de un año. index.html: siempre fresco.
  app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '365d', index: false }))
  app.use(express.static(DIST, { index: false, maxAge: '1h' }))
  // Cualquier otra ruta (que no sea /api) es una pantalla del SPA.
  app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache')
    res.sendFile(path.join(DIST, 'index.html'))
  })
  return true
}
