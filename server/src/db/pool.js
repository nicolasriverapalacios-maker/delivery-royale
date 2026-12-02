import mysql from 'mysql2/promise'
import { env } from '../config/env.js'

export const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 15,
  timezone: 'Z',
  decimalNumbers: true,
  supportBigNumbers: true
})

// Todas las fechas de la base se manejan en UTC.
pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+00:00'"))

const REINTENTABLES = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'])

// Ejecuta fn dentro de una transacción; hace rollback si algo falla.
// Si InnoDB aborta por interbloqueo, se reintenta (fn solo debe tocar la base de datos).
export async function transaccion(fn, intentos = 3) {
  for (let intento = 1; ; intento++) {
    const conn = await pool.getConnection()
    try {
      await conn.beginTransaction()
      const resultado = await fn(conn)
      await conn.commit()
      return resultado
    } catch (error) {
      await conn.rollback().catch(() => {})
      if (REINTENTABLES.has(error.code) && intento < intentos) continue
      throw error
    } finally {
      conn.release()
    }
  }
}

// Atajo: primera fila o null.
export async function una(db, sql, params = []) {
  const [filas] = await db.execute(sql, params)
  return filas[0] ?? null
}
