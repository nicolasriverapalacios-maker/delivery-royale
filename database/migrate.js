// Aplica en orden los archivos database/migrations/NNN_nombre.sql que aún no se han ejecutado.
// Uso: npm run db:migrate   (lee la conexión de .env)
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import mysql from 'mysql2/promise'

const carpeta = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations')

function conexion() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    timezone: 'Z'
  })
}

function validarNombre(nombre) {
  if (!/^[a-z0-9_]+$/i.test(nombre)) throw new Error('DB_NAME inválido')
  return nombre
}

export async function migrar({ database = process.env.DB_NAME || 'delivery_royale', silencioso = false } = {}) {
  const log = silencioso ? () => {} : console.log
  const conn = await conexion()
  try {
    validarNombre(database)
    await conn.query("SET time_zone = '+00:00'")
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`)
    await conn.query(`USE \`${database}\``)
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migraciones (
      nombre VARCHAR(190) PRIMARY KEY,
      aplicada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    )`)

    const [filas] = await conn.query('SELECT nombre FROM schema_migraciones')
    const aplicadas = new Set(filas.map((f) => f.nombre))
    const archivos = (await readdir(carpeta)).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort()

    let nuevas = 0
    for (const archivo of archivos) {
      if (aplicadas.has(archivo)) continue
      const sql = await readFile(path.join(carpeta, archivo), 'utf8')
      log(`→ ${archivo}`)
      await conn.query(sql)
      await conn.execute('INSERT INTO schema_migraciones (nombre) VALUES (?)', [archivo])
      nuevas++
    }
    log(nuevas ? `${nuevas} migración(es) aplicada(s) en ${database}.` : `${database} ya está al día.`)
    return nuevas
  } finally {
    await conn.end()
  }
}

// Borra y recrea una base de PRUEBAS. Se niega a tocar cualquier base que no termine en _test.
export async function reiniciarBaseDePruebas(database) {
  validarNombre(database)
  if (!database.endsWith('_test')) throw new Error(`Solo se reinician bases *_test (recibido: ${database})`)
  const conn = await conexion()
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${database}\``)
  } finally {
    await conn.end()
  }
  await migrar({ database, silencioso: true })
  return instalarEndurecimiento(database)
}

// Instala los triggers de database/endurecimiento si el servidor lo permite
// (si no, las pruebas que dependen de ellos se omiten).
export async function instalarEndurecimiento(database = process.env.DB_NAME || 'delivery_royale') {
  const conn = await conexion()
  try {
    await conn.query(`USE \`${validarNombre(database)}\``)
    await conn.query(await readFile(path.join(carpeta, '..', 'endurecimiento', 'inmutables.sql'), 'utf8'))
    return true
  } catch {
    return false
  } finally {
    await conn.end()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--endurecer')) {
    const ok = await instalarEndurecimiento()
    console.log(ok ? 'Triggers de inmutabilidad instalados.' : 'No se pudieron instalar los triggers: revisa docs/seguridad.md (privilegios de MySQL).')
    if (!ok) process.exitCode = 1
  } else {
    migrar().catch((error) => {
      console.error('Error en la migración:', error.message)
      process.exitCode = 1
    })
  }
}
