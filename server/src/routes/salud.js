import { Router } from 'express'
import { pool } from '../db/pool.js'

export const salud = Router()

salud.get('/', async (_req, res) => {
  let db = 'conectada'
  try {
    await pool.query('SELECT 1')
  } catch {
    db = 'sin conexión'
  }
  res.status(db === 'conectada' ? 200 : 503).json({ api: 'en línea', db, hora: new Date().toISOString() })
})
