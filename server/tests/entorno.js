// Se ejecuta antes de cada archivo de pruebas: usa SIEMPRE la base de pruebas, nunca la de desarrollo.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const archivoEnv = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv)

process.env.NODE_ENV = 'test'
process.env.DB_NAME = 'delivery_royale_test'
process.env.WORKER_RONDAS = 'off'
process.env.UPLOADS_DIR = 'uploads-test'
