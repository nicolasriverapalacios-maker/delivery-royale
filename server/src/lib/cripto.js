import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'

// AES-256-GCM. Formato: iv.tag.datos (base64url).
export function cifrar(texto) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', env.llaveCifrado, iv)
  const datos = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), datos].map((b) => b.toString('base64url')).join('.')
}

export function descifrar(valor) {
  const [iv, tag, datos] = valor.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', env.llaveCifrado, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(datos), decipher.final()]).toString('utf8')
}

export function hmac(texto) {
  return createHmac('sha256', env.llaveCifrado).update(String(texto)).digest('hex')
}

export function igualSeguro(a, b) {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

// Códigos numéricos impredecibles (PIN y OTP), generados con CSPRNG.
export function codigoNumerico(digitos = 6) {
  return String(randomInt(0, 10 ** digitos)).padStart(digitos, '0')
}

export function tokenSeguro(bytes = 32) {
  return randomBytes(bytes).toString('base64url')
}
