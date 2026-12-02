import { env } from '../config/env.js'
import { ErrorHttp } from '../middleware/errores.js'

// Bandeja en memoria SOLO para pruebas automáticas (permite leer el código enviado).
export const bandejaPruebas = []

// Envío de SMS con proveedor intercambiable.
// - 'consola': SOLO desarrollo. Imprime el mensaje en la terminal del servidor.
// - Producción: falta conectar un proveedor real (Twilio, etc.). Ver docs/servicios-externos.md.
export async function enviarSms(telefono, texto) {
  if (env.prueba) {
    bandejaPruebas.push({ telefono, texto })
    return { proveedor: 'pruebas' }
  }
  if (env.smsProveedor === 'consola' && !env.produccion) {
    console.log(`\n[SMS · SOLO DESARROLLO] para ${telefono}: ${texto}\n`)
    return { proveedor: 'consola' }
  }
  throw new ErrorHttp(503, 'El envío de SMS aún no está configurado en este servidor', 'SMS_NO_CONFIGURADO')
}
