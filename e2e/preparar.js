// Recrea la base de datos E2E desde cero (migraciones + triggers) antes de levantar la API.
// Se niega a tocar cualquier base que no termine en _test.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { reiniciarBaseDePruebas } from '../database/migrate.js'

const archivoEnv = fileURLToPath(new URL('../.env', import.meta.url))
const nombre = process.env.DB_NAME
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv)
process.env.DB_NAME = nombre   // el .env no puede cambiar la base de pruebas

if (!nombre?.endsWith('_test')) {
  console.error('preparar.js: DB_NAME debe terminar en _test')
  process.exit(1)
}
const triggers = await reiniciarBaseDePruebas(nombre)
console.log(`Base ${nombre} lista${triggers ? ' (con triggers de inmutabilidad)' : ''}.`)
