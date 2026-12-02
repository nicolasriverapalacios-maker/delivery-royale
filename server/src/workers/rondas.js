import { pool } from '../db/pool.js'
import { procesarRondasVencidas } from '../services/busqueda.js'
import { marcarVencidas } from '../services/suscripciones.js'
import { param } from '../services/parametros.js'
import { vigilarServicios } from '../services/vigilancia.js'
import { anonimizarDestinatarios } from '../services/privacidad.js'

// Tareas periódicas del servidor. Cada tarea evita solaparse consigo misma.
function cadaTanto(nombre, ms, tarea) {
  let ocupado = false
  const t = setInterval(async () => {
    if (ocupado) return
    ocupado = true
    try {
      await tarea()
    } catch (error) {
      console.error(`[worker:${nombre}]`, error.message)
    } finally {
      ocupado = false
    }
  }, ms)
  t.unref()
  return t
}

async function limpieza() {
  const dias = await param('ubicacion.dias_retencion')
  await pool.execute('DELETE FROM ubicaciones WHERE registrada_en < UTC_TIMESTAMP(3) - INTERVAL ? DAY', [dias])
  await pool.execute('DELETE FROM idempotencia WHERE creado_en < UTC_TIMESTAMP(3) - INTERVAL 1 DAY')
  await pool.execute('DELETE FROM codigos_verificacion WHERE creado_en < UTC_TIMESTAMP(3) - INTERVAL 1 DAY')
  await marcarVencidas()
  await anonimizarDestinatarios()
}

export function iniciarWorkers() {
  const timers = [
    cadaTanto('rondas', 5_000, procesarRondasVencidas),
    cadaTanto('vigilancia', 30_000, vigilarServicios),
    cadaTanto('limpieza', 10 * 60_000, limpieza)
  ]
  return () => timers.forEach(clearInterval)
}
