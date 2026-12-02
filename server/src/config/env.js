// Lee y valida la configuración una sola vez. Falla pronto si falta algo crítico.
import { createHash } from 'node:crypto'

const nodeEnv = process.env.NODE_ENV || 'development'
const produccion = nodeEnv === 'production'

function requerida(nombre) {
  const valor = process.env[nombre]
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`)
  return valor
}

const sessionSecret = produccion
  ? requerida('SESSION_SECRET')
  : (process.env.SESSION_SECRET || 'solo-desarrollo-no-usar-en-produccion')

// Llave de 32 bytes para cifrar PIN y tokens (AES-256-GCM) y firmar códigos (HMAC).
function llaveCifrado() {
  const valor = produccion ? requerida('APP_ENC_KEY') : process.env.APP_ENC_KEY
  if (valor) {
    const llave = Buffer.from(valor, 'base64url')
    if (llave.length !== 32) throw new Error('APP_ENC_KEY debe ser de 32 bytes en base64url')
    return llave
  }
  return createHash('sha256').update(`dev:${sessionSecret}`).digest()
}

export const env = {
  nodeEnv,
  produccion,
  prueba: nodeEnv === 'test',
  // En desarrollo se usa API_PORT y no PORT, porque PORT suele definirlo otra herramienta (p. ej. Vite).
  // En producción, si no hay API_PORT, se respeta PORT (lo asignan Railway, Render, etc.).
  port: Number(process.env.API_PORT || (produccion && process.env.PORT) || 3000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  publicUrl: process.env.PUBLIC_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  sessionSecret,
  llaveCifrado: llaveCifrado(),
  // 'consola' solo existe fuera de producción: imprime el código en la terminal del servidor.
  smsProveedor: process.env.SMS_PROVIDER || (produccion ? '' : 'consola'),
  uploadsDir: process.env.UPLOADS_DIR || 'uploads',
  workerActivo: process.env.WORKER_RONDAS !== 'off',
  // Servir el SPA compilado desde este mismo servidor (por defecto en producción).
  servirCliente: process.env.SERVIR_CLIENTE ? process.env.SERVIR_CLIENTE === '1' : produccion,
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'delivery_royale'
  }
}
