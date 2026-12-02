import session from 'express-session'
import MySQLStoreFactory from 'express-mysql-session'
import { pool } from '../db/pool.js'
import { env } from './env.js'

// Sesiones guardadas en MySQL (como en la práctica 8, pero persistentes y seguras).
const MySQLStore = MySQLStoreFactory(session)

export const almacenSesiones = new MySQLStore({
  createDatabaseTable: true,
  clearExpired: !env.prueba,
  checkExpirationInterval: 15 * 60_000,
  expiration: 12 * 3_600_000,
  schema: { tableName: 'sesiones' }
}, pool)

export const middlewareSesion = session({
  name: 'dr.sid',
  secret: env.sessionSecret,
  store: almacenSesiones,
  resave: false,
  saveUninitialized: false,
  rolling: true,              // cada actividad renueva la expiración por inactividad
  proxy: env.produccion,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.produccion,
    maxAge: 12 * 3_600_000
  }
})
