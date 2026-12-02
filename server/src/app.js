import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import { env } from './config/env.js'
import { middlewareSesion } from './config/sesion.js'
import { exigirCabeceraCsrf } from './middleware/auth.js'
import { limiteGeneral } from './middleware/limites.js'
import { noEncontrado, manejarErrores } from './middleware/errores.js'
import { salud } from './routes/salud.js'
import { auth } from './routes/auth.js'
import { negocio } from './routes/negocio.js'
import { repartidor } from './routes/repartidor.js'
import { seguimiento } from './routes/seguimiento.js'
import { admin } from './routes/admin.js'
import { servirCliente } from './cliente.js'

export function crearApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', env.produccion ? 1 : false)
  app.use(helmet())
  app.use(cors({ origin: env.clientOrigin, credentials: true }))
  app.use(express.json({ limit: '100kb' }))

  app.use('/api/salud', salud)

  app.use('/api', limiteGeneral, exigirCabeceraCsrf)
  app.use('/api/seguimiento', seguimiento)          // cliente: sin sesión, con enlace
  app.use('/api', middlewareSesion)
  app.use('/api/auth', auth)
  app.use('/api/negocio', negocio)
  app.use('/api/repartidor', repartidor)
  app.use('/api/admin', admin)

  app.use('/api', noEncontrado)
  if (env.servirCliente) servirCliente(app)
  app.use(manejarErrores)
  return app
}
