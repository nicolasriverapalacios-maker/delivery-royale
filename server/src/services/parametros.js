import { pool } from '../db/pool.js'
import { auditar } from './auditoria.js'

// Parámetros del sistema con una caché corta para no consultar la base en cada petición.
const TTL_MS = 15_000
let cache = null
let cargadoEn = 0

async function cargar() {
  if (cache && Date.now() - cargadoEn < TTL_MS) return cache
  const [filas] = await pool.query('SELECT clave, valor FROM parametros')
  cache = Object.fromEntries(filas.map((f) => [f.clave, f.valor]))
  cargadoEn = Date.now()
  return cache
}

export async function param(clave) {
  const todos = await cargar()
  if (!(clave in todos)) throw new Error(`Parámetro desconocido: ${clave}`)
  return todos[clave]
}

export async function listarParametros() {
  const [filas] = await pool.query('SELECT clave, valor, descripcion, actualizado_en FROM parametros ORDER BY clave')
  return filas
}

// Validaciones por clave: evitan que un admin deje el sistema en un estado imposible.
const REGLAS = {
  'busqueda.rondas': (v) =>
    Array.isArray(v) && v.length >= 1 && v.length <= 6 &&
    v.every((r, i) => r.radio_km > 0 && r.radio_km <= 50 && r.segundos >= 15 && r.segundos <= 900 &&
      (i === 0 || r.radio_km > v[i - 1].radio_km)),
  default: (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100000
}

export async function actualizarParametro(clave, valor, adminId, ip) {
  const regla = REGLAS[clave] ?? REGLAS.default
  if (!regla(valor)) return false
  const [r] = await pool.execute(
    'UPDATE parametros SET valor = CAST(? AS JSON), actualizado_por = ? WHERE clave = ?',
    [JSON.stringify(valor), adminId, clave]
  )
  if (!r.affectedRows) return null
  await auditar(pool, { usuarioId: adminId, accion: 'parametro.actualizar', entidad: 'parametros', ip, datos: { clave, valor } })
  invalidarParametros()
  return true
}

export function invalidarParametros() {
  cache = null
}
