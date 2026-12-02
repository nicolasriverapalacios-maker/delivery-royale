import { z } from 'zod'

// Esquemas reutilizables de validación.
const texto = (max, min = 1) => z.string().trim().min(min, 'Campo obligatorio').max(max, `Máximo ${max} caracteres`)
const textoOpcional = (max) => z.string().trim().max(max, `Máximo ${max} caracteres`).optional().nullable()
  .transform((v) => (v ? v : null))

export const esquemas = {
  texto,
  textoOpcional,
  email: z.string().trim().toLowerCase().email('Correo inválido').max(190),
  password: z.string().min(10, 'La contraseña debe tener al menos 10 caracteres').max(128),
  // Teléfono de México: 10 dígitos; se normaliza a +52XXXXXXXXXX.
  telefono: z.string().trim()
    .transform((v) => v.replace(/[\s()-]/g, ''))
    .refine((v) => /^(\+?52)?\d{10}$/.test(v), 'Teléfono inválido (10 dígitos)')
    .transform((v) => `+52${v.slice(-10)}`),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  pin: z.string().trim().regex(/^\d{6}$/, 'El PIN tiene 6 dígitos'),
  dinero: z.coerce.number().positive('Debe ser mayor a 0').max(5000, 'Máximo $5,000').multipleOf(0.01)
}
